---
status: 调研中
opened: 2026-12-25
---

# 用户故事驱动的轻量端到端探索：company-pack 第一轮

> 问题：能否把「Story Charter（只读手册/需求写预期）→ 干净上下文探索 → Repro-First → 最低层沉淀」跑成 company-pack 的常规找 bug 方式，并真的报出可复现的缺陷？
> 消费者：用户 2026-12-25「读 brief、作为 owner 自主推进」委托；[issue 卡](../../issues/2026-12-25-user-story-e2e-exploration.md)
> 产出的卡：[BUG-1181](../../bugs/BUG-1181-window-restart-selfcheck-composer-not-ready.md)（窗口 `--restart` 后真页面自检 composerReady=false）
> 结论：（调研中——本轮先出 Charter、实跑记录与一张缺陷卡，未定性）

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-25-story-charters.md](2026-12-25-story-charters.md) | Story Charter 集（只读手册/需求写预期；含对抗变体与 no_claim） | 2026-12-25 |
| [2026-12-25-exploration-log.md](2026-12-25-exploration-log.md) | 本轮实跑：跑过哪些故事、通过/异常、证据路径与未立卡观察 | 2026-12-25 |
| [2026-12-25-window-restart-selfcheck-evidence.md](2026-12-25-window-restart-selfcheck-evidence.md) | BUG-1181 的失败现场、命令与复现判据 | 2026-12-25 |
