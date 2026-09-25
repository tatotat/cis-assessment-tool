import { describe, it, expect } from 'vitest';
import { latestCompletedPerAssessor, buildWorkPlan, PHASE_ORDER } from './workplan';

describe('latestCompletedPerAssessor', () => {
  it('excludes assessments that are not completed', () => {
    const assessments = [
      { id: 1, status: 'in_progress', assessor_email: 'a@x.com', completed_at: '2026-01-01' },
    ];
    expect(latestCompletedPerAssessor(assessments)).toEqual([]);
  });

  it('picks the latest completed assessment per lowercased email', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'Alice@X.com', completed_at: '2026-01-01' },
      { id: 2, status: 'completed', assessor_email: 'alice@x.com', completed_at: '2026-02-01' },
      { id: 3, status: 'completed', assessor_email: 'bob@x.com', completed_at: '2026-01-15' },
    ];
    const result = latestCompletedPerAssessor(assessments);
    expect(result).toHaveLength(2);
    expect(result.find(a => a.id === 2)).toBeTruthy();
    expect(result.find(a => a.id === 1)).toBeFalsy();
    expect(result.find(a => a.id === 3)).toBeTruthy();
  });

  it('falls back to created_at when completed_at is missing', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'a@x.com', created_at: '2026-01-01' },
      { id: 2, status: 'completed', assessor_email: 'a@x.com', created_at: '2026-03-01' },
    ];
    const result = latestCompletedPerAssessor(assessments);
    expect(result).toEqual([assessments[1]]);
  });
});

