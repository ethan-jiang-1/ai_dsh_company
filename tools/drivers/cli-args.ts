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
