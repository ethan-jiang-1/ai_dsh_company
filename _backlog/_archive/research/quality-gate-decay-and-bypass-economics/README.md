---
status: 已定性
opened: 2026-12-09
---

# 质量门禁的证明力与绕过经济学：FAQ 32 借鉴审计

> 问题：DSH FAQ 32（`_faq_on_digested/32_quality-gates-limits-and-bypass/`）的十类判定面、绕过经济学、抑制账本与准入/退役规范，本仓已落地多少、还缺什么、哪些该借哪些该拒，以及我们这类资产（72 门 / 20 车道 / 6 探针 / 345 spec）的效率账是否成立？
> 消费者：[质量门禁债务天花板与入口指纹加固](../../settled_issues/2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)（2026-12-09 由本研究报告立项的 Task 卡；研究结论 = 该卡的证据面）。
> 产出的卡：[质量门禁债务天花板与入口指纹加固](../../settled_issues/2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)（A1–A4；A5 只登记触发条件）。
> 结论：机制水位已到或超过 DSH 原生（空语料文化、prove-it-red、skip 预算、分母文化、独立 `workspace.expected/` oracle、生成物孪生 + 数量封顶都在），真正还欠的只有一条主线——**债务天花板钉在 JSON/配置里时可被一次改数静默上调**（实测 static-audit 上限 +5 仍 exit 0，`.oxlintrc.json` 无指纹），次要是 2 处零语料缺口、1 处把跳过印成 PASS、1 处 `todo` 未纳管、门禁本体缺机械红配方；效率方向正确（11.5s/72 门、46s/3601 例、单门边际 0.1–0.2s，封顶的真实约束是注意力不是 CPU），因此结论是「不必再造 DSH 那套拓扑，把它的入口指纹思想套到我们自己的账本上」：1 个 spec + 4 处小补丁 + 1 张审计反查表，不新增结构门禁。
> 归档：2026-12-09

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-09-dsh-faq32-borrow-audit.md](2026-12-09-dsh-faq32-borrow-audit.md) | FAQ 32 十二条主张的逐条对照、本仓规模/时间/债务三张底数、四条缺口与修法、效率判断、候选动作与复算命令 | 2026-12-09 |
