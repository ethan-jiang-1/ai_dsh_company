---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-442：除 CEO 外其余 5 位高管 persona 仍强制每场直聊起手读 `CHARTER` + 3 篇日记并收尾写日记

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：Note notes/implemented/bug-fix/2026-12-04-session-event-contract-and-ux-alignment.md

## 症状

提交 `679701f5` 仅给 CEO（`presets/ceo/agent.cordis.yml`）增加了轻重自适应分流，但梦之队总部 HQ 高管墙直接鼓励管理者点名与其余 5 位高管（`cfo` / `coo` / `cmo` / `vp-eng` / `vp-sales`）发起 1 对 1 直聊。当前管理者点名任一高管问一句轻量问题（如咨询报价思路、技术概念或润色文案），高管仍会被 persona 强迫起手先连读 `CHARTER.md` + 最近 3 篇 `journal` 并在收尾往 `.dsh-company/kb/<role>/journal/` 写纪要，体感笨重且污染工作日记。

## 运行面

`preset`（`packages/company-pack/presets/{cfo,cmo,coo,vp-eng,vp-sales}/agent.cordis.yml`）。

## 复现

```sh
git grep -n "Start by reading .dsh-company/kb/" packages/company-pack/presets/
```

可见除 CEO 外的全部 5 个角色均保留无条件 `Start by reading .dsh-company/kb/<role>/CHARTER.md and the latest 3 entries in .dsh-company/kb/<role>/journal/; append minutes to the journal at close-out;`。

## 根因与证据

1. `packages/company-pack/presets/cfo/agent.cordis.yml:42`、`cmo/agent.cordis.yml:41`、`vp-eng/agent.cordis.yml:40`、`vp-sales/agent.cordis.yml:42` 均无条件要求起手读 `CHARTER` + 3 篇 `journal` 与收尾写日记。
2. `packages/company-pack/presets/coo/agent.cordis.yml:41` 仅对 KB 事实问答做了窄豁免，第 `43` 行紧接着又无条件强制全套读档与写日记，前后冲突。

## 失败类与同类排查

- 失败类：**跨角色一致性缺口（只改 CEO 未同步 5 位直聊高管）**。
- 同类排查：已核查 `packages/company-pack/content/AGENTS.md`，其中无强制每轮读档冲突条款。

## 修复方案与范围

- 参照 `presets/ceo/agent.cordis.yml:38,46` 的轻重分流写法，为 5 位高管 persona 补齐「轻问答/咨询直答、正式交付/跨职能任务再读 `CHARTER` + `journal` 并落纪要」（同时严守 `persona-budget` 与 `role-resident-budget` 上限，并刷新受影响的 replay sidecars）；
- 同步 `tests/presets/presets.spec.ts` 与 `checks/lanes/preset.entry.mjs` 验证。
- 零改 `vendor/dsh/`。

## 已修判定

- 6 位角色均满足轻聊直答不强读全套档案、正式工作按流程读档落纪要；
- `pnpm verify`（`persona-budget` / `role-resident-budget`）、`preset.entry.mjs` 与 `replay.e2e.mjs` 全绿。

## 修复证据

- 改动面：`packages/company-pack/presets/cfo/agent.cordis.yml`
- 红：若 5 位职能 VP persona 去掉轻重分流指示并保留无条件 `Start by reading .dsh-company/kb/`，运行 `npx vitest run tests/presets/presets.spec.ts` 中 `BUG-442` 用例红
- 绿：全员 6 角色同步 `Match weight to intent:` 轻重分流并刷新 replay sidecar 后，同一命令 `npx vitest run tests/presets/presets.spec.ts` 全绿
- 提交：commit f2d673e4
