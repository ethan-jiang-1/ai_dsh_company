---
status: 已修
severity: P2
opened: 2026-12-07
---

# BUG-580：真浏览器审批/人机 E2E 车道仍等待已消失的 Chat 标签页致超时，且 isolation-matrix 泄漏 env.sh 的 DSH_COMPANY_BROWSER=on

> 严重级别：P2（常规）｜发现：2026-12-07｜状态：已修｜审查：agent（`d4b2966f` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `a425fe02`（测试车道选择器与环境变量隔离补齐）

## 症状

1. 实跑 `source tools/dev/env.sh && node checks/lanes/attention-e2e.entry.mjs` 时，真模型 CFO 成功触发 `request_signoff` 并落盘 `approval/asked`，但浏览器打开会话后在 `openSessionBySearch` 卡死 15s 超时退出：
   `TimeoutError: locator.waitFor: Timeout 15000ms exceeded. waiting for getByRole('tab', { name: /^Chat$|^对话$/ }) to be visible`（`attention-e2e.entry.mjs:152`）。
2. `checks/lanes/human-loop-e2e.entry.mjs:184` 存在一模一样的 `getByRole('tab', { name: /^Chat$|^对话$/ }).waitFor(...)` 断言。
3. 在 `source tools/dev/env.sh` 环境下实跑 `node checks/lanes/isolation-matrix.entry.mjs`（测本机无 browser 两包的全局 `dsh 0.2.2-rc.5`）时，每个用例启动 stderr 均打印 4 角色 `browser-use-def (@deepseek-ai/dsh-browser-use): never started` 噪音告警。

## 运行面

测试车道脚本：`checks/lanes/attention-e2e.entry.mjs`、`checks/lanes/human-loop-e2e.entry.mjs`、`checks/lanes/isolation-matrix.entry.mjs`（零改动产品包与 `vendor/dsh/`）。

## 复现

```sh
# 1. 真模型 + 真浏览器审批 E2E 超时
source tools/dev/env.sh && node checks/lanes/attention-e2e.entry.mjs
# → PASS 门A（cfo）approval/asked 落日志；随后 line 152 waiting for getByRole('tab', { name: /^Chat$|^对话$/ }) TimeoutError

# 2. isolation-matrix 在 env.sh 下泄漏 DSH_COMPANY_BROWSER=on
source tools/dev/env.sh && node checks/lanes/isolation-matrix.entry.mjs
# → stderr 出现 browser-use-def (@deepseek-ai/dsh-browser-use): never started
```

## 根因与证据

- V6.5 Slice 1 在 `cordis.patch.yml` 禁用了 `ui-trajectory` 且 DSH 0.2.2 主区在仅剩单一对话视图时不再渲染 `role="tab"` 的 `Chat / 对话` 页签条，而 `attention-e2e.entry.mjs:152` 与 `human-loop-e2e.entry.mjs:184` 仍以该 tab 可见作为会话打开完成的等待条件（应等待真实活跃会话容器或 composer / 标题就绪，例如 `[data-composer-input][contenteditable="true"]` 配合会话标题或 URL/DOM 变化）。
- `tools/dev/env.sh:66` 导出 `DSH_COMPANY_BROWSER=on`（供仓内 vendor 环境用）；`channel-matrix.entry.mjs:77` 显式 `delete env.DSH_COMPANY_BROWSER`，而 `isolation-matrix.entry.mjs:40` 的 `envFor()` 透传了 `plainNodeEnv()` 后未清除 `DSH_COMPANY_BROWSER`（若 `plainNodeEnv` 保留 `DSH_*`），把 `on` 漏进不含 browser 两包的全局 `dsh 0.2.2-rc.5` 进程。

## 失败类与同类排查

- 失败类：#9 client UI 选择器漂移 + #10 测试环境隔离（`tests/failure-classes.md`）。
- 全仓 `checks/lanes/` 排查：`git grep -n "getByRole('tab', { name: /\^Chat" checks/` 仅命中 `attention-e2e.entry.mjs:152` 与 `human-loop-e2e.entry.mjs:184` 两处；`DSH_COMPANY_BROWSER` 排查确认除 `isolation-matrix.entry.mjs` 外其余全局/隔离车道均已显式处理。

## 修复方案与范围

- `attention-e2e.entry.mjs:152` 与 `human-loop-e2e.entry.mjs:184`：替换过时的 `getByRole('tab', { name: /^Chat$|^对话$/ })` 等待条件为现行活跃会话可见信号（如等待搜索面板关闭且 `[data-composer-input][contenteditable="true"]` / 会话标题在场）。
- `isolation-matrix.entry.mjs:40`：在 `envFor()` 中显式 `delete env.DSH_COMPANY_BROWSER`（除非 `extra` 显式传入），避免继承 dev `env.sh` 污染全局 CLI 测试。

## 已修判定

- `source tools/dev/env.sh && node checks/lanes/attention-e2e.entry.mjs` 全程 PASS（审批卡可见、点击同意推进、`approval/decided` 落日志、`turn/end` 收口）；
- `source tools/dev/env.sh && node checks/lanes/isolation-matrix.entry.mjs` 全程 PASS 且 stderr 零 `browser-use-def ... never started` 告警；
- `pnpm verify && pnpm test` 全绿。

## 修复证据

- 改动面：`checks/lanes/attention-e2e.entry.mjs`、`checks/lanes/human-loop-e2e.entry.mjs`、`checks/lanes/isolation-matrix.entry.mjs`、`tests/repo/structure/dev-entry-guards.spec.ts`
- 红：改前在 dev 环境实跑 `node checks/lanes/attention-e2e.entry.mjs` → `TimeoutError: waiting for getByRole('tab', { name: /^Chat$|^对话$/ })`；实跑 `node checks/lanes/isolation-matrix.entry.mjs` → 刷出 4 角色 `browser-use-def: never started`
- 绿：改后在 dev 环境复跑 `node checks/lanes/attention-e2e.entry.mjs` → `ALL PASS (7/7)`；复跑 `node checks/lanes/isolation-matrix.entry.mjs` → `ALL PASS` 且零 `browser-use-def` 告警；复跑 `pnpm exec vitest run tests/repo/structure/dev-entry-guards.spec.ts` → 7/7 PASS
- 提交：commit a425fe02
