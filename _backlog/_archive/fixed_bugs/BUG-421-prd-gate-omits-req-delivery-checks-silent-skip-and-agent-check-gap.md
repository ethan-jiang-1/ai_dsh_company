---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-421：`present` 闸门漏检 `/req check` 与 `/delivery check` 且缺 `meta.md`/异常时静默放行；角色技能指令与无工具现状矛盾逼出工作区越界脚本

> 严重级别：P1（交付质量闸门缺口与安全/可移植性风险：真实跑测中 `meta.md` 声明 `deliveryMode: project-services` 却缺全部 5 份交付文档，`present` 仍静默放行；`prd-gate` 漏跑 `/req check` 且 `catch {}` 静默吞错无日志；4 份角色 skill 指令要求角色「跑 `/prd check` + `/req check`」却无可读工具，导致 CEO 耗费 13 步逃出工作区翻阅源码仓与 `vendor/dsh` 并在 `/tmp` 写死开发仓路径脚本）｜发现：2026-11-28｜状态：已修（`96ff6f45`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **`prd-gate.ts` 交付前闸门存在三处漏检与静默降级**：
   - `gateToolCall` 在拦截 `present` 时仅调用 `validateProductDocs`（即 `/prd check`），**未调用 `checkRequirements`（`/req check`）**，也**未校验 `meta.md` 声明的 `deliveryMode`（`/delivery check`）**；
   - **真实跑测证据**（2026-11-28 `smart-power-monitoring`）：`meta.md` 声明 `deliveryMode: project-services`（对应 `delivery-rules.json` 要求 `drafts/{sow,milestones,raci,uat,acceptance}.md` 5 份文档），盘上 0 份交付文档存在，`/delivery check` 必然失败，但 `present` 直接绿灯通过；
   - `meta.md` 缺失时 `prd-gate.ts:203` 直接 `continue` 静默跳过全部校验、不给任何警告（跑测中 CEO 一度把 `meta.md` 错写到 `drafts/meta.md`，若非自己翻源码根本不会发现闸门全程未触发）；
   - `registerPrdGate` 外层 `catch {}`（`prd-gate.ts:274`）彻底吞掉异常，既无日志也不向用户/日志暴露失败原因。
2. **角色 skill 指令与系统工具能力自相矛盾，直接诱导工作区越界**：
   - 合同 `content/product-types/*/requirements-model.md`（R10）规定 `/prd check` / `/req check` 为人类操作员命令（`roles may not self-check and self-certify`）；
   - 但 4 份角色 skill 却直接下达可执行指令要求角色自己跑命令：
     - `presets/ceo/skills/assembling-the-team/SKILL.md:95`：`Result check: /prd check <deliverables directory>; if it fails, return to VP-Eng/CMO`
     - `presets/cmo/skills/mrd-playbook/SKILL.md:40`：`After writing, run /req check <slug> (operator command); fix red, do not bypass it.`
     - `presets/vp-eng/skills/eng-workflow/SKILL.md:16`：`and run /prd check <slug> + /req check <slug>`
     - `presets/vp-eng/skills/prd-playbook/SKILL.md:28,39`：`Mechanical check: /prd check <slug>; fix red` / `Mechanical check: /prd check <slug> + /req check <slug>; fix red`
   - **真实跑测后果**：模型没有可调用的检查工具，CEO 读到注入的 `<company-content>` 路径后，花了 **13 个 step（Steps 1.40–1.52）** `bash` 越出 `rehearsal-workspace`，搜索开发仓 `packages/company-pack/src/` 与 `vendor/dsh/`，并手写 `/tmp/run-checks.mjs` 硬编码 `lib/docs/*.js` 路径执行。该绕行在真实用户安装的打包产物（无源码仓、`src/` 不存在）中将完全失败或陷入死循环。

## 运行面

