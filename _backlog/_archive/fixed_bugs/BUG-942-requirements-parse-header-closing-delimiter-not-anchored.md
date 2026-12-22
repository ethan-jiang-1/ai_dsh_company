---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-942：`parseHeader` 的闭合 `---` 不锚行尾：`---junk` 被 `/req check` 当合法头，`/prd check` 判缺头

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 7a2dd0cf2b3c5a16d7eeacb4ec0d2018d94b6a99

## 症状
把 PRD 的 frontmatter 闭合行从 `---` 改成 `---junk`：`/req check` 的 `parseHeader` 仍读出 `layer: PRD, definition: headings` → `checkRequirements ok=true`；`/prd check` 的 `parsePrdHeader`（要求 `\n|$`）判 null →「缺 definition 头或非法」。同一文档两个命令结论相反。

## 运行面
`lib`（`packages/company-pack/src/lib/docs/requirements-check.ts:158` 的正则；对照 `packages/company-pack/src/lib/docs/prd-check.ts:99`）。

## 复现
```sh
node --import tsx/esm runtime/tmp/round4/w7-probe4.mjs
```
实跑输出：
```text
has junk delimiter: true
req check ok= true []
prd check ok= false [
  'PRD：缺 definition 头或非法（新 PRD 应为 headings；旧动议可保持 json-ledger；实际 （缺失））'
]
```

## 根因与证据
- `requirements-check.ts:158`：`const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(normalized)` —— 闭合 `---` 后无锚（可紧跟任意字符）。
- 对照 `prd-check.ts:99` 的 `/^---\n([\s\S]*?)\n---(?:\n|$)/` 有行尾锚。
- requirements-check 只从 parseHeader 读 layer/definition（meta frontmatter 的 `frontmatterEndOffset` 处理严格要求整行 `---`，不受此洞影响）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约）与 `#1`（纯逻辑）。
- 同类排查：round3 候选 4（未构造实际误判），本轮用整篇模板 PRD 实跑确认；不是 BUG-901（source 引号）。

## 修复方案与范围
- 根因方向（未修）：给 requirements-check 的闭合 `---` 加行尾锚（与 prd-check 同判据，最好共用）。补 `---junk` 负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- `---junk` 分隔时 `/req check` 也判缺头（与 `/prd check` 同），不再假绿。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts`、`tests/lib/docs/requirements-check.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/lib/docs/requirements-check.spec.ts tests/host/commands/delivery-command.spec.ts tests/host/commands/req-command.spec.ts tests/host/ledger/catalog.spec.ts` → 6 failed / 173 passed（BUG-942 的断言红）
- 绿：接回后 `pnpm exec vitest run tests/lib/docs/requirements-check.spec.ts tests/host/commands/delivery-command.spec.ts tests/host/commands/req-command.spec.ts tests/host/ledger/catalog.spec.ts` → 179 passed
- 提交：commit 7a2dd0cf2b3c5a16d7eeacb4ec0d2018d94b6a99
