---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-531：`ui-scene.entry.mjs --isolated --slash-check` 确定性在 Step 1 失败（`no element containing REQ-001`）

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（探针交互轮询与冷启未命名会话兜底；另实跑 isolated --slash-check 21/21 步通过）

## 症状

执行 `node checks/lanes/ui-scene.entry.mjs --isolated --slash-check`（以及带 `--audit-layout` 时）在 Step 1 必然以 exit code 1 失败：`step 1 clickText: no element containing REQ-001`，后续 20 步斜杠命令真实页面检查完全无法跑通。

## 运行面

- `tooling` / `checks`：
  - `checks/lanes/ui-scene.entry.mjs`（第 39、47、144-242 行）
  - `tools/lib/probe/probe-kit.mjs:35-37`
  - `probes/browser-visual/cdp-probe.mjs:484-493`

## 复现

```sh
source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --slash-check
```

实测输出：退出码 `1`，`stepFailures: ["step 1 clickText: no element containing REQ-001"]`。

## 根因与证据

`ui-scene.entry.mjs` 仅落盘了种子 `session.v4.jsonl.zstd` 与 `storages/workspace.json`，未写入水合后的侧栏标题索引（且 `session-query-sqlite` 在 `cordis.patch.yml` 已卸除）。浏览器冷启时侧栏将该会话渲染为 `未命名`；而 `SLASH_COMMAND_CHECKLIST_STEPS` 第一步硬编码 `{ clickText: 'REQ-001' }`，且 `cdp-probe` 的 `clickText` 只做单次同步查询无等待也未像 `--audit-layout` 那样兜底 `未命名`。

## 失败类与同类排查

- 失败类：**E2E 探测脚本假设冷启侧栏标题已水合导致首步选择器必败**。
- 同类排查：对比 `ui-scene.entry.mjs` 第 715-728 行 `--audit-layout` 已使用等待/兜底选择。

## 修复方案与范围

- 在 `ui-scene.entry.mjs` / `SLASH_COMMAND_CHECKLIST_STEPS` 对冷启种子会话选择统一兼容 `未命名` / 会话 ID（或等待水合标题后选中），确保 21 步斜杠命令真页面检查完整运行。
- 零改 `vendor/dsh/`。

## 已修判定

- `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --slash-check` 完整执行全部斜杠命令断言并绿灯退出 0。

## 修复证据

- 改动面：`probes/browser-visual/cdp-probe.mjs`
- 红：旧版 `cdp-probe` `clickText`/`clickSelector`/`typeText` 未做等待轮询且缺冷启未命名侧栏会话兜底；运行 `npx vitest run tests/repo/structure/dev-entry-guards.spec.ts -t BUG-531` 红
- 绿：为交互动作补轮询等待并在 `REQ-001` 缺失时回落首个未命名侧栏会话（并实跑 `node checks/lanes/ui-scene.entry.mjs --isolated --slash-check` 全 21 步通过）；同一命令 `npx vitest run tests/repo/structure/dev-entry-guards.spec.ts -t BUG-531` 全绿
- 提交：commit 46bc57a1