- **面 = host + preset + content**：
  - [prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts#L201-L231)
  - [prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts#L263-L279)
  - [delivery-command.ts](../../../packages/company-pack/src/host/commands/delivery-command.ts#L155-L205)
  - [assembling-the-team/SKILL.md](../../../packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md)（L95）
  - [mrd-playbook/SKILL.md](../../../packages/company-pack/presets/cmo/skills/mrd-playbook/SKILL.md)（L40）
  - [eng-workflow/SKILL.md](../../../packages/company-pack/presets/vp-eng/skills/eng-workflow/SKILL.md)（L16）
  - [prd-playbook/SKILL.md](../../../packages/company-pack/presets/vp-eng/skills/prd-playbook/SKILL.md)（L28–L39）

## 复现

```sh
pnpm test tests/host/commands/prd-gate.spec.ts tests/host/commands/delivery-command.spec.ts
```

1. 构造含 `meta.md`（`numbering: identity`, `deliveryMode: project-services`, `layers: MRD, StRS, PRD`）、合规 `drafts/mrd.md` + `drafts/prd.md`、但故意破坏 `drafts/strs.md` 追溯且缺失 `sow/uat/...` 交付文档的动议目录，触发 `gateToolCall` 对 `present` 校验：返回 `undefined`（直接放行）。
2. 将 `meta.md` 误放在 `drafts/meta.md`（根目录无 `meta.md`）并故意破坏 `drafts/prd.md` 结构，触发 `gateToolCall`：静默返回 `undefined` 放行，无任何日志或告警。
3. 核对 4 份 skill 正文与当前 agent 注册工具清单：skill 指令要求角色运行 `/prd check` + `/req check`，但 agent 工具面无对应只读检查工具。

## 根因与证据

1. [prd-gate.ts](../../../packages/company-pack/src/host/commands/prd-gate.ts#L202-L231)：仅接入 `validateProductDocs`，未复用 `checkRequirements` 与 `delivery-command` 规则判据；缺 `meta.md` 与 `catch {}` 均静默吞过，无结构化事件或 `ctx.logger.warn` 记录。
2. 架构设计未闭环「谁执行机械检查」：R10 声明由人类操作员跑斜杠命令，但 4 份角色 skill 把检查写成角色自身 DoD 必做步骤，且 `present` 闸门只覆盖了一半校验器，迫使追求严谨的模型在运行态通过 `bash` 越界找源码自建检查脚本。

## 失败类与同类排查

- **失败类**：交付闸门只覆盖子集校验器；静默 `catch {}` / 静默 `continue` 隐藏配置错位；Prompt/Skill 承诺动作与运行时可用工具集脱节。
- **同类排查**：核对 `content/delivery-modes/project-services/delivery-rules.json:64` 与 `managed-service/delivery-rules.json:78` 中的 `notes` 字段仍残留旧文案 `"v1 adds no /delivery check"`，与 `/delivery check` 已上线事实及同目录 `document-map.md` 矛盾，可在修复时一并清理。

## 已修判定

- 明确并拍板统一机制（二选一或组合）：① 给角色提供受控只读检查工具（或让 `present` 闸门同时执行 `/prd check` + `/req check` + 适用的 `/delivery check` / 明确立项阶段与交付阶段边界），并把 4 份 skill 与 R10 合同文案统一为同一真相，不再诱导角色翻源码或写 `/tmp` 脚本；
- `prd-gate.ts` 不再使用静默空 `catch {}`，至少记录结构化诊断日志（及在 `drafts/meta.md` 错位/缺失且存在 `mrd.md`+`prd.md` 时给出明确告警或拦截）；
- `tests/host/commands/prd-gate.spec.ts` 与 preset 契约测试补齐先红后绿回归（涉及 preset 改动时按 `preset-change-definition` 跑 `checks/lanes/preset.entry.mjs`）。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/delivery-check.ts` · `packages/company-pack/src/host/commands/delivery-command.ts` · `packages/company-pack/src/host/commands/prd-gate.ts` · `packages/company-pack/src/host/run-bundle/company-root.ts` · `packages/company-pack/src/index.ts` · `packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md` · `packages/company-pack/presets/cmo/skills/mrd-playbook/SKILL.md` · `packages/company-pack/presets/vp-eng/skills/eng-workflow/SKILL.md` · `packages/company-pack/presets/vp-eng/skills/prd-playbook/SKILL.md` · `packages/company-pack/content/delivery-modes/project-services/delivery-rules.json` · `packages/company-pack/content/delivery-modes/managed-service/delivery-rules.json` · `tests/host/commands/prd-gate.spec.ts` · `tests/host/commands/delivery-command.spec.ts`
- 红：`pnpm -s exec vitest run tests/lib/docs/ tests/host/commands/ tests/presets/` 失败（`project-services` 缺 SOW/UAT 时 `present` 仍放行、`/req check` 失败放行、错位 `drafts/meta.md` 静默跳过、`catch {}` 零日志、`delivery-rules.json` 含过期文案）。
- 绿：`pnpm -s exec vitest run tests/lib/docs/ tests/host/commands/ tests/presets/` 29 份 spec 共 362/362 通过，且 `node checks/lanes/preset.entry.mjs` `preset-smoke: ALL PASS`（6 角色 + 5 非角色），`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 96ff6f45
