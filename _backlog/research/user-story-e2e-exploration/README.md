---
status: 已定性
opened: 2026-12-25
---

# 用户故事驱动的轻量端到端探索：company-pack 第一轮

> 问题：能否把「Story Charter（只读手册/需求写预期）→ 干净上下文探索 → Repro-First → 最低层沉淀」跑成 company-pack 的常规找 bug 方式，并真的报出可复现的缺陷？
> 消费者：用户 2026-12-25「读 brief、作为 owner 自主推进」委托；[issue 卡](../../issues/2026-12-25-user-story-e2e-exploration.md)
> 产出的卡：[BUG-1181](../../bugs/BUG-1181-window-restart-selfcheck-composer-not-ready.md)（窗口 `--restart` 后真页面自检 composerReady=false）、[BUG-1182](../../bugs/BUG-1182-debt-ceiling-metric-list-misses-new-exemption-meta.md)（debt-ceiling metric 清单漂移）、[BUG-1183](../../bugs/BUG-1183-cultivation-bad-frontmatter-fixture-stale-after-strict-envelope.md)（cultivation 旧夹具被严格 frontmatter 拒）
> 结论：第一轮可行——12 条 Story Charter（只读手册写预期）实跑出 3 张新 BUG 卡（BUG-1181/1182/1183，后两张是 HEAD 的 `pnpm test` 红灯）；采纳 Story Charter 作探索输入（研究材料，不进 tests）与「最低层下沉」栏，不新开门禁；下一轮做「故事可发现率」回顾再决定铺开。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-25-story-charters.md](2026-12-25-story-charters.md) | Story Charter 集（只读手册/需求写预期；含对抗变体与 no_claim） | 2026-12-25 |
| [2026-12-25-exploration-log.md](2026-12-25-exploration-log.md) | 本轮实跑：跑过哪些故事、通过/异常、证据路径与未立卡观察 | 2026-12-25 |
| [2026-12-25-window-restart-selfcheck-evidence.md](2026-12-25-window-restart-selfcheck-evidence.md) | BUG-1181 的失败现场、命令与复现判据 | 2026-12-25 |

## 复核清单（2026-12-25）

- 证据材料：[story-charters](2026-12-25-story-charters.md) · [exploration-log](2026-12-25-exploration-log.md) · [window-restart-selfcheck-evidence](2026-12-25-window-restart-selfcheck-evidence.md)
- 缺陷卡：BUG-1181（P2，窗口自检 flake）· BUG-1182（P1，debt-ceiling metric 清单）· BUG-1183（P1，cultivation 旧夹具）
- 实跑：`pnpm verify` ALL PASS；`pnpm test` `Tests 2 failed | 4921 passed (4923)`（= BUG-1182/1183 的两条）；`ui-scene --isolated` PASS；`ui-scene --isolated --lang en` 一次 FAIL 重跑 PASS（= BUG-1181 同族）
- 提交：`3b0702b5`（研究题 + issue + BUG-1181）、`b8e19715`（BUG-1182/1183 + 采纳裁决）
- 去重：三张卡在 `_backlog/_archive/fixed_bugs` 无同题命中（检索词见各卡「失败类与同类排查」）
