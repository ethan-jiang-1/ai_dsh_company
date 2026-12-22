/**
 * `/req check` / `/prd check` 的 deliverables 目录解析（2026-11-10 BUG-057）。
 *
 * 为什么单独成 lib：两条命令都把操作员给的 slug 直接 `join(workspace, '.dsh-company/deliverables', slug, 'drafts')`，
 * `path.join` 会规范化 `..`，于是 `../zz-outside` 能读到 deliverables 根之外。修复只该有一份判据：
 * slug 必须是**单段目录名**，且解析结果必须仍在 deliverables 根内（defense in depth）。
 *
 * 只读路径；不创建目录、不读写文件。
 */
import { isRelativeEscape } from '../../lib/shared/path-sanitize.ts'
import { lstatSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { isInside } from '../fs/safe-file.ts'
import { ensureCompanyRoot } from '../run-bundle/company-root.ts'

/** deliverables 目录名：字母/数字开头，允许 `._-`；拒绝 `.`/`..` 与路径分隔符。 */
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

export type DeliverablePath =
  | { readonly ok: true; readonly root: string; readonly dir: string }
  | { readonly ok: false; readonly text: string }

/**
 * 把一个操作员 slug 解析成 deliverables 根与 `drafts/` 目录。
 * @param workspace 公司 workspace（绝对/规范路径由调用方保证）。
 * @param slug 操作员输入的单段目录名。
 * @returns `ok: false` 时 text 是可直接回给操作员的错误；`ok: true` 时 root=交付物目录、dir=drafts。
 */
export function resolveDeliverablePath(
  workspace: string,
  slug: string,
  text: (zh: string, en: string) => string = zh => zh,
): DeliverablePath {
  if (!SLUG.test(slug) || slug === '.' || slug === '..') {
    return {
      ok: false,
      text: text(`非法 deliverables 目录名「${slug}」：只允许单段目录名（字母/数字/._-；不能含 /、\\、. 或 ..）`, `Invalid deliverables directory "${slug}": a single path segment is required (letters/digits/._-; no /, \\, . or ..)`),
    }
  }
  const lang: 'zh' | 'en' = text('zh', 'en') === 'en' ? 'en' : 'zh'
  let companyRoot: string
  try { companyRoot = ensureCompanyRoot(workspace, { lang }) } catch (error) {
    const err = error as Error & { readonly messageEn?: string }
    return { ok: false, text: lang === 'en' && typeof err.messageEn === 'string' ? err.messageEn : err.message }
  }
  const deliverablesRoot = join(companyRoot, 'deliverables')
  const root = join(deliverablesRoot, slug)
  const dir = join(root, 'drafts')
  const rel = relative(deliverablesRoot, dir)
  if (rel === '' || isRelativeEscape(rel) || isAbsolute(rel)) {
    return { ok: false, text: text(`非法 deliverables 目录名「${slug}」：越出 deliverables 根`, `Invalid deliverables directory "${slug}": it escapes the deliverables root`) }
  }
  // 交付物目录本身是 symlink / 真实目标在 company root 外 → 不读（BUG-113）。
  try {
    const info = lstatSync(root)
    if (info.isSymbolicLink()) return { ok: false, text: text(`交付物目录是 symlink，拒绝读取：.dsh-company/deliverables/${slug}`, `The deliverable directory is a symlink; refusing to read: .dsh-company/deliverables/${slug}`) }
    if (!info.isDirectory()) return { ok: false, text: text(`交付物目录不是目录：.dsh-company/deliverables/${slug}`, `The deliverable path is not a directory: .dsh-company/deliverables/${slug}`) }
    if (!isInside(companyRoot, root)) return { ok: false, text: text(`交付物目录真实路径越出 company root：.dsh-company/deliverables/${slug}`, `The deliverable directory resolves outside the company root: .dsh-company/deliverables/${slug}`) }
  } catch { /* intentional-fallback: 目录缺失交给命令报缺文档 */ }
  return { ok: true, root, dir }
}
