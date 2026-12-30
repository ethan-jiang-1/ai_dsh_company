---
status: 已定性
opened: 2026-12-31
---

# 总部整屏空间与左栏热冷重构（hq-full-screen-ux）：档案室归左下，四屏按空间重排

> 问题：四页签迁为四个一级入口后，①「档案室」作为历史数据不应占据左上热区，如何利用 DSH 原生槽位迁至左下方；② 总部、公司角色、底牌与红线、档案室各自获得整屏空间后，如何摆脱“窄页签家具搬进空房间”的局促与割裂，做出高密度、低认知负荷且零改 `vendor/dsh/` 的专业 UX/UI？
> 消费者：[2026-12-31-hq-full-screen-ux.md](../../settled_issues/2026-12-31-hq-full-screen-ux.md)
> 产出的卡：[2026-12-31-hq-full-screen-ux.md](../../settled_issues/2026-12-31-hq-full-screen-ux.md)
> 结论：采纳 Review 02（D1–D5）——档案室迁左下 `sidebar.footer.action`，左上留总部/角色/底牌 3 条；四屏升级为去套娃宽幅工作台与原位阅卷，按 4 个垂直切片落地。
> 归档：2026-12-31

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-31-hq-full-screen-ux.md](2026-12-31-hq-full-screen-ux.md) | 迁移后 8 条现场病灶源码取证、DSH `sidebar.footer.action` 平台边界核对、四屏空间重构方案、§7 Review 02 极致打磨（9 刀减法与交互升级）与 D1–D5 待拍板 | 2026-12-31 |
| [ux/proposal.html](ux/proposal.html) | Review 01 交互原型（初版基线） | 2026-12-31 |
| [ux/proposal-02.html](ux/proposal-02.html) | **Review 02 交互原型（极致打磨版 · 现行推荐）**：去套娃 Hairline、总部高管直达交办条、就地采纳规矩、角色专页省 110px 纵高、红线定向调整、档案室溯源高亮 + 专注阅读 + 1440/1024/390 三视口切换 | 2026-12-31 |
