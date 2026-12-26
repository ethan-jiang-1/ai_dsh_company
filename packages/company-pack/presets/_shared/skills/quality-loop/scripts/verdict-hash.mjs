#!/usr/bin/env node
// 状态：常驻（随 pack 分发，质量环 skill 的资源）
// 何时跑：写 / 修 `quality-loop/verdict-r<N>.md` 时；或核对头里的 body-sha256。
// 用法（路径相对 pack 的 content 上两级）：
//   node <company-content>/../presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs --fix quality-loop/verdict-r1.md
//   node <company-content>/../presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs --check quality-loop/verdict-r1.md
//   node <company-content>/../presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs --body <正文文件>
// 口径：正文去掉结尾空白（与 `tools/lib/company/quality-loop.ts` 的 normalizeVerdictBody 同义；（仓库内，不随包）
//       parity spec = tests/…/quality-loop.spec.ts（仓库内，不随包））。
// 为什么存在：`tail -n +2 file | shasum` 会把文件尾随换行算进哈希，audit 的归一化口径会判
//       `body-modified`（BUG-056 真实事故）。手算口径不可靠，哈希只走这条命令。
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// 头行字段解析（BUG-682 / BUG-705）：**只解析 `HEADER_RE` 捕获到的字段区**（`<!-- quality-loop: … -->`），
// 字段按空白切成 `k=v`；绝不在整行上跑 `/body-sha256=\S+/`（那会把闭合 `-->` 一起吃掉）。
// `body-sha256` 允许空值（`body-sha256=` / `body-sha256= -->`）；重复 `body-sha256=` 时
// check 取**第一个**，fix 归一为唯一一个（留在第一个位置）。与 `packages/company-pack/src/lib/docs/verdict-hash.ts`
// 同口径，对拍 = `tests/…/quality-loop.spec.ts` 的 parity 用例（仓库内，不随包）。
const HEADER_RE = /^<!--\s*quality-loop:\s*(.+?)\s*-->\s*$/u
const FIELD_SPLIT_RE = /\s+/u
const BODY_SHA256_FIELD = 'body-sha256'
const ARTIFACT_SHA256_FIELD = 'artifact-sha256'

/** 正文口径：去掉结尾空白（文件尾随换行不算改了）。 */
export function normalizeVerdictBody(text) {
  return String(text ?? '').replace(/\s+$/u, '')
}

/** 正文哈希（hex64）；与 audit 的 `verdictBodyHash` 同口径。 */
export function hashBody(text) {
  return createHash('sha256').update(normalizeVerdictBody(text), 'utf8').digest('hex')
}

/** 被评产物原文哈希（raw UTF-8 hex64，供可选 `artifact-sha256` 使用）。 */
export function hashArtifact(text) {
  return createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex')
}

/** 头行的字段区；不是头行 → null。 */
function headerRegion(line) {
  const match = HEADER_RE.exec(String(line).trim())
  const region = match?.[1]
  if (region === undefined || region.includes('-->')) return null
  return region
}

/** 字段区切块：空白分隔，空块丢弃（`body-sha256=` 的空值保留在块里）。 */
function headerChunks(region) {
  return String(region).split(FIELD_SPLIT_RE).filter(chunk => chunk !== '')
}

/** k=v 头字段（重复键取第一个——与 TS lib / 审计同口径）。 */
function fieldsOfRegion(region) {
  const fields = {}
  for (const chunk of headerChunks(region)) {
    const eq = chunk.indexOf('=')
    if (eq <= 0) continue
    const key = chunk.slice(0, eq)
    if (!Object.prototype.hasOwnProperty.call(fields, key)) fields[key] = chunk.slice(eq + 1)
  }
  return fields
}

/** 拆头行：返回头行下标、头字段与正文（正文 = 头行之后的全部内容，保持字节）。 */
function split(text) {
  const source = String(text ?? '')
  const lines = source.split('\n')
  const index = lines.findIndex(line => headerRegion(line) !== null)
  if (index < 0) throw new Error('缺 quality-loop 头行（先写头，再跑 --fix / --check）')
  const header = lines[index]
  const region = headerRegion(header)
  return {
    lines,
    index,
    header,
    region,
    fields: fieldsOfRegion(region),
    preamble: lines.slice(0, index).join('\n'),
    body: lines.slice(index + 1).join('\n'),
  }
}

/**
 * BUG-1163：body-sha256 覆盖域 = preamble + 头行之后正文；index 0（无 preamble）保持旧口径。
 * 有 preamble 时用 [index, preamble, body] 的 JSON 编码把边界绑进哈希（与 lib 同一判据）。
 */
function hashedVerdictText(split) {
  return split.index === 0 ? split.body : JSON.stringify([split.index, split.preamble, split.body])
}

