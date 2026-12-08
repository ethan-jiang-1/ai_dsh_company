import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/**
 * 按需将审计或探针载荷同步落盘为 `--json-out` 与 `--md-out` 产物。
 * @param options - 输出路径、JSON 载荷及按需触发的 Markdown 渲染器
 */
export function writeReportOutputs(options: {
  readonly jsonOut?: string | undefined
  readonly mdOut?: string | undefined
  readonly payload: unknown
  readonly renderMarkdown: () => string
}): void {
  if (options.jsonOut !== undefined) {
    mkdirSync(dirname(resolve(options.jsonOut)), { recursive: true })
    writeFileSync(resolve(options.jsonOut), `${JSON.stringify(options.payload, null, 2)}\n`, 'utf8')
  }
  if (options.mdOut !== undefined) {
    mkdirSync(dirname(resolve(options.mdOut)), { recursive: true })
    writeFileSync(resolve(options.mdOut), `${options.renderMarkdown()}\n`, 'utf8')
  }
}
