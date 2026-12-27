/**
 * Bashless host tool `quality_loop_verdict_hash` (BUG-520).
 * Replaces `node ... verdict-hash.mjs` shell invocations in `vp-eng` / `ceo` quality-loop
 * workflows because all presets dropped `@deepseek-ai/dsh-tool-bash` (BUG-428).
 */
import { createHash } from 'node:crypto'
import { isAbsolute, relative, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  ARTIFACT_SHA256_FIELD,
  BRIEF_ARTIFACT_PATH_RE,
  checkVerdictText,
  fixVerdictText,
  normalizeVerdictBody,
  splitVerdictText,
  verdictArtifactSha256,
} from '../../lib/docs/verdict-hash.ts'
import { RUN_BUNDLE_DIR, RUN_BUNDLE_DIR_RE } from '../../lib/shared/run-bundle-paths.ts'
import { sessionHeaderCwd } from '../../lib/shared/session-header.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { isInside, pathExists, plainFileProblem, readBoundedRegularFileNoFollow } from '../fs/safe-file.ts'
import { redactHostPaths } from '../fs/write-failure.ts'
import { sanitizeToolContentFinalizer } from '../fs/tool-output-sanitizer.ts'
import { canonicalPath } from '../run-bundle/paths.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'
import { writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'
import { registerLocalizedRegistration } from './localized-command.ts'

export interface VerdictHashToolOptions {
  readonly workspace?: string | undefined
  readonly dataBlocked?: boolean | undefined
  readonly blockedReason?: string | undefined
  readonly blockedReasonEn?: string | undefined
  readonly language?: Pick<CompanyLanguageState, 'text' | 'subscribe'> | undefined
}

export const VERDICT_HASH_ERROR_CODES = [
  'WORKSPACE_UNRESOLVED',
  'PATH_REQUIRED',
  'PATH_FORBIDDEN',
  'PATH_INVALID',
  'FILE_TOO_LARGE',
  'READ_ONLY_SANDBOX',
  'WRITE_PAUSED',
  'HASH_MISMATCH',
  'ARTIFACT_MISMATCH',
  'INVALID_VERDICT',
  'INTERNAL_ERROR',
] as const

export type VerdictHashErrorCode = (typeof VERDICT_HASH_ERROR_CODES)[number]

/** Compute lowercase hex sha256 digest of a normalized UTF-8 string. */
export function verdictBodyHash(text: string): string {
  return sha256Normalized(normalizeVerdictBody(text))
}

function sha256Normalized(normalizedBody: string): string {
  return createHash('sha256').update(normalizedBody, 'utf8').digest('hex')
}

function sha256RawUtf8(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

const VERDICT_REL_RE = new RegExp(`^(${RUN_BUNDLE_DIR_RE}/deliverables/[^/]+)/quality-loop/[^/]+\\.md$`)

function resolveReviewedArtifactSha256(
  anchorRoot: string,
  deliverableDirRel: string,
  headerArtifactField: string | undefined,
): string | undefined {
  let briefArtifactRel: string | undefined
  const briefPath = resolve(anchorRoot, deliverableDirRel, 'quality-loop/brief.md')
  if (plainFileProblem(anchorRoot, briefPath) === null) {
    const brief = readBoundedRegularFileNoFollow(briefPath, 256 * 1024)
    if (brief.ok) {
      const m = BRIEF_ARTIFACT_PATH_RE.exec(brief.text)
      if (m?.[1] !== undefined && m[1].trim() !== '') briefArtifactRel = m[1].trim()
    }
  }
  // 单一权威目标（与 prd-gate 同口径）：显式 header.artifact > brief.md 产物路径 > final.md，
  // 显式目标缺失或越界时直接 fail-closed 返回 undefined，绝不静默回退到 final.md。
  const rawCandidate = headerArtifactField?.trim() || briefArtifactRel || 'final.md'
  const deliverableAbs = canonicalPath(resolve(anchorRoot, deliverableDirRel))
  const candidateAbs = rawCandidate.startsWith(`${RUN_BUNDLE_DIR}/`)
    ? resolve(anchorRoot, rawCandidate)
    : resolve(anchorRoot, deliverableDirRel, rawCandidate)
  if (plainFileProblem(anchorRoot, candidateAbs) !== null) return undefined
  if (!isInside(deliverableAbs, canonicalPath(candidateAbs))) return undefined
  const bounded = readBoundedRegularFileNoFollow(candidateAbs, 2 * 1024 * 1024)
  return bounded.ok ? sha256RawUtf8(bounded.text) : undefined
}

interface SandboxPolicyLike {
  resolve?(request: { readonly session?: unknown }): { readonly mode?: unknown } | undefined
}

function resolveSessionWorkspaces(
  ctx: Context,
  exec: { readonly agent?: unknown },
  configuredWorkspace?: string,
): { readonly anchorRoot: string | undefined; readonly liveCwd: string | undefined } {
  const agent = exec.agent as { readonly session?: { readonly header?: { readonly cwd?: unknown } } } | undefined
  const getSvc = (ctx as { readonly get?: (name: string) => unknown }).get
  const wd = typeof getSvc === 'function'
    ? getSvc.call(ctx, 'workingDirectory') as { get?(session: unknown): unknown } | undefined
    : undefined
  let liveCwd: string | undefined
  if (typeof wd?.get === 'function' && agent?.session !== undefined) {
    try {
      const live = wd.get(agent.session)
      if (typeof live === 'string' && live.trim() !== '') liveCwd = live
    } catch (error: unknown) {
      // intentional-fallback: fall back to frozen header cwd
      console.warn(`[company-pack] verdict-hash workingDirectory.get failed: ${String(error)}`)
    }
  }
  const headerCwd = sessionHeaderCwd(agent?.session)
  const configured = configuredWorkspace !== undefined && configuredWorkspace.trim() !== '' ? configuredWorkspace : undefined
  // BUG-826：统一使用 resolveCompanySessionRoot，严禁 `?? sessionCwd` 回落到危险根或内层 v99 子目录。
  const resolved = resolveCompanySessionRoot({
    ...(headerCwd === undefined ? {} : { cwd: headerCwd }),
    ...(configured === undefined ? {} : { bootWorkspace: configured }),
  })
  return {
    anchorRoot: resolved.root,
    liveCwd,
  }
}

function resolveVerdictTargetPath(anchorRoot: string, liveCwd: string | undefined, rawPath: string): string {
  if (isAbsolute(rawPath)) return resolve(rawPath)
  const fromAnchor = resolve(anchorRoot, rawPath)
  const norm = rawPath.replaceAll('\\', '/').replace(/^\.\//, '')
  if (norm.startsWith(`${RUN_BUNDLE_DIR}/`) || pathExists(fromAnchor)) return fromAnchor
  if (liveCwd !== undefined && isInside(canonicalPath(anchorRoot), canonicalPath(liveCwd))) {
    return resolve(liveCwd, rawPath)
  }
  return fromAnchor
}

/** 通过公司盘统一原子写原语写回 quality-loop 裁决文件（供 `company-root-safety` 矩阵验证，BUG-680）。 */
export function writeVerdictFileAtomic(workspace: string, relPosix: string, content: string): void {
  writeCompanyAtomic(workspace, relPosix, content)
}

/** Register `quality_loop_verdict_hash` tool on the host plugin context. */
export function registerVerdictHashTool(ctx: Context, options: VerdictHashToolOptions = {}): void {
  // BUG-715：描述与回执随公司语言（旧实现声明了 language 却从不读）。
  const text = (zh: string, en: string): string => options.language?.text(zh, en) ?? en
  const definition = () => defineTool({
    name: 'quality_loop_verdict_hash',
    description: text(
      '计算、回填（`fix`）或校验（`check`）`quality-loop/verdict-r<N>.md` 头行的 `body-sha256`，无需 shell。',
      'Compute, backfill (`fix`), or verify (`check`) the `body-sha256` header token of `quality-loop/verdict-r<N>.md` without shell execution.',
    ),
    parameters: {
      action: {
        type: 'string',
        required: true,
        enum: ['fix', 'check', 'hash'],
        description: '`fix` updates `body-sha256` in a verdict file; `check` verifies header matches body; `hash` computes sha256 for raw body text.',
      },
      path: {
        type: 'string',
        description: 'Workspace-relative or in-workspace path to the verdict file (required for fix/check).',
      },
      body: {
        type: 'string',
        description: 'Raw verdict body text (for action=hash).',
      },
    },
    timeoutMs: 15_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          hash: { type: 'string' },
          actual: { type: 'string' },
          expected: { type: 'string' },
          artifactHash: { type: 'string' },
          actualArtifact: { type: 'string' },
          expectedArtifact: { type: 'string' },
          errorCode: { type: 'string', enum: [...VERDICT_HASH_ERROR_CODES] },
          note: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    finalizeContent: sanitizeToolContentFinalizer,
    execute(args, exec) {
      const action = args.action
      const run = () => {
        if (action === 'hash') {
          const hash = verdictBodyHash(typeof args.body === 'string' ? args.body : '')
          return { ok: true, hash, note: `body-sha256=${hash}` }
        }
        const { anchorRoot, liveCwd } = resolveSessionWorkspaces(ctx, exec, options.workspace)
        if (anchorRoot === undefined) {
          return {
            ok: false,
            errorCode: 'WORKSPACE_UNRESOLVED' as const,
            note: text('无法解析当前会话的工作区目录，verdict 文件访问失败。', 'Cannot resolve active workspace directory for verdict file access.'),
          }
        }
        const rawPath = typeof args.path === 'string' ? args.path.trim() : ''
        if (rawPath === '') {
          return {
            ok: false,
            errorCode: 'PATH_REQUIRED' as const,
            note: text('`fix` / `check` 需要 `path` 参数。', 'Parameter `path` is required when action is `fix` or `check`.'),
          }
        }
        const target = resolveVerdictTargetPath(anchorRoot, liveCwd, rawPath)
        const problem = plainFileProblem(anchorRoot, target)
        if (problem !== null) {
          return {
            ok: false,
            errorCode: problem === 'outside' ? 'PATH_FORBIDDEN' as const : 'PATH_INVALID' as const,
            note: problem === 'outside'
              ? text(`禁止：路径解析到工作区之外（${rawPath}）。`, `Forbidden: path resolves outside workspace (${rawPath}).`)
              : text(`verdict 文件不可用（${problem}）：${rawPath}。`, `Invalid or unreadable verdict file (${problem}): ${rawPath}.`),
          }
        }
        try {
          // BUG-1097：check 与 fix 共享 VERDICT_REL_RE 范围校验及 2 MiB 同步读盘上限。
          const relPosix = relative(canonicalPath(anchorRoot), canonicalPath(target)).replaceAll('\\', '/')
          const relMatch = VERDICT_REL_RE.exec(relPosix)
          if (relMatch === null) {
            return {
              ok: false,
              errorCode: 'PATH_FORBIDDEN' as const,
              note: `Forbidden: access is restricted to quality-loop verdict markdown files under .dsh-company/deliverables/<slug>/quality-loop/*.md (${rawPath}).`,
            }
          }
          const deliverableDirRel = relMatch[1] ?? ''
          const bounded = readBoundedRegularFileNoFollow(target, 2 * 1024 * 1024)
          if (!bounded.ok) {
            return {
              ok: false,
              errorCode: bounded.reason === 'not-file' ? 'PATH_INVALID' as const : 'FILE_TOO_LARGE' as const,
              note: bounded.reason === 'not-file'
                ? `Verdict path is not a regular file: ${rawPath}.`
                : 'Verdict file exceeds 2 MiB limit.',
            }
          }
          const current = bounded.text
          if (action === 'fix') {
            const getSvc = (ctx as { readonly get?: (name: string) => unknown }).get
            const hostPolicy = typeof getSvc === 'function'
              ? getSvc.call(ctx, 'sandboxPolicy') as SandboxPolicyLike | undefined
              : undefined
            const agentCtx = exec.agent as {
              readonly ctx?: { readonly get?: (name: string) => unknown }
              readonly session?: unknown
            } | undefined
            const agentPolicy = typeof agentCtx?.ctx?.get === 'function'
              ? agentCtx.ctx.get('sandboxPolicy') as SandboxPolicyLike | undefined
              : undefined
            const policySvc = agentPolicy ?? hostPolicy
            const resolvedPolicy = typeof policySvc?.resolve === 'function'
              ? policySvc.resolve(agentCtx?.session === undefined ? {} : { session: agentCtx.session })
              : undefined
            if (resolvedPolicy?.mode === 'read-only') {
              return { ok: false, errorCode: 'READ_ONLY_SANDBOX' as const, note: 'Cannot modify verdict file in read-only sandbox mode.' }
            }
            const liveBlocked = companyWriteBlockReason()
            if (options.dataBlocked === true || liveBlocked !== null) {
              const reason = liveBlocked !== null
                ? (companyWriteBlockReasonEn() ?? liveBlocked)
                : (options.blockedReasonEn ?? options.blockedReason ?? 'workspace writes paused')
              return {
                ok: false,
                errorCode: 'WRITE_PAUSED' as const,
                note: text(`公司数据已停写（${liveBlocked ?? options.blockedReason ?? 'workspace writes paused'}）。`, `Company data writes are paused (${reason}).`),
              }
            }
            const targetBlock = targetWorkspaceWriteBlockReason(anchorRoot)
            if (targetBlock !== null) {
              return {
                ok: false,
                errorCode: 'WRITE_PAUSED' as const,
                note: text(`公司数据已停写（${targetBlock.zh}）。`, `Company data writes are paused (${targetBlock.en}).`),
              }
            }
            const split = splitVerdictText(current)
            const wantsArtifact = Object.hasOwn(split.fields, ARTIFACT_SHA256_FIELD)
            const artifactSha256 = wantsArtifact
              ? resolveReviewedArtifactSha256(anchorRoot, deliverableDirRel, split.fields.artifact)
              : undefined
            if (wantsArtifact && artifactSha256 === undefined) {
              return {
                ok: false,
                errorCode: 'PATH_INVALID' as const,
                note: 'Header declares artifact-sha256, but no readable reviewed artifact was found inside the deliverable directory.',
              }
            }
            const { text: updated, hash } = fixVerdictText(
              current,
              sha256Normalized,
              artifactSha256 === undefined ? undefined : { artifactSha256 },
            )
            writeVerdictFileAtomic(anchorRoot, relPosix, updated)
            return {
              ok: true,
              hash,
              ...(artifactSha256 === undefined ? {} : { artifactHash: artifactSha256 }),
              note: artifactSha256 === undefined ? `body-sha256=${hash}` : `body-sha256=${hash} artifact-sha256=${artifactSha256}`,
            }
          }
          const split = splitVerdictText(current)
          const actualArtifactField = verdictArtifactSha256(split.fields)
          const expectedArtifactSha = actualArtifactField === null
            ? undefined
            : resolveReviewedArtifactSha256(anchorRoot, deliverableDirRel, split.fields.artifact)
          if (actualArtifactField !== null && expectedArtifactSha === undefined) {
            return {
              ok: false,
              errorCode: 'ARTIFACT_MISMATCH' as const,
              actualArtifact: actualArtifactField,
              note: 'Header declares artifact-sha256, but the reviewed artifact is missing or unreadable inside the deliverable directory.',
            }
          }
          const checked = checkVerdictText(
            current,
            sha256Normalized,
            expectedArtifactSha === undefined ? undefined : { artifactSha256: expectedArtifactSha },
          )
          const artifactFields = {
            ...(checked.actualArtifact !== undefined && checked.actualArtifact !== null
              ? { actualArtifact: checked.actualArtifact }
              : {}),
            ...(checked.expectedArtifact === undefined ? {} : { expectedArtifact: checked.expectedArtifact }),
          }
          if (checked.ok) {
            return {
              ok: true,
              ...(checked.actual === null ? {} : { actual: checked.actual }),
              expected: checked.expected,
              ...artifactFields,
              note: checked.actualArtifact !== undefined && checked.actualArtifact !== null
                ? `ok body-sha256=${String(checked.actual)} artifact-sha256=${checked.actualArtifact}`
                : `ok body-sha256=${String(checked.actual)}`,
            }
          }
          const bodyFailed = checked.actual !== checked.expected
          return {
            ok: false,
            errorCode: bodyFailed ? 'HASH_MISMATCH' as const : 'ARTIFACT_MISMATCH' as const,
            ...(checked.actual === null ? {} : { actual: checked.actual }),
            expected: checked.expected,
            ...artifactFields,
            note: bodyFailed
              ? text(
                `不一致 actual=${String(checked.actual)} expected=${checked.expected}`,
                `mismatch actual=${String(checked.actual)} expected=${checked.expected}`,
              )
              : text(
                `被评产物哈希不一致 actual=${String(checked.actualArtifact)} expected=${String(checked.expectedArtifact)}`,
                `artifact mismatch actual=${String(checked.actualArtifact)} expected=${String(checked.expectedArtifact)}`,
              ),
          }
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error)
          const isVerdictShape = /quality-loop header|body-sha256/iu.test(msg)
          return {
            ok: false,
            errorCode: isVerdictShape ? 'INVALID_VERDICT' as const : 'INTERNAL_ERROR' as const,
            note: redactHostPaths(msg),
          }
        }
      }
      return Promise.resolve(run())
    },
  })

  registerLocalizedRegistration(ctx, () => ctx.tools.register(definition()), options.language)
}