/** 回填头里的 body-sha256（及可选 artifact-sha256）：重建 `<!-- quality-loop: <fields> -->`，重复 token 归一为唯一；正文一个字节不动。 */
export function fixVerdictText(text, options) {
  const splitText = split(text)
  const { lines, index, header, region } = splitText
  const hash = hashBody(hashedVerdictText(splitText))
  const artifactHash = typeof options?.artifactSha256 === 'string' ? options.artifactSha256.trim() : ''
  const next = []
  let filled = false
  let filledArtifact = false
  for (const chunk of headerChunks(region)) {
    const eq = chunk.indexOf('=')
    const key = eq > 0 ? chunk.slice(0, eq) : ''
    if (key === BODY_SHA256_FIELD) {
      if (filled) continue
      next.push(`${BODY_SHA256_FIELD}=${hash}`)
      filled = true
      continue
    }
    if (artifactHash !== '' && key === ARTIFACT_SHA256_FIELD) {
      if (filledArtifact) continue
      next.push(`${ARTIFACT_SHA256_FIELD}=${artifactHash}`)
      filledArtifact = true
      continue
    }
    next.push(chunk)
  }
  if (!filled) throw new Error('头行缺 body-sha256 字段；请按 skill 的头行模板补齐')
  if (artifactHash !== '' && !filledArtifact) next.push(`${ARTIFACT_SHA256_FIELD}=${artifactHash}`)
  const eol = header.endsWith('\r') ? '\r' : ''
  lines[index] = `<!-- quality-loop: ${next.join(' ')} -->${eol}`
  return lines.join('\n')
}

/** 核头里的 hash（第一个 token）与正文（及可选 artifact-sha256）是否一致。 */
export function checkVerdictText(text, options) {
  const splitText = split(text)
  const { fields } = splitText
  const value = fields[BODY_SHA256_FIELD]
  const actual = value === undefined || value === '' ? null : value
  const expected = hashBody(hashedVerdictText(splitText))
  const bodyOk = actual === expected
  const expectedArtifact = typeof options?.artifactSha256 === 'string' ? options.artifactSha256.trim() : ''
  if (expectedArtifact === '') return { ok: bodyOk, actual, expected }
  const rawArtifact = fields[ARTIFACT_SHA256_FIELD]
  const actualArtifact = rawArtifact === undefined || rawArtifact === '' ? null : rawArtifact
  const artifactOk = actualArtifact === null ? true : actualArtifact === expectedArtifact
  return { ok: bodyOk && artifactOk, actual, expected, artifactOk, actualArtifact, expectedArtifact }
}

function main(argv) {
  const valueOf = (name) => {
    const index = argv.indexOf(`--${name}`)
    return index === -1 ? undefined : argv[index + 1]
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('用法：verdict-hash.mjs --fix <verdict-file> [--artifact <file>] | --check <verdict-file> [--artifact <file>] | --body <body-file>')
    return 0
  }
  const artifactFile = valueOf('artifact')
  let artifactOptions
  if (artifactFile !== undefined) {
    if (!existsSync(artifactFile)) throw new Error(`被评产物文件不存在：${resolve(artifactFile)}`)
    artifactOptions = { artifactSha256: hashArtifact(readFileSync(artifactFile, 'utf8')) }
  }
  const fixFile = valueOf('fix')
  if (fixFile !== undefined) {
    if (!existsSync(fixFile)) throw new Error(`文件不存在：${resolve(fixFile)}`)
    const fixed = fixVerdictText(readFileSync(fixFile, 'utf8'), artifactOptions)
    writeFileSync(fixFile, fixed)
    const bodyDigest = hashBody(hashedVerdictText(split(fixed)))
    console.log(artifactOptions === undefined ? `body-sha256=${bodyDigest}` : `body-sha256=${bodyDigest} artifact-sha256=${artifactOptions.artifactSha256}`)
    return 0
  }
  const checkFile = valueOf('check')
  if (checkFile !== undefined) {
    if (!existsSync(checkFile)) throw new Error(`文件不存在：${resolve(checkFile)}`)
    const result = checkVerdictText(readFileSync(checkFile, 'utf8'), artifactOptions)
    if (result.ok) {
      console.log(result.actualArtifact ? `OK body-sha256=${result.actual} artifact-sha256=${result.actualArtifact}` : `OK body-sha256=${result.actual}`)
      return 0
    }
    if (result.actual !== result.expected) {
      console.error(`MISMATCH body-sha256=${String(result.actual)} expected=${result.expected}（用 --fix 回填）`)
    } else {
      console.error(`MISMATCH artifact-sha256=${String(result.actualArtifact)} expected=${String(result.expectedArtifact)}`)
    }
    return 1
  }
  const bodyFile = valueOf('body')
  if (bodyFile !== undefined) {
    if (!existsSync(bodyFile)) throw new Error(`文件不存在：${resolve(bodyFile)}`)
    console.log(hashBody(readFileSync(bodyFile, 'utf8')))
    return 0
  }
  console.error('用法：verdict-hash.mjs --fix <verdict-file> [--artifact <file>] | --check <verdict-file> [--artifact <file>] | --body <body-file>')
  return 2
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    console.error(`verdict-hash: ${error.message}`)
    process.exitCode = 2
  }
}
