---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-813：四个高管 preset（`vp-sales`/`coo`/`cfo`/`cmo`）遗漏 `agentPreset: worker`，子工继承全权高管面

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审，0 blocker）
>
> **留痕**：Note [2026-12-20-preset-worker-isolation-and-gate-blindspots.md](../../../notes/implemented/bug-fix/2026-12-20-preset-worker-isolation-and-gate-blindspots.md)

## 症状
`vp-sales`、`cmo`、`coo`、`cfo` 四个高管 preset 的 `tool-subagent` 行未配置 `agentPreset: worker`。这四位高管调用 `subagent(...)` 派“执行子工”时，子会话会完整继承父高管 preset（而非受限 `worker`），于是：
1. `composedPresetOf(childCtx)` 仍为高管角色，`isSupportPreset` 为 `false`，`tool-diet`（`SUPPORT_DENY`）与 `team-seat-guard` 均不触发；
2. 子工直接继承公司手册与 `request_signoff`、`cultivation_propose`、`present`、`team_task_*`（共享 CEO 任务板）、`schedule_create`、`ask_user_question`、`subagent`/`subagent_fork` 以及 `vp-sales`/`cmo` 的 `browser-use`。

## 运行面
`preset` + `host`（`presets/{vp-sales,cmo,coo,cfo}/agent.cordis.yml`、`vendor/dsh` `tool-subagent` 继承逻辑、`tool-diet.ts` 与 `team-seat-guard.ts`）。

## 复现
静态核对（源码实证，未在本轮起真会话复跑）：
```sh
rg -n -A 6 "id: tool-subagent" packages/company-pack/presets/{vp-eng,vp-sales,cmo,coo,cfo}/agent.cordis.yml
```
对照可见 `vp-eng` 配置了 `agentPreset: worker`，而 `vp-sales:181-187`、`cmo:181-187`、`coo:158-164`、`cfo:158-164` 均缺省 `agentPreset`。

## 根因与证据
- `packages/company-pack/presets/vp-sales/agent.cordis.yml:181-187`、`cmo/agent.cordis.yml:181-187`、`coo/agent.cordis.yml:158-164`、`cfo/agent.cordis.yml:158-164`：`tool-subagent` 行缺少 `agentPreset: worker`。
- `vendor/dsh/packages/subagent/tool-subagent/src/preset-selection.ts:65-67`：`agentPreset` 未配置时返回 `undefined`，spawn 继承父会话 preset。
- `packages/company-pack/src/host/delegation/tool-diet.ts:76-85` 与 `team-seat-guard.ts:28-30`：仅对 `isSupportPreset(preset)` 生效，继承高管 preset 的子工全部漏拦。
- `tools/lib/company/delegation-model.ts:227-230` 将 4 位叶高管硬编码为 `workerProfile: null, targetWorkerProfile: 'worker'`（“待铺开”），`tests/presets/delegation-composition.spec.ts:88` 照抄断言导致未暴露风险。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#10`（preset 组合）与 `#13`（角色委派最小权限边界）。
- 同类排查：同时检查 `ceo` 与 `vp-eng` 的全部 `tool-subagent` 实例及 `tests/presets/delegation-composition.spec.ts` 期望表，防止把“待铺开”长期留作漏洞白名单。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：按 preset 变更流程（含 `preset-change-definition` 要求）将 `vp-sales`/`cmo`/`coo`/`cfo` 的 `tool-subagent` 显式补上 `agentPreset: worker`，同步更新 `delegation-model.ts` 与 `delegation-composition.spec.ts` 断言并实跑 `preset.entry.ts`；若业务确有“同角色子分身”需求则应显式拆分工具与守卫，不默认放开全权。不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（4/6 高管的子工绕过 `SUPPORT_DENY` 与 `team-seat-guard` 获全权高管面）。

## 已修判定
- `vp-sales`/`cmo`/`coo`/`cfo` 调用 `subagent` 派出的子会话均为 `worker` preset（或经批准的显式受限方案），触发 `SUPPORT_DENY` 与 `team-seat-guard`；
- `delegation-composition.spec.ts`、`tests/presets` 与真挂载 `checks/lanes/preset.entry.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/presets/vp-sales/agent.cordis.yml`
- 改动面：`packages/company-pack/presets/cmo/agent.cordis.yml`
- 改动面：`packages/company-pack/presets/coo/agent.cordis.yml`
- 改动面：`packages/company-pack/presets/cfo/agent.cordis.yml`
- 改动面：`tools/lib/company/delegation-model.ts`
- 红：修复前 vp-sales/cmo/coo/cfo 的通用 tool-subagent 遗漏 agentPreset: worker，子工继承全权高管面（对应 `pnpm test tests/presets/delegation-composition.spec.ts tests/presets/delegation-model.spec.ts` 失败）。
- 绿：修复后 4 个叶高管 preset 与 delegation-model 统一钉 worker 并经真挂载验证后通过（同一 `pnpm test tests/presets/delegation-composition.spec.ts tests/presets/delegation-model.spec.ts` 通过）。
- 提交：commit 967ded4083b4e0c50d925b839183fcd22846402d
