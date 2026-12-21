import { describe, it, expect } from 'vitest';
import { buildReportPdf } from './reportPdf';
import {
  calculateRiskScore, calculateORI, getRiskSummary, getControlScores, getImmediateActions,
} from '../calculations';
import { getSafeguardsForIG } from '../safeguards';

// Smoke test for the jsPDF + jspdf-autotable integration: builds the full
// executive report from realistic data and checks it is a valid, non-trivial
// PDF. Catches breaking API changes when upgrading either library.
function buildCtx(ig) {
  const safeguards = getSafeguardsForIG(ig);
  const scoredResponses = safeguards.map((s, i) => {
    const r = {
      safeguard_id: s.id,
      asset_class: s.assetClass,
      maturity_score: (i % 5) + 1,
      expectancy_score: (i % 5) + 1,
      impact_mission: (i % 3) + 1,
      impact_operational: ((i + 1) % 3) + 1,
      impact_obligations: ((i + 2) % 3) + 1,
      impact_financial: (i % 5) + 1,
    };
    return { ...r, risk_score: calculateRiskScore(r, ig) };
  });
  return {
    organization: { name: 'Test Org', code: 'TEST001' },
    assessorName: 'Tester',
    assessorEmail: 'tester@example.test',
    ig,
    sessionId: '00000000-0000-4000-8000-000000000000',
    safeguards,
    scoredResponses,
    summary: getRiskSummary(scoredResponses, ig),
    ori: calculateORI(scoredResponses, ig),
    controlScores: getControlScores(scoredResponses, ig),
    immediateActions: getImmediateActions(scoredResponses, ig),
    assessmentDate: '1 January 2026',
    logoUrl: null,
  };
}

const t = (key, opts) => (opts ? `${key} ${JSON.stringify(opts)}` : key);

describe('buildReportPdf', () => {
  for (const ig of [1, 2, 3]) {
    it(`builds a multi-page PDF for IG${ig}`, async () => {
      const { doc, filename } = await buildReportPdf(t, buildCtx(ig));
      expect(filename).toMatch(/\.pdf$/);
      expect(doc.getNumberOfPages()).toBeGreaterThan(2);
      const bytes = new Uint8Array(doc.output('arraybuffer'));
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
      expect(bytes.length).toBeGreaterThan(10_000);
    });
  }
});
