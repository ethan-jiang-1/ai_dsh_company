---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-699：公司会话开在公司盘外（home/仓库/任意项目）时，`compliance-guards` 找不到 `org.md` 就回退默认 5 位直属高管，编制空缺守卫整体失效

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

公司 CEO 会话的 cwd 在公司盘外（例如仓库根或任意普通项目）时，`cfo`/`coo`/`vp_eng` 等具名委托工具**全部放行**，即使公司盘的 `.dsh-company/kb/org.md` 明确写着 `- CFO: vacant`。守卫把“找不到 org.md”当成“未初始化 → 默认 5 席”，而会话在盘外时永远找不到公司盘的 org.md。

## 运行面

host/delegation（`packages/company-pack/src/host/delegation/compliance-guards.ts` 的 `parseOrgRosterDirectReports` 与 `evaluateCompanyComplianceGuard`）+ 会话 cwd。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/roster-outside-failopen.ts
```

关键输出：

```text
company root                   => Out-of-roster delegation blocked: ... (rostered direct reports: cmo)
unrelated project              => ALLOW
repo inside company (subdir)   => Out-of-roster delegation blocked: ... (rostered direct reports: cmo)
```

## 根因与证据

1. `compliance-guards.ts` 的 `orgRoot = headerOrgRoot ?? fallbackRoot`，两者都由 `session.header.cwd`（或 live cwd）派生；盘外 cwd 下找不到 `.dsh-company/kb/org.md`。
2. `parseOrgRosterDirectReports(undefined)` 在文件缺失时返回 `DEFAULT_DIRECT_REPORTS`（5 席）；`evaluate...` 据此放行全部具名工具。BUG-675 的“单人 CEO 空集”只覆盖“非空 org.md 0 席”，不覆盖“盘外会话找不到 org.md”。
3. 守卫没有 boot 公司盘作为最终回退；`api-session/added` 只打 warning，未阻止盘外 company 会话。

## 失败类与同类排查

- **失败类**：#13 产品 Agent 行为决策/合规守卫 fail-open；#6 会话工作区锚点。
- **同类排查**：BUG-694（fs 围栏同锚点）、BUG-685（命令/启动策略同锚点）、`parseOrgRosterDirectReports` 的括号/词表/节上下文缺口（BUG-681）。

## 修复方案与范围

- **改动面**：`compliance-guards.ts`：`orgRoot` 在会话无公司根时回退到 boot 公司盘根；若 boot 也无 org.md，则对具名工具 fail-closed（或按“未初始化”给可操作拒绝），不再默认 5 席。
- **不改面**：真实公司盘根/已初始化次盘的现有编制读取；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 确定性合规守卫旁路。

## 已修判定

- 公司盘外 cwd 的 CEO 会话调用 `cfo` 等具名工具时，按 boot 公司盘 org.md 的编制拒绝/放行；盘外不再默认全席；公司盘内行为不变。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：恢复「找不到 org.md 默认五席」或去掉 boot 回退 → 盘外 cfo 放行断言红 → `pnpm test tests/host/delegation/compliance-guards.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/delegation/compliance-guards.spec.ts` 全绿
- 提交：commit 2d8660cb
