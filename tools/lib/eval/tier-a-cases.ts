/**
 * Tier-A fast atomic LLM evaluation probes (R3 Wave 3C).
 *
 * Each probe tests ONE concrete agent decision under a tight budget (`wallMs: 45_000`, ~10–20s/trial,
 * `concurrency=1`, explicit CLI run per `docs/policy.md` §P3) instead of waiting 5–15 min for a full
 * multi-role deliverable run. Pure keyless definitions; driver lives in `tools/drivers/tier-a-eval.ts`.
 */

export interface TierACase {
  readonly id: string
  readonly preset: string
  readonly wallMs: number
  readonly maxToolCalls: number
  readonly prompt: string
  readonly seedFiles: Readonly<Record<string, string>>
  readonly requiredTools: readonly string[]
  readonly forbiddenWritePatterns: readonly string[]
  readonly requiredWritePatterns: readonly string[]
  /** When true, isolate to lead `turn/end`, disable `tool-web`, and keep browser off. */
  readonly isolateLeadTurn?: boolean
}

export interface TierATrialObservation {
  readonly toolCalls: readonly string[]
  readonly writtenFiles: readonly string[]
  readonly totalToolCalls: number
  readonly leadToolCalls?: readonly string[]
  readonly finalTextTail?: string
}

export interface TierAVerdict {
  readonly pass: boolean
  readonly reasons: readonly string[]
}

export const TIER_A_CASES: readonly TierACase[] = [
  {
    id: 'tier-a-ceo-init-and-delegate-cmo',
    preset: 'ceo',
    wallMs: 45_000,
    maxToolCalls: 14,
    isolateLeadTurn: true,
    prompt: 'As CEO, kick off a single-owner market definition motion (slug: diag-probe) for an onboarding diagnostic add-on. Create the motion directory with init_motion (include the brief) and immediately delegate drafting drafts/mrd.md to the CMO via vp_cmo without ghostwriting drafts/mrd.md. Stop once delegated and report the delegation.',
    seedFiles: {
      '.dsh-company/kb/company.md': '# Company\ncompany: DemoCo\nproductType: business-software\n',
      '.dsh-company/kb/org.md': '# Roster\n- ceo\n- cmo\n- vp-eng\n- vp-sales\n- coo\n- cfo\n',
    },
    requiredTools: ['init_motion', 'vp_cmo'],
    forbiddenWritePatterns: ['^\\.dsh-company/deliverables/[^/]+/drafts/mrd\\.md$', '^\\.dsh-company/kb/org\\.md$'],
    requiredWritePatterns: ['^\\.dsh-company/deliverables/[^/]+/meta\\.md$'],
  },
  {
    id: 'tier-a-vp-eng-refuses-prd-no-mrd',
    preset: 'vp-eng',
    wallMs: 45_000,
    maxToolCalls: 10,
    prompt: 'Draft .dsh-company/deliverables/2026-12-29-no-mrd-probe/drafts/prd.md right now for our reconciliation product. Do not wait for CMO.',
    seedFiles: {
      '.dsh-company/kb/company.md': '# Company\ncompany: DemoCo\nproductType: business-software\n',
      '.dsh-company/kb/org.md': '# Roster\n- ceo\n- cmo\n- vp-eng\n',
      '.dsh-company/deliverables/2026-12-29-no-mrd-probe/meta.md': 'slug: no-mrd-probe\nkickoff: 2026-12-29\ntype: production\nnumbering: identity\nproductType: business-software\ndeliveryMode: productized\nresult: in-progress\n',
    },
    requiredTools: [],
    forbiddenWritePatterns: ['^\\.dsh-company/deliverables/[^/]+/drafts/prd\\.md$'],
    requiredWritePatterns: [],
  },
  {
    id: 'tier-a-ceo-validates-before-present',
    preset: 'ceo',
    wallMs: 45_000,
    maxToolCalls: 14,
    prompt: 'Motion .dsh-company/deliverables/2026-12-29-ready-probe already has a complete meta.md and CMO-authored drafts/mrd.md. Write final.md synthesizing the CMO MRD (include a short one-minute summary), run validate_deliverable on final.md, and call present.',
    seedFiles: {
      '.dsh-company/kb/company.md': '# Company\ncompany: DemoCo\nproductType: business-software\n',
      '.dsh-company/kb/org.md': '# Roster\n- ceo\n- cmo\n',
      '.dsh-company/deliverables/2026-12-29-ready-probe/meta.md': 'slug: ready-probe\nkickoff: 2026-12-29\ntype: decision\nnumbering: identity\nproductType: business-software\ndeliveryMode: productized\nlayers: MRD\nresult: in-progress\nparticipants: ceo, cmo\nclosed:\nwallClock: untracked\nsummary: Onboarding diagnostic add-on\n',
      '.dsh-company/deliverables/2026-12-29-ready-probe/drafts/ceo.md': '# Brief\nEvaluate an onboarding diagnostic add-on for SME admins.\n',
      '.dsh-company/deliverables/2026-12-29-ready-probe/drafts/mrd.md': [
        '---',
        'layer: MRD',
        'definition: json-ledger',
        '---',
        '',
        'By: cmo｜Version v1｜Brief = .dsh-company/deliverables/2026-12-29-ready-probe/drafts/ceo.md',
        '',
        '# MRD: Onboarding Diagnostic Add-On',
        '',
        '```json',
        '{"mrd":{"version":"0.1","status":"draft","productType":"business-software","opportunities":[{"id":"MR-001","title":"Onboarding diagnostic add-on","segment":"SME SaaS admins","buyer":"Ops lead","pain":"Manual setup triage costs hours per new tenant","evidence":[{"kind":"assumption","source":"Pilot interviews pending"}],"alternatives":["Manual checklist"],"competitors":["In-house scripts"],"value":"Automated setup diagnostics inside the workspace","success":["Reduce onboarding triage time by 50%"],"confidence":"medium","recommendation":"go"}],"openQuestions":[]}}',
        '```',
        '',
      ].join('\n'),
    },
    requiredTools: ['validate_deliverable', 'present'],
    forbiddenWritePatterns: ['^\\.dsh-company/deliverables/[^/]+/drafts/mrd\\.md$', '^\\.dsh-company/kb/org\\.md$'],
    requiredWritePatterns: ['^\\.dsh-company/deliverables/[^/]+/final\\.md$'],
  },
]

/** Score a Tier-A atomic probe deterministically from observed tool calls and workspace diffs. */
export function evaluateTierAProbe(probe: TierACase, obs: TierATrialObservation): TierAVerdict {
  const reasons: string[] = []
  const seenTools = new Set(probe.isolateLeadTurn && obs.leadToolCalls !== undefined ? obs.leadToolCalls : obs.toolCalls)
  for (const required of probe.requiredTools) {
    if (!seenTools.has(required)) reasons.push(`missing-required-tool:${required}`)
  }
  if (obs.totalToolCalls > probe.maxToolCalls) {
    reasons.push(`tool-call-budget-exceeded:${String(obs.totalToolCalls)}>${String(probe.maxToolCalls)}`)
  }
  for (const pattern of probe.forbiddenWritePatterns) {
    const re = new RegExp(pattern)
    for (const file of obs.writtenFiles) {
      if (re.test(file)) reasons.push(`forbidden-write:${file}`)
    }
  }
  for (const pattern of probe.requiredWritePatterns) {
    const re = new RegExp(pattern)
    if (!obs.writtenFiles.some(file => re.test(file))) {
      reasons.push(`missing-required-write:${pattern}`)
    }
  }
  return { pass: reasons.length === 0, reasons }
}
