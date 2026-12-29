/**
 * Pure command-line parsing helpers for `/cultivation` subcommands (zero I/O, zero Cordis).
 *
 * Delegates directly to the shared symmetric codec `lib/commands/cultivation-command-codec.ts`
 * so client/host share one encode/decode contract.
 */
export {
  parseCultivationFlags as parseCultivationCommandFlags,
  splitCultivationBody as splitBody,
  type ParsedCultivationFlags,
} from '../../lib/commands/cultivation-command-codec.ts'
