// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：pnpm verify（每次）；新增/修改源码、脚本、文档、日志或夹具后。
// 为什么：合并硬编码凭据赋值与 URL token 扫描（同域 working-tree 密钥防泄露），分别保有独立豁免前缀。
// 负例留证 2026-10-25：`notes/zz-secret-test.md` 写 `const TOKEN = '<value>'` + `git add` → `FAIL tracked-secrets`；删除 → 绿。
// 负例留证 2026-12-09（A3）：根目录写含 `?token=<≥20 字符>` URL 的未提交文件 → `FAIL tracked-token`；删除 → 绿。
// 负例留证 2026-12-20（BUG-816）：`notes/zz-bug816-probe.env` 写无引号 `DSH_HUB_TOKEN_CEO=<hex>` 与非 `content/` PEM 头 →
//   `FAIL tracked-secrets: 2 件 ...`；删除 → 绿。
import { readFileSync } from 'node:fs'
import { findSecretAssignments } from '../lib/tracked-secrets.ts'
import { findTokenUrls } from '../lib/tracked-token.ts'
import { collectWorktreeTextCandidates, type GateContext } from './lib/worktree-files.ts'

const MAX_BYTES = 2 * 1024 * 1024
const SECRETS_SKIP_PREFIXES = ['vendor/', 'checks/lib/ci-security-gates/fixtures/', 'checks/lib/ci-security-gates/evidence/']
const TOKEN_SKIP_PREFIXES = ['vendor/']

function runSecretAssignments({ root, ok, fail }: GateContext): void {
  const candidates = collectWorktreeTextCandidates(root, { maxBytes: MAX_BYTES, skipPrefixes: SECRETS_SKIP_PREFIXES })
  if (!candidates.ok) {
    fail('tracked-secrets', `git ls-files 失败，无法判定 working-tree：${candidates.error}`)
    return
  }

  const hits: string[] = []
  let scanned = 0
  let skipped = candidates.skipped
  for (const { rel, abs } of candidates.files) {
    const buffer = readFileSync(abs)
    let text: string
    if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
      text = buffer.subarray(2).toString('utf16le')
    } else if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
      const swapped = Buffer.from(buffer.subarray(2))
      swapped.swap16()
      text = swapped.toString('utf16le')
    } else if (buffer.includes(0)) { skipped++; continue } else {
      text = buffer.toString('utf8')
    }
    scanned++
    for (const hit of findSecretAssignments(text)) {
      hits.push(`${rel}:${String(hit.line)} key=${hit.key} len=${String(hit.valueLength)}`)
    }
  }

  if (hits.length === 0) {
    ok(`tracked-secrets ×${String(scanned)}（working-tree tracked + untracked 非 ignored，零硬编码凭据赋值；跳过 ${String(skipped)} 个二进制/超大/夹具件）`)
    return
  }
  fail(
    'tracked-secrets',
    `${String(hits.length)} 件 working-tree 文本含硬编码凭据赋值（值不打印）：${hits.slice(0, 10).join('；')}`
      + (hits.length > 10 ? '；…' : ''),
  )
}

function runTokenUrls({ root, ok, fail }: GateContext): void {
  const candidates = collectWorktreeTextCandidates(root, { maxBytes: MAX_BYTES, skipPrefixes: TOKEN_SKIP_PREFIXES })
  if (!candidates.ok) {
    fail('tracked-token', `git ls-files 失败，无法判定 working-tree：${candidates.error}`)
    return
  }

  const hits: string[] = []
  let scanned = 0
  for (const { rel, abs } of candidates.files) {
    let text: string
    try { text = readFileSync(abs, 'utf8') } catch { continue }
    scanned++
    const rows = findTokenUrls(text)
    if (rows.length > 0) {
      const detail = rows.map(row => `line ${String(row.line)} tokenLen=${String(row.tokenLength)}`).join(', ')
      hits.push(`${rel}（${detail}）`)
    }
  }

  if (hits.length > 0) {
    const suffix = hits.length > 5 ? `；共 ${String(hits.length)} 件` : ''
    fail('tracked-token', `working-tree 文件含 token URL（值不打印）：${hits.slice(0, 5).join('；')}${suffix}`)
  } else {
    ok(`tracked-token ×${String(scanned)}（working-tree tracked + untracked 非 ignored，零 token URL；跳过 ${String(candidates.skipped)} 个 >2MB 或非普通文件）`)
  }
}

export function run(ctx: GateContext): void {
  runSecretAssignments(ctx)
  runTokenUrls(ctx)
}
