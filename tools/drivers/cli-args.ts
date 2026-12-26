/** 参数读取器，供维护脚本无副作用判定布尔开关与键值对参数。 */
export interface ArgReader {
  readonly has: (flag: string) => boolean
  readonly valueOf: (flag: string) => string | undefined
}

/**
 * 命中 `--help` 或 `-h` 时打印用法并正常退出进程。
 * @param argv - 命令行参数列表
 * @param usage - 打印的帮助文本
 */
export function exitOnHelp(argv: readonly string[], usage: string): void {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(usage)
    process.exit(0)
  }
}

/**
 * 读取键值对命令行参数；遇到缺值、空串或紧邻另一 `--` 开关时抛 RangeError。
 * @param argv - 命令行参数列表
 * @param flag - 参数开关名（含 `--`）
 * @param missingMessage - 自定义缺值错误信息
 * @returns 参数字符串值，未提供该开关时返回 undefined
 */
export function readFlagValue(argv: readonly string[], flag: string, missingMessage?: string): string | undefined {
  const idx = argv.indexOf(flag)
  if (idx === -1) return undefined
  const val = argv[idx + 1]
  if (typeof val !== 'string' || val === '' || val.startsWith('--')) {
    throw new RangeError(missingMessage ?? `${flag} requires a value`)
  }
  return val
}

/**
 * 构造轻量的命令行布尔开关与可选参数读取器。
 * @param argv - 命令行参数列表
 * @returns 绑定到 argv 的读取器对象
 */
export function createArgReader(argv: readonly string[]): ArgReader {
  return {
    has: (flag: string): boolean => argv.includes(flag),
    valueOf: (flag: string): string | undefined => {
      const index = argv.indexOf(flag)
      return index >= 0 ? argv[index + 1] : undefined
    },
  }
}

export interface KnownFlagsOptions {
  /** CLI label used in error messages. */
  readonly label: string
  /** Flags that take no value (e.g. `--json`, `--self-test`). */
  readonly booleanFlags?: readonly string[]
  /** Flags that take exactly one following value (or `=value` when `allowEquals` is true). */
  readonly valueFlags?: readonly string[]
  /** Flags that consume exactly N following non-flag tokens (e.g. `{ '--compare': 2 }`). */
  readonly multiValueFlags?: Readonly<Record<string, number>>
  /** Allow `--flag=value` syntax for entries in `valueFlags`. */
  readonly allowEquals?: boolean
}

export type FlagValidationResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

/**
 * Validate argv against an explicit allowlist of flags, failing closed on unknown flags,
 * missing/flag-shaped values, or stray positional tokens. `--help`/`-h` are always accepted.
 * @param argv - Raw CLI argument slice (`process.argv.slice(2)`).
 * @param options - Allowed flags and validation behavior.
 * @returns Structured pass/fail result with actionable error text.
 */
export function validateKnownFlags(argv: readonly string[], options: KnownFlagsOptions): FlagValidationResult {
  const boolSet = new Set(options.booleanFlags ?? [])
  const valueSet = new Set(options.valueFlags ?? [])
  const multiMap = options.multiValueFlags ?? {}
  const allowEquals = options.allowEquals === true
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] ?? ''
    if (token === '--help' || token === '-h' || boolSet.has(token)) continue
    if (allowEquals) {
      const eq = token.indexOf('=')
      if (eq > 0 && valueSet.has(token.slice(0, eq))) {
        const inlineVal = token.slice(eq + 1)
        if (inlineVal === '') return { ok: false, error: `${options.label}: ${token.slice(0, eq)} requires a value` }
        continue
      }
    }
    if (valueSet.has(token)) {
      const next = argv[i + 1]
      if (next === undefined || next === '' || next.startsWith('--')) {
        return { ok: false, error: `${options.label}: ${token} requires a value` }
      }
      i += 1
      continue
    }
    if (Object.hasOwn(multiMap, token)) {
      const arity = multiMap[token] ?? 0
      for (let k = 1; k <= arity; k += 1) {
        const next = argv[i + k]
        if (next === undefined || next === '' || next.startsWith('--')) {
          return { ok: false, error: `${options.label}: ${token} requires ${String(arity)} value(s)` }
        }
      }
      i += arity
      continue
    }
    return { ok: false, error: `${options.label}: unknown flag or unexpected argument: ${token}` }
  }
  return { ok: true }
}

/**
 * Exit with code 2 after printing to stderr if argv contains any unknown or malformed flag.
 * @param argv - Raw CLI argument slice (`process.argv.slice(2)`).
 * @param options - Allowed flags and validation behavior.
 */
export function exitOnUnknownFlags(argv: readonly string[], options: KnownFlagsOptions): void {
  const checked = validateKnownFlags(argv, options)
  if (!checked.ok) {
    console.error(checked.error)
    process.exit(2)
  }
}

/** Strip leading standalone `--` separator passed through by `pnpm <script> -- ...`. */
export function stripPnpmSeparator(argv: readonly string[]): readonly string[] {
  return argv[0] === '--' ? argv.slice(1) : argv
}

/**
 * Strip optional pnpm `--` separator, handle `--help`/`-h`, and validate flags against an allowlist.
 * @returns Normalized argv ready for flag reading.
 */
export function prepareKnownFlagsArgv(
  rawArgv: readonly string[],
  usage: string,
  options: KnownFlagsOptions,
): readonly string[] {
  const args = stripPnpmSeparator(rawArgv)
  exitOnHelp(args, usage)
  exitOnUnknownFlags(args, options)
  return args
}

/** Read an optional `--flag value` or `--flag=value` argument from `argv`. */
export function readOptionalFlagValue(argv: readonly string[], name: string): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === name) return argv[i + 1]
    if (token?.startsWith(`${name}=`) === true) return token.slice(name.length + 1)
  }
  return undefined
}