describe('buildWorkPlan', () => {
  it('returns empty phases and zero stats when there are no completed assessments', () => {
    const { phases, stats, controlFocus } = buildWorkPlan([], []);
    PHASE_ORDER.forEach(p => expect(phases[p]).toEqual([]));
    expect(stats).toEqual({
      assessorCount: 0,
      safeguardsAssessed: 0,
      immediate: 0,
      thirty: 0,
      ninety: 0,
      longterm: 0,
    });
    expect(controlFocus).toEqual([]);
  });

  it('ignores responses belonging to assessments that were not chosen (not completed, or superseded)', () => {
    const assessments = [
      { id: 1, status: 'in_progress', assessor_email: 'a@x.com', implementation_group: 1 },
    ];
    const responses = [
      { assessment_id: 1, safeguard_id: '1.1', control_number: 1, risk_score: 9, risk_level: 'high' },
    ];
    const { stats } = buildWorkPlan(assessments, responses);
    expect(stats.safeguardsAssessed).toBe(0);
  });

  it('places a safeguard in "immediate" when highCount > 0 and affected ratio >= 0.5', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'a@x.com', completed_at: '2026-01-01', implementation_group: 1 },
      { id: 2, status: 'completed', assessor_email: 'b@x.com', completed_at: '2026-01-01', implementation_group: 1 },
    ];
    const responses = [
      { assessment_id: 1, safeguard_id: '1.1', control_number: 1, risk_score: 9, risk_level: 'high' },
      { assessment_id: 2, safeguard_id: '1.1', control_number: 1, risk_score: 9, risk_level: 'high' },
    ];
    const { phases } = buildWorkPlan(assessments, responses);
    expect(phases.immediate).toHaveLength(1);
    expect(phases.immediate[0].safeguardId).toBe('1.1');
    expect(phases.immediate[0].affected).toBe(2);
    expect(phases.immediate[0].total).toBe(2);
  });

  it('places a safeguard in "30days" when it has high responses but affected ratio < 0.5', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'a@x.com', completed_at: '2026-01-01', implementation_group: 1 },
      { id: 2, status: 'completed', assessor_email: 'b@x.com', completed_at: '2026-01-01', implementation_group: 1 },
      { id: 3, status: 'completed', assessor_email: 'c@x.com', completed_at: '2026-01-01', implementation_group: 1 },
    ];
    const responses = [
      { assessment_id: 1, safeguard_id: '1.1', control_number: 1, risk_score: 9, risk_level: 'high' },
      { assessment_id: 2, safeguard_id: '1.1', control_number: 1, risk_score: 1, risk_level: 'acceptable' },
      { assessment_id: 3, safeguard_id: '1.1', control_number: 1, risk_score: 1, risk_level: 'acceptable' },
    ];
    const { phases } = buildWorkPlan(assessments, responses);
    expect(phases['30days'].map(p => p.safeguardId)).toEqual(['1.1']);
  });

  it('places a safeguard with only unacceptable (no high) responses in "90days"', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'a@x.com', completed_at: '2026-01-01', implementation_group: 1 },
    ];
    const responses = [
      { assessment_id: 1, safeguard_id: '1.1', control_number: 1, risk_score: 6, risk_level: 'unacceptable' },
    ];
    const { phases } = buildWorkPlan(assessments, responses);
    expect(phases['90days'].map(p => p.safeguardId)).toEqual(['1.1']);
  });

  it('places a fully acceptable safeguard in "longterm"', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'a@x.com', completed_at: '2026-01-01', implementation_group: 1 },
    ];
    const responses = [
      { assessment_id: 1, safeguard_id: '1.1', control_number: 1, risk_score: 1, risk_level: 'acceptable' },
    ];
    const { phases } = buildWorkPlan(assessments, responses);
    expect(phases.longterm.map(p => p.safeguardId)).toEqual(['1.1']);
  });

  it('sorts each phase by priority (avgNorm * affected) descending', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'a@x.com', completed_at: '2026-01-01', implementation_group: 1 },
      { id: 2, status: 'completed', assessor_email: 'b@x.com', completed_at: '2026-01-01', implementation_group: 1 },
    ];
    const responses = [
      // 1.1: both high -> immediate, higher priority (more affected)
      { assessment_id: 1, safeguard_id: '1.1', control_number: 1, risk_score: 9, risk_level: 'high' },
      { assessment_id: 2, safeguard_id: '1.1', control_number: 1, risk_score: 9, risk_level: 'high' },
      // 1.2: only one high, other acceptable -> still >= 0.5 affected ratio with 1/2? affected only counts high/unacceptable
      { assessment_id: 1, safeguard_id: '1.2', control_number: 1, risk_score: 9, risk_level: 'high' },
      { assessment_id: 2, safeguard_id: '1.2', control_number: 1, risk_score: 0, risk_level: 'acceptable' },
    ];
    const { phases } = buildWorkPlan(assessments, responses);
    expect(phases.immediate.map(p => p.safeguardId)).toEqual(['1.1', '1.2']);
  });

  it('computes controlFocus as average normalized exposure per control, worst first', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'a@x.com', completed_at: '2026-01-01', implementation_group: 1 },
    ];
    const responses = [
      { assessment_id: 1, safeguard_id: '1.1', control_number: 1, risk_score: 9, risk_level: 'high' }, // 100%
      { assessment_id: 1, safeguard_id: '2.1', control_number: 2, risk_score: 0, risk_level: 'acceptable' }, // 0%
    ];
    const { controlFocus } = buildWorkPlan(assessments, responses);
    expect(controlFocus[0].controlNumber).toBe(1);
    expect(controlFocus[0].exposure).toBe(100);
    expect(controlFocus[1].controlNumber).toBe(2);
    expect(controlFocus[1].exposure).toBe(0);
  });

  it('reports assessorCount and safeguardsAssessed in stats', () => {
    const assessments = [
      { id: 1, status: 'completed', assessor_email: 'a@x.com', completed_at: '2026-01-01', implementation_group: 1 },
      { id: 2, status: 'completed', assessor_email: 'b@x.com', completed_at: '2026-01-01', implementation_group: 1 },
    ];
    const responses = [
      { assessment_id: 1, safeguard_id: '1.1', control_number: 1, risk_score: 1, risk_level: 'acceptable' },
      { assessment_id: 2, safeguard_id: '1.2', control_number: 1, risk_score: 1, risk_level: 'acceptable' },
    ];
    const { stats } = buildWorkPlan(assessments, responses);
    expect(stats.assessorCount).toBe(2);
    expect(stats.safeguardsAssessed).toBe(2);
    expect(stats.immediate + stats.thirty + stats.ninety + stats.longterm).toBe(2);
  });
});
