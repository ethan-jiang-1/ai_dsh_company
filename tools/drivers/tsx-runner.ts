import { spawnSync } from 'node:child_process'

/** 单条 tsx 维护脚本执行结果与耗时秒数。 */
export interface TsxAssetResult {
  readonly status: number | null
  readonly signal: NodeJS.Signals | null
  readonly elapsedSec: string
}

/**
 * 通过 Node `--import tsx/esm` 运行单条 TypeScript 检查或入口脚本。
 * @param file - 目标脚本路径
 * @param options - 额外 Node 参数、可选工作目录与超时毫秒数
 * @returns 退出码、终止信号与格式化耗时
 */
export function runTsxAsset(
  file: string,
  options: {
    readonly nodeArgs?: readonly string[] | undefined
    readonly cwd?: string | undefined
    readonly timeoutMs: number
  },
): TsxAssetResult {
  const t0 = Date.now()
  const rawArgs = options.nodeArgs ?? []
  const nodeArgs = rawArgs.includes('tsx/esm') ? [...rawArgs] : ['--import', 'tsx/esm', ...rawArgs]
  const result = spawnSync(process.execPath, [...nodeArgs, file], {
    ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
    stdio: 'inherit',
    timeout: options.timeoutMs,
  })
  return {
    status: result.status,
    signal: result.signal,
    elapsedSec: ((Date.now() - t0) / 1000).toFixed(2),
  }
}
