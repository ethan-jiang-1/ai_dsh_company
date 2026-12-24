/**
 * 回放契约数据内容封印（BUG-1137；纯 node:fs/node:crypto，零子进程，可在 pre-push verify 与 keyless 测试中共用）。
 *
 * 为什么：replay lane 与 sidecar 不在 pre-push 跑，而门禁只看元数据与手册注入面——篡改
 * `tool-schemas.expected.json` 或 `session.v*.jsonl` 的模型回复正文在 pre-push 一度零信号。
 * 本封印把每个场景的 `replay/` 与 `workspace.expected/` 文件 SHA-256 钉进 tracked `snapshots/replay/seal.json`，
 * 由 `replay-scene-liveness`（verify → pre-push 必跑）双向核对：缺清单、空清单、增删文件或内容哈希变化一律 FAIL。
 * 有意重录回放夹具时，在确认回放判据无误后运行 `buildReplaySeal` 更新 `seal.json`（随同 diff 独立审查）。
 */
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const REPLAY_SEAL_REL = 'snapshots/replay/seal.json'

export interface ReplaySeal {
  readonly version: 1
  readonly files: Readonly<Record<string, string>>
}

function sha256File(abs: string): string {
  return createHash('sha256').update(readFileSync(abs)).digest('hex')
}

function collectFilesUnder(absDir: string, prefix: string, out: string[]): void {
  if (!existsSync(absDir)) return
  for (const entry of readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = join(absDir, entry.name)
    if (entry.isDirectory()) {
      collectFilesUnder(abs, `${prefix}${entry.name}/`, out)
    } else if (entry.isFile() && !entry.isSymbolicLink()) {
      out.push(`${prefix}${entry.name}`)
    } else {
      lstatSync(abs) // surface errors on dangling entries deterministically
    }
  }
}

function listSealedRelPaths(root: string): string[] {
  const replayRoot = join(root, 'snapshots/replay')
  const out: string[] = []
  if (!existsSync(replayRoot)) return out
  for (const entry of readdirSync(replayRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('.')) continue
    for (const sub of ['replay', 'workspace.expected']) {
      collectFilesUnder(join(replayRoot, entry.name, sub), `${entry.name}/${sub}/`, out)
    }
  }
  return out.sort()
}

/** 计算当前盘上回放契约数据的完整封印（键升序稳定）。 */
export function buildReplaySeal(root: string): ReplaySeal {
  const files: Record<string, string> = {}
  for (const rel of listSealedRelPaths(root)) {
    files[rel] = sha256File(join(root, 'snapshots/replay', rel))
  }
  return { version: 1, files }
}

/** 比对盘上封印清单与当前文件哈希；缺失/空清单/增删/内容改动均返回非空问题数组（fail-closed）。 */
export function replaySealProblems(root: string): string[] {
  const sealPath = join(root, REPLAY_SEAL_REL)
  if (!existsSync(sealPath)) {
    return [`缺少 ${REPLAY_SEAL_REL}（回放契约数据封印不在盘上）`]
  }
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(sealPath, 'utf8'))
  } catch {
    return [`${REPLAY_SEAL_REL} JSON 不可解析`]
  }
  if (raw === null || typeof raw !== 'object' || (raw as { version?: unknown }).version !== 1) {
    return [`${REPLAY_SEAL_REL} version 必须为 1`]
  }
  const sealed = (raw as { files?: unknown }).files
  if (sealed === null || typeof sealed !== 'object' || Array.isArray(sealed)) {
    return [`${REPLAY_SEAL_REL} 缺 files 映射`]
  }
  const sealedMap = sealed as Record<string, unknown>
  const sealedKeys = Object.keys(sealedMap)
  if (sealedKeys.length === 0) {
    return [`${REPLAY_SEAL_REL} files 为空（0 封印条目不得假绿）`]
  }
  const actual = buildReplaySeal(root).files
  const problems: string[] = []
  for (const rel of sealedKeys.sort()) {
    if (typeof sealedMap[rel] !== 'string') problems.push(`${rel} 封印哈希不是字符串`)
    else if (!Object.hasOwn(actual, rel)) problems.push(`${rel} 在盘上的封印文件缺失`)
    else if (sealedMap[rel] !== actual[rel]) {
      problems.push(`${rel} 内容哈希与封印不符（回放夹具/sidecar 被改动；若属有意重录请先核判据再更新 ${REPLAY_SEAL_REL}）`)
    }
  }
  for (const rel of Object.keys(actual)) {
    if (!Object.hasOwn(sealedMap, rel)) problems.push(`${rel} 是未登记进封印的新回放/金样文件`)
  }
  return problems
}
