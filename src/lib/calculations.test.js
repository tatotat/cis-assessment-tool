import { describe, it, expect } from 'vitest';
import {
  determineIG,
  getIGScore,
  calculateIG1Expectancy,
  calculateIG1RiskScore,
  calculateIG23RiskScore,
  getRiskLevel,
  getMaxScore,
  calculateRiskScore,
  calculateORI,
  getRiskSummary,
  getControlScores,
  getImmediateActions,
  getRecommendations,
  isScreeningComplete,
  isResponseComplete,
  getORILevel,
} from './calculations';

describe('determineIG', () => {
  it('returns null for incomplete answers', () => {
    expect(determineIG(null)).toBeNull();
    expect(determineIG([1, 2, 3])).toBeNull();
  });

  it('maps low average to IG1', () => {
    expect(determineIG([1, 1, 1, 1, 1])).toBe(1);
  });

  it('maps mid average to IG2', () => {
    expect(determineIG([2, 2, 2, 2, 2])).toBe(2);
  });

  it('maps high average to IG3', () => {
    expect(determineIG([3, 3, 3, 3, 3])).toBe(3);
  });

  it('is decided by the boundary between IG1 and IG2 at 1.6', () => {
    // avg 1.6 -> IG1, just above -> IG2
    expect(determineIG([2, 2, 2, 1, 1])).toBe(1); // avg 1.6
    expect(determineIG([2, 2, 2, 2, 1])).toBe(2); // avg 1.8
  });
});

describe('getIGScore', () => {
  it('returns 0 for incomplete answers', () => {
    expect(getIGScore([1, 2])).toBe(0);
  });

  it('averages the answers', () => {
    expect(getIGScore([1, 2, 3, 4, 5])).toBe(3);
  });
});

describe('calculateIG1Expectancy', () => {
  it('looks up expectancy via the VCDB index for a known asset class', () => {
    // Devices -> vcdbIdx 1 -> [2,2,1,1,1]
    expect(calculateIG1Expectancy('Devices', 1)).toBe(2);
    expect(calculateIG1Expectancy('Devices', 5)).toBe(1);
  });

  it('falls back to vcdb index 1 for an unknown asset class', () => {
    expect(calculateIG1Expectancy('Unknown', 1)).toBe(calculateIG1Expectancy('Devices', 1));
  });

  it('clamps maturity score into range 1-5', () => {
    expect(calculateIG1Expectancy('Devices', 0)).toBe(calculateIG1Expectancy('Devices', 1));
    expect(calculateIG1Expectancy('Devices', 99)).toBe(calculateIG1Expectancy('Devices', 5));
  });
});

describe('calculateIG1RiskScore', () => {
  it('returns null when any required input is missing', () => {
    expect(calculateIG1RiskScore(null, 'Devices', 2, 2, 2)).toBeNull();
    expect(calculateIG1RiskScore(3, 'Devices', 0, 2, 2)).toBeNull();
  });

  it('multiplies expectancy by the max impact dimension', () => {
    // Devices maturity 1 -> expectancy 2; max impact 3
    expect(calculateIG1RiskScore(1, 'Devices', 1, 3, 2)).toBe(6);
  });
});

describe('calculateIG23RiskScore', () => {
  it('returns null when a required impact is missing', () => {
    expect(calculateIG23RiskScore(3, 2, 2, 0)).toBeNull();
    expect(calculateIG23RiskScore(0, 2, 2, 2)).toBeNull();
  });

  it('uses the max of mission/operational/obligations when financial is absent', () => {
    expect(calculateIG23RiskScore(2, 3, 5, 1)).toBe(10);
  });

  it('includes financial impact in the max when present', () => {
    expect(calculateIG23RiskScore(2, 3, 3, 3, 5)).toBe(10);
  });
});

describe('getRiskLevel', () => {
  it('returns null for missing score', () => {
    expect(getRiskLevel(null, 1)).toBeNull();
    expect(getRiskLevel(undefined, 1)).toBeNull();
  });

  it('applies IG1 thresholds (acceptable <6, unacceptable =6, high >6)', () => {
    expect(getRiskLevel(5, 1)).toBe('acceptable');
    expect(getRiskLevel(6, 1)).toBe('unacceptable');
    expect(getRiskLevel(9, 1)).toBe('high');
  });

  it('applies IG2/IG3 thresholds (acceptable <9, unacceptable 9-15, high >=16)', () => {
    expect(getRiskLevel(8, 2)).toBe('acceptable');
    expect(getRiskLevel(9, 2)).toBe('unacceptable');
    expect(getRiskLevel(15, 2)).toBe('unacceptable');
    expect(getRiskLevel(16, 3)).toBe('high');
  });
});

describe('getMaxScore', () => {
  it('is 9 for IG1 and 25 otherwise', () => {
    expect(getMaxScore(1)).toBe(9);
    expect(getMaxScore(2)).toBe(25);
    expect(getMaxScore(3)).toBe(25);
  });
});

