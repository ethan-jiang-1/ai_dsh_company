---
topic: BUG-1181 的失败现场 —— 窗口 --restart 后真页面自检 composerReady=false
intent: 保存 2026-12-25 两次 `pnpm window --restart --detach` 自检失败的 verdict 摘要、命令与重试对照，供 BUG-1181 复核
---

# BUG-1181 证据（2026-12-25）

## 命令

```sh
source tools/dev/env.sh && pnpm window --restart --detach
# → exit 1：window: FAIL 真页面自检（cdp-probe exit 1）；window: 窗口不交付（已停）
source tools/dev/env.sh && pnpm window --detach
# → PASS：window: PASS 真页面（品牌 · composer · 2 公司页签 · console 1 · error-ring 已装）
```

## 两次失败（verdict 摘要）

| 现场 | composerReady | hqLanding | guideLabels | tabsOpened | tabFailures | consoleProblems |
|---|---|---|---|---|---|---|
| `diagnosis/cdp-probe-2026-12-25T07-27-10-013Z` | false | true | [] | [] | 仅 0/2 页签；guide 缺失：作战室、档案室 | `console.warning: [connection] generation is still not ready after 3000ms` |
| `diagnosis/cdp-probe-2026-12-25T07-51-22-160Z` | false | true | [作战室, 档案室] | [作战室, 档案室] | [] | [] |

失败 1 的 `body.txt` 尾部：

```
DSH 梦之队
选择工作区
C
CEO · 首席执行官
选择一个工作区开始
```

（路径相对 `runtime/harness-home/`，gitignored。）

## 对照

- 12-20 启动的旧窗口：`runtime/harness-home/tmp/window/probe.json` → `composerReady: true`，`tabsOpened: [作战室, 档案室]`。
- 2026-12-25 重启后第一次 `pnpm window --detach`（07-44）：PASS（probe.json composerReady=true）。
- 独立 Playwright（新上下文，zh-CN）：落 HQ → 点「返回对话」→ 等 15s，仍是「选择工作区 / 选择一个工作区开始」——同一路径可复现（`runtime/tmp/story-e2e/scenario-hq-roundtrip.ts`）。
- 全新上下文里，点 composer 的工作区 chip → 菜单选 company-workspace → 点「新会话」后 composer 才 ready（本轮探索脚本即用此路径）。

## 推论（未定性）

`cdp-probe` 的自检路径没有选工作区：全新浏览器上下文落 HQ → 返回对话后停在「选择工作区」，`composerReady=false`。
旧窗口为什么 PASS、`--detach` 重试为什么 PASS，尚未定位（可能与服务端/浏览器状态或时序有关）。见 [BUG-1181](../../fixed_bugs/BUG-1181-window-restart-selfcheck-composer-not-ready.md)。
