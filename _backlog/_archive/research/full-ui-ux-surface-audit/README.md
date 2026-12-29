---
status: 已定性
opened: 2026-12-29
---

# 全界面 UI/UX 扫描与低级错误清查：方法论、全量缺陷台账与修复路线

> 问题：在现有 `ui-scene` / `cdp-probe` / keyless spec 全绿的情况下，为什么实测观察窗仍存在明显低级错误与体验粗糙点？如何建立能走完所有界面的完整扫描手段，并把现存低级错误与体验缺口彻底盘清、评估哪些可在本包内零改 vendor 解决？
> 消费者：维护者 2026-12-29 实测观察窗后发起的全界面扫描委托；现由活跃问题卡 [2026-12-30-full-ui-ux-surface-remediation.md](../../settled_issues/2026-12-30-full-ui-ux-surface-remediation.md) 消费
> 产出的卡：[2026-12-30-full-ui-ux-surface-remediation.md](../../settled_issues/2026-12-30-full-ui-ux-surface-remediation.md)
> 结论：已完成三轮全界面扫描与配合逻辑架构推敲——Round 1 完成「活观察窗爬行 + 37 张审片 + 110+ 源码文件全量静态语义审计」（`UI-01~31` 及 5 大门禁盲区）；Round 2 针对全部 14 页执行非破坏性逐页实操（80 屏 Light/真 Dark/三视口），严格区分 `UX-01~12` 与动态 `UI-32~40`；Round 3 补齐全部可构造盲区（累计 **130 张截图全审片**，覆盖次工作区、轻聊/`standard` 隔离、隔离 ZH/EN 零中文泄漏与 3 条端到端真写闭环，新增 `UX-13~18` / `UI-41~43` 及 `UI-39` 上游根因），并对 **8 大核心修正簇** 完成 `client / lib / host / vendor` 配合逻辑核验（3 处需活体 RPC / 多节点环境的卡片已如实标注并做全源码审计）。全部修复可在本包内**零改 `vendor/dsh/`** 按 Wave 1 → 4 垂直切片实施。
> 归档：2026-12-29

## 材料
| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-29-full-ui-ux-surface-audit.md](./2026-12-29-full-ui-ux-surface-audit.md) | Round 1：四层全界面扫描方法论、现有门禁 5 大盲区、全表面覆盖矩阵、静态与基线缺陷台账（`UI-01~31`） | 2026-12-29 |
| [2026-12-29-interactive-page-by-page-ux-ui-walkthrough.md](./2026-12-29-interactive-page-by-page-ux-ui-walkthrough.md) | Round 2：全站 14 页逐页实操走查（80 张截图），严格区分 `UX-01~12` 与新增 `UI-32~40`，含逐页体检总表与融合修复波次 | 2026-12-29 |
| [2026-12-30-round3-full-coverage-and-logic-architecture.md](./2026-12-30-round3-full-coverage-and-logic-architecture.md) | Round 3：全站盲区 100% 补齐走查（累计 130 屏含隔离 ZH/EN 与 3 条真写闭环）、新增缺陷（`UX-13~18`/`UI-41~43`）与 8 大核心修正簇 Client/Lib/Host/Vendor 配合逻辑架构核验 | 2026-12-30 |
