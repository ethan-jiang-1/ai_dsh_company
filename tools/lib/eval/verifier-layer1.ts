/**
 * Evaluation re-export delegating directly to production Layer-1 precheck
 * (`packages/company-pack/src/lib/docs/quality-loop-precheck.ts`). Zero shadow regex.
 */
export {
  runQualityLoopLayer1Precheck as runVerifierLayer1Precheck,
  UNIFIED_REQUIREMENT_ID_RE,
  extractQualityLoopPromptPaths,
  type ExtractedQualityLoopPaths,
  type VerifierLayer1Finding,
  type VerifierLayer1Input,
} from '../../../packages/company-pack/src/lib/docs/quality-loop-precheck.ts'
