---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-682：`quality_loop_verdict_hash`（`action="fix"`）遇到无尾随空格的合规头注释 `body-sha256=...-->` 时吞掉 `-->` 并破坏判决文件

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：commit f39ecdfd

## 症状

当质量环判决文件 `.dsh-company/deliverables/<slug>/quality-loop/verdict-r<N>.md` 的首行注释符合 `HEADER_RE`（`<!-- quality-loop: round=1 verdict=PASS body-sha256=to-fill-->`，即 `-->` 前未留空格，或使用 `-->` 紧贴占位符，或空白占位符 `body-sha256= -->`）时：

1. 对前者（`body-sha256=to-fill-->`），调用工具 `quality_loop_verdict_hash`（`action: "fix"`）返回 `{ ok: true }`，但将关闭注释符 `-->` 一起替换掉，把未闭合的 HTML 注释写入磁盘；紧接着再调 `action: "check"` 立即失败报错 `Missing quality-loop header comment line`。
2. 对后者（`body-sha256= -->`），`check` 能识别该行并返回 `actual: null`，但 `fix` 抛出/失败 `Missing body-sha256= field in quality-loop header line.`。

## 运行面

host / lib（`packages/company-pack/src/lib/docs/verdict-hash.ts` 与 `packages/company-pack/src/host/commands/verdict-hash-tool.ts`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { fixVerdictText, checkVerdictText } from './packages/company-pack/src/lib/docs/verdict-hash.ts'
import { createHash } from 'node:crypto'
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const raw = '<!-- quality-loop: round=1 verdict=PASS body-sha256=to-fill-->\n# Verdict\n\nLooks good.\n'
const fixed = fixVerdictText(raw, sha)
console.log('after fix:', JSON.stringify(fixed.text))
console.log('check throws:', (() => { try { return checkVerdictText(fixed.text, sha) } catch (e) { return (e as Error).message } })())
"
```

实测真实工具 `quality_loop_verdict_hash` 输出：

```text
1D fix result: {
  ok: true,
  hash: 'ff40c00c3f8c1a793f34c840c5d79d355c04ca113a398215ee585265a829b560',
  note: 'body-sha256=ff40c00c3f8c1a793f34c840c5d79d355c04ca113a398215ee585265a829b560'
}
1D file after fix: "<!-- quality-loop: round=1 verdict=PASS body-sha256=ff40c00c3f8c1a793f34c840c5d79d355c04ca113a398215ee585265a829b560\n# Verdict\n\nLooks good.\n"
1D check after fix: {
  ok: false,
  note: 'Missing quality-loop header comment line (`<!-- quality-loop: ... body-sha256=... -->`).'
}
```

## 根因与证据

1. `packages/company-pack/src/lib/docs/verdict-hash.ts:6` 的 `HEADER_RE` 使用 `/^<!--\s*quality-loop:\s*(.+?)\s*-->\s*$/u`，`body-sha256=to-fill-->` 是受该正则与 `checkVerdictText` 明确接受的合法头注释；
2. 但 `packages/company-pack/src/lib/docs/verdict-hash.ts:8` 的 `HASH_TOKEN_RE = /body-sha256=\S+/u` 仅按非空白分隔匹配，在 `fixVerdictText`（`:52`）执行 `header.replace(HASH_TOKEN_RE, ...)` 时把紧贴在占位值后的 `-->` 一并匹配吞掉；
3. 此外 `HASH_TOKEN_RE` 要求至少一个非空白字符，与 `checkVerdictText` 对 `body-sha256= -->` 解析为 `actual: null` 的行为不一致。

## 失败类与同类排查

- **失败类**：#1 工具契约失配与破坏性落盘写入。
- **同类排查**：检视 `packages/company-pack/src/lib/docs/verdict-hash.ts`（`checkVerdictText` 与 `fixVerdictText`）及 `packages/company-pack/src/host/commands/verdict-hash-tool.ts`，正则吞尾仅此一处；`verdict-hash-tool.ts` 无其他写入分支。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/lib/docs/verdict-hash.ts`（及对应单测 `tests/host/` 或 `tests/lib/` 现有测试文件，按仓库既有布局补充用例）。
  - 在注释闭合符 `-->` 内部解析并重构 `body-sha256=<hash>` 字段（绝不跨过 `-->` 匹配 `\S+`），并允许更新空值占位符 `body-sha256=`，同时保证 `fixVerdictText` 输出仍通过 `checkVerdictText`。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：属于修复工具自相矛盾导致的产物损坏，直接修正解析边界即可。

## 已修判定

- 对 `<!-- quality-loop: round=1 verdict=PASS body-sha256=to-fill-->`、`<!-- quality-loop: round=1 verdict=PASS body-sha256= -->` 等边界头行调用 `quality_loop_verdict_hash`（`action: "fix"`）后，保留合法闭合 `-->` 且紧接 `action: "check"` 返回 `{ ok: true }`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/verdict-hash.ts`、`packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs`
- 红：把头行替换退回整行 `body-sha256=\S+` → 闭合符被吞/空占位被拒断言红 → `pnpm test tests/tools/quality-loop.spec.ts`
- 绿：接回修复 → `pnpm test tests/tools/quality-loop.spec.ts` 全绿
- 提交：commit f39ecdfd
