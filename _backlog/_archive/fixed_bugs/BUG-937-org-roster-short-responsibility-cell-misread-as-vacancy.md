---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-937：org.md 无 Status 列时，≤24 字的短职责格被当状态格——`Hiring and finance` 让在编 CFO 判空缺、具名委派被误拒

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit dd87503fc87f9b00a6a0f57581591757165221a8

## 症状
`parseOrgRosterDirectReports` 在没有 `Status` 表头时，会把所有 ≤24 字符的非身份/非计数格当「状态格」并对它跑 `ORG_VACANCY_RE`（含 `hiring` / `open` / `tbd` / `none` / `unavailable`...）。默认 org.md 模板的第三列是 “One-line responsibility”，长职责句正常（被 `isShortStatusCell` 的 24 字截掉），但短句如 `Hiring and finance` 会落进状态格 → `count=1` 的在编 CFO 被判 inactive。端到端：CEO 的 `cfo` 具名委派被 guard 拒成 “Out-of-roster delegation blocked ... rostered direct reports: none”。`- CFO: owns hiring` 同样中招。

## 运行面
`host`（`packages/company-pack/src/host/delegation/compliance-guards.ts:517-527`、`:380-382` `isShortStatusCell`、`:295-303` `ORG_VACANCY_RE`、`:402-424` list 项分支）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w5-org-probe.ts && pnpm exec tsx runtime/tmp/round4/w5-org-guard-e2e.ts
```
实跑输出：
```text
count=1 responsibility cell "Hiring and finance" => []
count=1 responsibility cell "Cash, cost and compliance" => ["cfo"]
bullet "CFO: owns hiring" => []
---
DENY?  Out-of-roster delegation blocked: "cfo" ("cfo") is not on .dsh-company/kb/org.md (rostered direct reports: none). …
CONTROL undefined
```

## 根因与证据
- `compliance-guards.ts:517-527`：
  ```ts
  const statusCells = cells.filter((cell, index) => {
    if (index < identityCols || index === countIdx) return false
    if (statusIdxs.length > 0 && !statusIdxs.includes(index)) return false
    return statusIdxs.length > 0 || isShortStatusCell(cell)
  })
  const rowDetails = statusCells.join(' ')
  const rowInactive = count === 0 || ... || ORG_VACANCY_RE.test(rowDetails)
  ```
- `isShortStatusCell`（`:380-382`）只按 ≤24 字符 + 无分号，不判「是否像状态」；`ORG_VACANCY_RE`（`:295-303`）含 `\bopen\b`/`\bhiring\b`/`\bnone\b`/`\btbd\b` 等普通英文词。
- list 项分支（`:402-424`）同样对整段 `statusText` 跑 VACANCY 正则。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#13`（Agent 行为决策）与 `#1`（纯逻辑）。
- 同类排查：`parseOrgRosterDirectReports` 还被 roster 相关消费面复用；方向与旧卡（误激活空缺席位）相反，非重复。

## 修复方案与范围
- 根因方向（未修）：只在真有 Status 列时把该列当状态；无 Status 列时 `rowInactive` 只看 count（或必须整格等于封闭状态词才判空缺）。补短职责格「Hiring and finance」与 `CFO: owns hiring` 负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- `| CFO | 1 | Hiring and finance |` 与 `- CFO: owns hiring` 的 CFO 仍为在编 —— CEO 的 `cfo` 具名委派放行（与 control 同）。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`、`tests/host/delegation/compliance-guards.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts tests/host/delegation/company-session-pulse.spec.ts` → 3 failed / 53 passed（BUG-937 两条断言红）
- 绿：接回后 `pnpm exec vitest run tests/host/delegation/compliance-guards.spec.ts tests/host/delegation/company-session-pulse.spec.ts` → 56 passed
- 提交：commit dd87503fc87f9b00a6a0f57581591757165221a8
