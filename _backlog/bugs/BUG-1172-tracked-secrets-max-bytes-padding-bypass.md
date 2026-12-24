---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1172：`tracked-secrets` / `tracked-token` 的 `MAX_BYTES = 2MB` 静默跳过 → 把文件填充到 2MB 即可绕过密钥扫描

> 严重级别：P1（安全门可绕过）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`collectWorktreeTextCandidates` 对 `stat.size > maxBytes` 的文件 `skipped++` 后 `continue`，内容从不读；ok 文案只「披露」跳过数，不 fail-closed。实测：2.4MB 文件内含一条 `DSH_HUB_TOKEN_CEO` 硬编码凭据赋值（32 位十六进制值） → `OK tracked-secrets ×0（…跳过 1 个二进制/超大/夹具件）`；同一份密钥放在小文件里立刻 `FAIL tracked-secrets: 1 件 working-tree 文本含硬编码凭据赋值`。当前仓内没有 >2MB 的 tracked 文件，所以是潜在洞，但绕过手法只需一次 padding。

## 运行面
checks/gates（tracked-secrets / tracked-portability）＋ checks/gates/lib（worktree-files）

## 复现
```sh
node --import tsx/esm -e "
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const mk = (label, body) => { const r = mkdtempSync(join(tmpdir(), 'r8-' + label + '-')); writeFileSync(join(r, label + '.ts'), body, 'utf8'); const g = (...a) => execFileSync('git', a, { cwd: r, encoding: 'utf8' }); g('init','-q'); g('add','-A'); g('-c','user.email=p@l','-c','user.name=p','commit','-qm',label); return r }
const payloadLine = 'const DSH_HUB_TOKEN_CEO=' + "'" + '01234567' + '89abcdef' + '01234567' + '89abcdef' + "'\n"
const { run } = await import('./checks/gates/tracked-secrets.ts')
for (const [label, root] of [['big', mk('big', payloadLine + 'x'.repeat(2.4 * 1024 * 1024))], ['small', mk('small', payloadLine)]]) {
  const out = []
  run({ root, ok: (m) => out.push('OK ' + String(m).slice(0, 60)), fail: (n, d) => out.push('FAIL ' + n + ': ' + String(d).slice(0, 60)), warn: () => {} })
  console.log(label.padEnd(6), out.join(' | '))
}"
# 实测输出：
# big    OK tracked-secrets ×0（…跳过 1 个二进制/超大/夹具件） | OK tracked-token ×0（…）
# small  FAIL tracked-secrets: 1 件 working-tree 文本含硬编码凭据赋值（值不打印）：small.ts:1 key=DSH_HUB_TOKEN_CEO len | OK tracked-token ×1（…）
```

## 根因与证据
`checks/gates/tracked-secrets.ts:14`（`const MAX_BYTES = 2 * 1024 * 1024`）、`:27`、`:45-46`（ok 文案只披露跳过数）；`checks/gates/lib/worktree-files.ts` 的 `collectWorktreeTextCandidates`：`if (!stat.isFile() || stat.size > options.maxBytes) { skipped++; continue }`；`checks/gates/tracked-portability.ts` 第 19、74 行 同一常量同一跳过。

## 失败类与同类排查
超限即盲 / 安全门可绕过（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1173（`snapshots/` 整树豁免）。同类排查：其它按尺寸或前缀跳过扫描的判据（`checks/gates/tracked-portability.ts`、`checks/lib/ci-security-gates` 的扫描面）。

## 修复方案与范围
超限文件改为「需人工确认的缺口」：要么分块扫描，要么 fail-closed 要求显式登记（`--allow-oversize <path>`）；跳过数 > 0 时至少 WARN 并在 CI 阻断。

## 已修判定
把含硬编码凭据的文件填充到 >2MB 后，`tracked-secrets` 仍然 FAIL（或该文件被显式登记）。
