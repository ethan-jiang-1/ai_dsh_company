---
status: 已定性
opened: 2026-12-21
---

# 第三轮全仓找 bug：修复回咬 × 复发热点 × 冷区纵深

> 问题：第二轮 28 张修复（BUG-868..896）落地之后，HEAD 2f7b8962 上还有哪些可复现的 P0/P1 缺陷？复发热点（escape-rate recurrence-hotspots）与上轮 P2 候选里哪些能升 P0/P1？
> 消费者：用户 2026-12-21 的「第三轮找 bug」委托（只报不修）。
> 产出的卡：29 张缺陷卡 BUG-897..925（20 P1 + 9 P2）——已全部修复并归档（`_backlog/_archive/fixed_bugs/`），修复计划见 [fix-plan](2026-12-21-round3-fix-plan.md)。
> 归档：2026-12-23
> 结论：第二轮 28 张修复之后（HEAD 2f7b8962）实跑确认 29 张独立根因缺陷卡（20 P1 + 9 P2，全部有可复跑复现、未修）；上轮 18 条 P2 候选里 13 条被复验升格；补猎另确认 7 条 P1（DSH_HOME 反向包含、写闸绕过、凭据泄漏、provider 120s 超时、AttentionTab 跳转重复、dist-freshness 假绿、safeCompanyWorkspaceId duty 放行）。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-21-round3-bug-hunt-plan.md](2026-12-21-round3-bug-hunt-plan.md) | 读后判断 + 四杠杆 + W1–W12 矩阵 + 实跑记录 | 2026-12-21 |
| [2026-12-21-round3-fix-plan.md](2026-12-21-round3-fix-plan.md) | 29 张卡的修复计划：7 批、修法、验收与实跑记录 | 2026-12-21 |
