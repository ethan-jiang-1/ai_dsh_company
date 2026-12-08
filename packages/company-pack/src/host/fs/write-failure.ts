/**
 * 写入失败的 errno 归一（BUG-647/648/650）。
 *
 * 为什么单独成件：命令面多处把 `(error as Error).message` 直接拼进用户回执——Node 的 errno 消息天然带
 * **主机绝对路径**（`EACCES: permission denied, open '<home>/…/x.json.1234.tmp'`），在 zh 界面里还夹英文。
 * 这里只保留 errno 码（`EACCES` 等）或错误类名，**绝不回显路径与原始消息**；需要成句的地方用
 * {@link writeFailureClause} 拼一句本地化建议。
 *
 * 放在 `host/fs/` 是因为它属于文件系统失败的分类，`host/cultivation` 与 `host/ledger` 都能用，且不引入域间边。
 */

/** 写入语义的 errno 码（越界/权限/空间）。 */
export const WRITE_ERRNO_CODES: readonly string[] = ['EACCES', 'EPERM', 'EROFS', 'ENOSPC', 'EDQUOT']

/** 取 errno 码（不是 errno 形状返回 `undefined`）。 */
export function errnoCodeOf(error: unknown): string | undefined {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? (error as { readonly code?: unknown }).code
    : undefined
  return typeof code === 'string' ? code : undefined
}

/**
 * 失败原因的**无路径**短句。
 * @param error - 捕获到的异常。
 * @param tr - 本地化构造器（zh, en）。
 * @returns 本地化短句（不含路径/原始消息）。
 */
export function writeFailureClause(error: unknown, tr: (zh: string, en: string) => string): string {
  const code = errnoCodeOf(error)
  if (code !== undefined && WRITE_ERRNO_CODES.includes(code)) {
    return tr(`目录不可写或磁盘已满（${code}）`, `directory not writable or disk full (${code})`)
  }
  const name = error instanceof Error && error.name !== '' ? error.name : typeof error
  return tr(`意外错误（${name}）`, `unexpected error (${name})`)
}

/**
 * 把文本里的主机绝对路径收敛成工作区内相对位置（BUG-663）。
 *
 * `UnsafeCultivationPathError` / `UnsafeCompanyPathError` 的 message 里带的是 `<home>/…/.dsh-company/…`、
 * `<home>/company/methods/…` 这类绝对路径；命令面把它们当用户文案渲染时就会泄漏主机路径。
 * 这里只保留可定位的尾部（`.dsh-company/…`、`company/methods/…`），其余原样。
 * @param text - 待收敛的文案。
 * @returns 去除主机前缀后的文案。
 */
export function redactHostPaths(text: string): string {
  return text
    // 从第一个 "/" 起、到已知锚点为止（用于吃掉 `<home>/…/` 前缀）；不含空白/引号/中文标点，避免吃掉叙述文字。
    .replace(/\/[^\s'"()（）:：,，。]*\/\.dsh-company\//g, '.dsh-company/')
    .replace(/\/[^\s'"()（）:：,，。]*\/company\/methods\//g, 'company/methods/')
}
