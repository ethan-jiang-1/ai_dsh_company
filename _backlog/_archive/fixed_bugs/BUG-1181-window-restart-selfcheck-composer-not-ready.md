---
status: 已修
severity: P2
opened: 2026-12-25
---

# BUG-1181：窗口 `--restart` 后真页面自检 `composerReady=false` → 不交付（重跑 `--detach` 可过）

> 严重级别：P2（观察窗交付路径偶发失败，非数据损坏）｜发现：2026-12-25｜状态：已修 ｜ 审查：agent（独立盲审）— PASS（blocker 0）
>
> 来源：用户 2026-12-25「用户故事驱动的轻量端到端探索」委托；研究题 [user-story-e2e-exploration](../research/user-story-e2e-exploration/README.md)
> 现场：[2026-12-25-window-restart-selfcheck-evidence.md](../research/user-story-e2e-exploration/2026-12-25-window-restart-selfcheck-evidence.md)

## 症状

`source tools/dev/env.sh && pnpm window --restart --detach` 在 2026-12-25 的两次重启里都以自检失败收场（exit 1）：

- `window: PASS roster 11/11（6 角色 + 5 support，零 broken）`
- `window: FAIL 真页面自检（cdp-probe exit 1）`
- verdict：`composerReady: false`、`hqLanding: true`；一次 `tabsOpened: []`，一次 `tabsOpened: [作战室, 档案室]` 且 `tabFailures: []`
- 窗口不交付（已停）；紧接着 `pnpm window --detach` 一次通过（`composerReady: true`）。
- 同族（2026-12-25）：`ui-scene.entry.ts --isolated --lang en` 第一次 FAIL（`composerReady:false`、`tabsOpened:[]`、guide 缺失 War Room/Archives；证据 `diagnosis/cdp-probe-2026-12-25T09-17-58-658Z/verdict.json`），同命令重跑 ALL PASS（`09-19-09-343Z`）——同一 `composerReady=false` 形态。

## 运行面

`tools/dev/window.ts` ③ 真页面自检 → `probes/browser-visual/cdp-probe.ts`（真浏览器、全新上下文）；窗口启动/重启交付路径。

## 复现

```sh
source tools/dev/env.sh && pnpm window --restart --detach
# 期望：READY 行；实测（2 次）：window: FAIL 真页面自检（cdp-probe exit 1），exit 1
# 失败现场（gitignored）：
#   runtime/harness-home/diagnosis/cdp-probe-2026-12-25T07-27-10-013Z/verdict.json  composerReady=false tabsOpened=[]
#   runtime/harness-home/diagnosis/cdp-probe-2026-12-25T07-51-22-160Z/verdict.json  composerReady=false tabsOpened=[作战室,档案室]
# 重跑：pnpm window --detach → PASS（probe.json composerReady=true）
```

独立复现同一条路径（全新 Playwright 上下文，zh-CN）：落 HQ → 点「返回对话」→ 等 15 秒，聊天 hero 仍停在「选择工作区 / 选择一个工作区开始」——见 `runtime/tmp/story-e2e/scenario-hq-roundtrip.ts`。

## 根因与证据

**根因**：`cdp-probe` 每次都开全新浏览器上下文（无已选工作区）。从 HQ「返回对话」后若聊天 hero 停在「选择工作区」，`[data-composer-input][contenteditable="true"]` 不存在 → `composerReady=false` → 自检 exit 1。探针的启动路径假设「一定已选工作区」，从不走用户的选择路径；旧窗口 / 重试 / 一次 `ui-scene --lang en` 恰好已选就 PASS，故呈偶发。

已观察：

- 自检是全新浏览器上下文：落 HQ（`hqLanding: true`）→「返回对话」后，聊天 hero 停在「选择工作区」，`composerReady=false`。
- 旧窗口（12-20 启动）自检是 PASS 的（`tmp/window/probe.json`：`composerReady: true`）；本轮两次 `--restart` 后 FAIL，而 `--detach` 重试 PASS。
- 全新上下文里，点 composer 的工作区 chip → 选 company-workspace → 点「新会话」后 composer 才 ready（本轮探索脚本的 bootstrap 路径）。
- 失败 1 的 `body.txt` 尾部：`选择工作区 | C | CEO · 首席执行官 | 选择一个工作区开始`；console 有 `[connection] generation is still not ready after 3000ms`。

候选根因：`cdp-probe` 的自检路径没有选工作区（或产品侧在全新上下文里应自动选一个默认工作区）；为何旧窗口与重试会 PASS 未明。

## 最低层下沉

最低可见层 = 真浏览器车道（`probes/browser-visual/cdp-probe.ts` 的全新上下文启动路径 / `tools/dev/window.ts` 自检）：「全新浏览器上下文未选工作区 → composerReady=false」只有真浏览器能看见，不下沉到 keyless。已有载体：`checks/lanes/ui-scene.entry.ts --isolated`（本轮复现同族）；若根因是探针缺一步，在 cdp-probe 加「先选工作区」并补负例。

去重：归档区（`_backlog/_archive/fixed_bugs`）检索 `composerReady` 无命中（2026-12-25）。

## 失败类与同类排查

失败类 9（client UI / 浏览器）或 10（配置 / profile / 组合）——未定；同类：窗口自检里依赖「已选工作区」的 `composerReady` 判据（`window.ts` → `cdp-probe`）。

## 修复方案与范围

已修（commit 140ce3e7 + 615f2190）：`cdp-probe` 在 `composerReady=false` 且页面文本含「选择工作区 / Choose workspace」时走用户路径：点工作区 chip（aria-label `选择工作区` / `Choose workspace`）→ 选 `company-workspace`（没有就第一个 menuitem）→ 点「新会话 / New Session」→ 等 composer。`--attach` 只读档不触发（`attachPort === undefined` 才走）。615f2190 加了等待（等「选择工作区」出现、菜单 5s、新会话重试 3 次）应对高负载。新增 `tests/tools/cdp-probe-workspace-recovery.spec.ts`（源码形状守卫，修前红）。不改 window 启动器、不改产品默认工作区。

## 已修判定

`pnpm window --restart --detach` 连续多次 PASS 真页面自检（`composerReady=true`、2 个公司页签、零 tabFailures）。

## 修复证据

- 改动面：`probes/browser-visual/cdp-probe.ts`、`tests/tools/cdp-probe-workspace-recovery.spec.ts`
- 红：`pnpm exec vitest run tests/tools/cdp-probe-workspace-recovery.spec.ts`（修前 1 failed）
- 绿：`pnpm exec vitest run tests/tools/cdp-probe-workspace-recovery.spec.ts`（修后 1 passed）
- 提交：commit 140ce3e7
- 另：修后 `pnpm window --restart --detach` 连续 3 次 PASS（`composerReady=true`、2 公司页签、tabFailures []；高负载下曾 1 次 composerReady=false → 615f2190 加等待/重试后 3 连过）