describe('calculateRiskScore', () => {
  it('dispatches to the IG1 formula for igLevel 1', () => {
    const response = {
      maturity_score: 1,
      asset_class: 'Devices',
      impact_mission: 1,
      impact_operational: 3,
      impact_obligations: 2,
    };
    expect(calculateRiskScore(response, 1)).toBe(6);
  });

  it('dispatches to the IG2/IG3 formula otherwise', () => {
    const response = {
      expectancy_score: 2,
      impact_mission: 3,
      impact_operational: 5,
      impact_obligations: 1,
      impact_financial: null,
    };
    expect(calculateRiskScore(response, 2)).toBe(10);
  });
});

describe('calculateORI', () => {
  it('returns null for no responses or no scored responses', () => {
    expect(calculateORI([], 1)).toBeNull();
    expect(calculateORI([{ risk_score: null }], 1)).toBeNull();
  });

  it('averages scored risk against max possible across only scored responses', () => {
    // IG1 max = 9; two responses scored 9 and 0 -> total 9 / (2*9) *100
    const responses = [{ risk_score: 9 }, { risk_score: 0 }, { risk_score: null }];
    expect(calculateORI(responses, 1)).toBeCloseTo(50, 5);
  });
});

describe('getRiskSummary', () => {
  it('buckets responses by risk level including not-scored', () => {
    const responses = [
      { risk_score: 3 }, // acceptable (IG1)
      { risk_score: 6 }, // unacceptable
      { risk_score: 9 }, // high
      { risk_score: null }, // not scored
    ];
    expect(getRiskSummary(responses, 1)).toEqual({
      total: 4,
      acceptable: 1,
      unacceptable: 1,
      high: 1,
      notScored: 1,
    });
  });
});

describe('getControlScores', () => {
  it('aggregates average and normalized score per control, sorted by control number', () => {
    const responses = [
      { control_number: 2, risk_score: 25 },
      { control_number: 1, risk_score: 9 },
      { control_number: 1, risk_score: 0 },
    ];
    const scores = getControlScores(responses, 2);
    expect(scores.map(s => s.control)).toEqual([1, 2]);
    expect(scores[0].avgScore).toBe(4.5);
    expect(scores[0].maxScore).toBe(25);
    expect(scores[0].normalizedScore).toBeCloseTo(18, 1);
  });

  it('includes controls with no scored responses at avgScore 0', () => {
    const responses = [{ control_number: 5, risk_score: null }];
    const scores = getControlScores(responses, 1);
    expect(scores[0].avgScore).toBe(0);
    expect(scores[0].count).toBe(0);
  });
});

describe('getImmediateActions / getRecommendations', () => {
  const responses = [
    { id: 'a', risk_score: 9 }, // IG1 high
    { id: 'b', risk_score: 6 }, // IG1 unacceptable
    { id: 'c', risk_score: 1 }, // IG1 acceptable
  ];

  it('getImmediateActions returns only high-risk items, sorted desc', () => {
    const actions = getImmediateActions(responses, 1);
    expect(actions.map(r => r.id)).toEqual(['a']);
  });

  it('getRecommendations returns unacceptable + high, sorted desc by score', () => {
    const recs = getRecommendations(responses, 1);
    expect(recs.map(r => r.id)).toEqual(['a', 'b']);
  });
});

describe('isScreeningComplete', () => {
  it('requires exactly 5 answers all within 1-3', () => {
    expect(isScreeningComplete([1, 2, 3, 1, 2])).toBeTruthy();
    expect(isScreeningComplete([1, 2, 3, 1])).toBeFalsy();
    expect(isScreeningComplete([1, 2, 3, 1, 4])).toBeFalsy();
    expect(isScreeningComplete(null)).toBeFalsy();
  });
});

describe('isResponseComplete', () => {
  it('for IG1 requires maturity + 3 impacts', () => {
    expect(isResponseComplete({ maturity_score: 1, impact_mission: 1, impact_operational: 1, impact_obligations: 1 }, 1)).toBeTruthy();
    expect(isResponseComplete({ maturity_score: 1, impact_mission: 1 }, 1)).toBeFalsy();
  });

  it('for IG2/IG3 also requires financial impact', () => {
    const base = { expectancy_score: 1, impact_mission: 1, impact_operational: 1, impact_obligations: 1 };
    expect(isResponseComplete(base, 2)).toBeFalsy();
    expect(isResponseComplete({ ...base, impact_financial: 1 }, 2)).toBeTruthy();
  });

  it('returns false for a missing response', () => {
    expect(isResponseComplete(null, 1)).toBe(false);
  });
});

describe('getORILevel', () => {
  it('classifies ORI into low/moderate/elevated/critical', () => {
    expect(getORILevel(null)).toBe('unknown');
    expect(getORILevel(0)).toBe('low');
    expect(getORILevel(24.9)).toBe('low');
    expect(getORILevel(25)).toBe('moderate');
    expect(getORILevel(49.9)).toBe('moderate');
    expect(getORILevel(50)).toBe('elevated');
    expect(getORILevel(74.9)).toBe('elevated');
    expect(getORILevel(75)).toBe('critical');
    expect(getORILevel(100)).toBe('critical');
  });
});
