// session-store 目录键的**唯一家**（BUG-286 / F3 + BUG-1124 与 vendor/dsh projectKey 对齐）。
//
// 为什么不直接 import vendor `format.ts`：`tsconfig.scripts.json` 严守 `paths: {}`，而上游 `format.ts`
// 依赖 `@deepseek-ai/dsh-session`；此处逐字镜像 `vendor/dsh/packages/session/session-persistence-jsonl/src/format.ts`
// `projectKey(cwd)` 算法，并由 `tests/tools/session-store-key.spec.ts` 直接对照上游真实现跑差分等价矩阵。
// 键派生只能从这里出；`company-root-carriers` 门禁扫 `checks/**` 与 `tools/**` 禁止手写。

/**
 * 会话目录键（与 `vendor/dsh` `projectKey(cwd)` 逐字一致）：
 * 分隔符 `/`, `\`, `:` 折叠成 `-`，其余非 `[A-Za-z0-9._-]` 或 `~` 的 UTF-16 码元转 `~XXXX`，
 * 剥离前导 `-`（空则取 `'root'`），截断至 251 字符后包 `--<slug>--`。
 * @param cwd - 工作区路径（不可为空字符串）。
 * @returns `sessions/` 下的单段目录名。
 */
export function sessionStoreKey(cwd: string): string {
  if (cwd.length === 0) throw new Error('cannot encode an empty project path')
  let readable = ''
  let separatorRun = false
  for (let i = 0; i < cwd.length; i += 1) {
    const code = cwd.charCodeAt(i)
    const ch = String.fromCharCode(code)
    if (ch === '/' || ch === '\\' || ch === ':') {
      if (!separatorRun) readable += '-'
      separatorRun = true
    } else if (ch !== '~' && /^[A-Za-z0-9._-]$/u.test(ch)) {
      readable += ch
      separatorRun = false
    } else {
      readable += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
      separatorRun = false
    }
  }
  const slug = readable.replace(/^-+/u, '') || 'root'
  return `--${slug.slice(0, 251)}--`
}
