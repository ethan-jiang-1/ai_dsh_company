---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-700：CEO 的真实通用委托工具是 `subagent_research`（不是 `subagent`），冒名守卫只认字面 `subagent`/`subagent_fork`；CEO 由此可拉起名为 `cfo`/`vp-sales` 的通用子代理（真 SubagentRuntime 实测）

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

公司角色规则（BUG-674）声称禁止公司职能名冒名；但 CEO preset 的通用委托行 `toolName: subagent_research`（`ceo/agent.cordis.yml`）完全不被守卫识别：

- `ceo -> subagent_research(name: "cfo")` **执行成功**（`started subagent cfo`），而同一角色 `subagent(name:"cfo")` 被拒；
- 5 个具名委托工具（`vp_eng`/`vp_cmo`/`vp_sales`/`coo`/`cfo`）的 `name` 参数也从不检查（守卫只把 `exec.name` 当角色工具）；
- `chief-financial-officer` 等 label 同样可执行（上游 name 校验不拦）。

## 运行面

host/delegation（`compliance-guards.ts`）+ `presets/ceo/agent.cordis.yml` 的 `subagent_research`/具名行 + 真 `@deepseek-ai/dsh-tool-subagent`。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/guard-hunt/hunt-a2-real-spawn.ts
pnpm exec tsx runtime/tmp/e2e-2026-12-14/guard-hunt/hunt-a-identity.ts
```

关键输出：

```text
[control] subagent(name=cfo)            => BLOCKED
[finding] subagent_research(name=cfo)   => EXECUTED: started subagent cfo
[finding] subagent_research(vp-sales)   => EXECUTED: started subagent vp-sales
[finding] subagent_research(chief-financial-officer) => EXECUTED: started subagent chief-financial-officer
```

## 根因与证据

1. `compliance-guards.ts:452` 的冒名分支条件为 `exec.name === 'subagent' || exec.name === 'subagent_fork'`；CEO 行实际用 `subagent_research`。
2. 具名工具分支只查 `CEO_NAMED_VP_TOOLS[exec.name]`（org 编制），不看同 schema 的 `name` 参数；`extractSpawnName` 仅在冒名分支使用。
3. BUG-674 修复只扩了 `effectiveRole` 集合，未扩“哪些工具是通用子代理通道”。

## 失败类与同类排查

- **失败类**：#13 合规守卫只按字面工具名覆盖；#10 组合行改名后守卫失明。
- **同类排查**：`tool-diet.ts` 的 deny 名单同样按字面工具名；`delegation.md` 契约应写“所有通用/具名 spawn 工具”。`subagent_research` 与 `subagent_fork` 的 schema 同源。

## 修复方案与范围

- **改动面**：`compliance-guards.ts`：按“该工具是 spawn 通道”识别（配置/工具 schema/工具名集合），覆盖 `subagent_research` 与全部具名行；对具名行的 `name` 参数也做冒名检查；保留 vp-eng 自指例外。
- **不改面**：合法的 `pricing-analyst`/`backend-worker` 等工作名；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 确定性合规守卫在 CEO 生产面 100% 失效。

## 已修判定

- `subagent_research` 与 5 个具名工具在 `name` 指向其他公司职能时被确定性拒绝；合法工作名仍放行；vp-eng 自指分叉保持。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：把 subagent_research 从通道集合删掉/去掉具名 name 检查 → 冒名断言红 → `pnpm test tests/host/delegation/compliance-guards.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/delegation/compliance-guards.spec.ts` 全绿
- 提交：commit 48eed69e
