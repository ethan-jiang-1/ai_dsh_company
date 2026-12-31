/**
 * release 就绪判据（纯逻辑；**唯一家**，2026-11-19 BUG-280/282）。
 *
 * 为什么：`stamp` 与 `check` 各写一份「manifest 是否对得上产物」的检查——stamp 少了 check 的
 * 若干项，于是两个入口对同一棵树可以给出不同结论（BUG-282）。手册也是产物（同源生成），
 * 但它的判据只活在 `pnpm verify` 的 dist-manual 门禁里，发布路径不查（BUG-280）。
 * 这里把两件都收成纯函数：入口只负责读盘/写盘，判据只有一份。
 */
import { unknownText } from '../core/window-contract.ts'
import { renderInstallManual } from './install-manual.ts'

export interface ManualHeaderCells {
  version: string
  tarballName: string
}

export interface ReadinessInput {
  manifest: unknown
  version: string
  sourceFingerprint: string
  pipelineFingerprint: string
  artifactSha256: string
}

/** 从手册表头读稳定渲染输入（版本/包名；易变 sha256 与日期归同目录 `.sha256` 旁文件）。 */
export function manualHeaderCells(manual: unknown): ManualHeaderCells | undefined {
  if (typeof manual !== 'string') return undefined
  const cell = (label: string): string | undefined => {
    const line = manual.split('\n').find(candidate => candidate.startsWith(`| ${label} |`))
    if (line === undefined) return undefined
    const raw = line.split('|').slice(2, -1).join('|').trim()
    return /`([^`]+)`/.exec(raw)?.[1]?.trim() ?? raw
  }
  const tarballName = cell('安装包')
  const version = cell('版本')
  if (version === undefined || tarballName === undefined) return undefined
  return { version, tarballName }
}

/**
 * 手册必须是**当前模板的产物**（逐字节等于用自身表头字段重渲染的结果）。
 */
export function manualProductProblem({ manual, version, expectedTag }: {
  manual: unknown
  version: string
  expectedTag: string
}): string | undefined {
  const cells = manualHeaderCells(manual)
  if (typeof manual !== 'string' || cells === undefined) {
    return '手册表头缺版本/安装包（不是模板产物，或手改坏了表头）'
  }
  if (cells.version !== version) return `手册版本 ${cells.version} ≠ package ${version}`
  const rendered = renderInstallManual({ ...cells, version, expectedTag, entries: 0 })
  if (rendered === manual) return undefined
  let at = 0
  while (at < rendered.length && at < manual.length && rendered[at] === manual[at]) at += 1
  const around = (text: string): string => JSON.stringify(text.slice(Math.max(0, at - 40), at + 60))
  return `手册不是当前模板的产物：首处差异 @${String(at)} 模板=${around(rendered)} 手册=${around(manual)}`
}

interface ManifestShape {
  version?: unknown
  sourceFingerprint?: unknown
  pipelineFingerprint?: unknown
  dirty?: unknown
  artifact?: { sha256?: unknown }
  checks?: Record<string, unknown>
}

/**
 * 「manifest 对得上当前源码/管线/产物」的判据（`--verify` 的入口前置、以及 stamp/check 的前半段）。
 * 只判**可提前判**的三项身份；脏树与 checks 状态在 `readinessProblems` 里补。
 * @returns 问题列表（空 = 产物身份对齐）
 */
export function artifactAlignmentProblems({
  manifest,
  version,
  sourceFingerprint,
  pipelineFingerprint,
  artifactSha256,
}: ReadinessInput): string[] {
  if (manifest === undefined || manifest === null || typeof manifest !== 'object') return ['缺 release-manifest.json；先 --prepare/--verify']
  const rec = manifest as ManifestShape
  const problems: string[] = []
  if (rec.version !== version) problems.push(`manifest 版本 ${unknownText(rec.version, 'undefined')} ≠ package ${version}`)
  if (rec.sourceFingerprint !== sourceFingerprint) problems.push('pack 源码面已变但 _dist 没重打')
  if (rec.pipelineFingerprint !== pipelineFingerprint) problems.push('发布管线已变但 _dist 没重打')
  if (rec.artifact?.sha256 !== artifactSha256) problems.push('manifest sha256 与当前 tgz 不一致')
  return problems
}

/** `release --verify` 必跑的硬门禁（与 CI/pre-push 同一集合：READY 必须蕴含可推 + CI 绿）。 */
export const REQUIRED_RELEASE_CHECKS = ['verify', 'typecheck', 'lint', 'dup', 'test:checks', 'test'] as const

/** 同树判据：manifest 的 commit tree 与 HEAD 的 tree 相同（squash / amend message 不改内容）。 */
export function sameTreeShas(manifestTreeSha: string, headTreeSha: string): boolean {
  return manifestTreeSha !== '' && manifestTreeSha === headTreeSha
}

/** `release --verify` 必跑的真入口 smoke。 */
export const REQUIRED_RELEASE_SMOKES = [
  'release-smoke',
  'preset-smoke',
  'company-entry-smoke',
  'client-load-smoke',
  'replay-smoke',
  'present-catalog-smoke',
] as const

/**
 * manifest 与当前仓库/产物的就绪判据（`--stamp` 与 `--check` 共用）。
 * **不含** gitSha 判定（那是两入口唯一允许的差别：stamp 就是要把 gitSha 挪到 HEAD）。
 * @returns 问题列表（空 = 就绪）
 */
export function readinessProblems({ manifest, version, sourceFingerprint, pipelineFingerprint, artifactSha256 }: ReadinessInput): string[] {
  const problems = artifactAlignmentProblems({ manifest, version, sourceFingerprint, pipelineFingerprint, artifactSha256 })
  if (manifest === undefined || manifest === null || typeof manifest !== 'object') return problems
  const rec = manifest as ManifestShape
  if (rec.dirty !== false) problems.push('manifest 记录的是脏树（发布字节不对应一个干净 commit；重跑 --verify）')
  const checks = rec.checks ?? {}
  const missingChecks = REQUIRED_RELEASE_CHECKS.filter(key => checks[key] !== 'pass')
  if (missingChecks.length > 0) problems.push(`manifest 缺发布前检查通过：${missingChecks.join(', ')}（--prepare 后必须 --verify）`)
  const missingSmokes = REQUIRED_RELEASE_SMOKES.filter(key => checks[key] !== 'pass')
  if (missingSmokes.length > 0) problems.push(`manifest 缺发布 smoke 通过：${missingSmokes.join(', ')}`)
  const notPass = Object.entries(checks).filter(([, status]) => status !== 'pass')
  if (notPass.length > 0) {
    problems.push(`manifest 有未通过的检查：${notPass.map(([name, status]) => `${name}=${unknownText(status, 'undefined')}`).join(', ')}`)
  }
  return problems
}
