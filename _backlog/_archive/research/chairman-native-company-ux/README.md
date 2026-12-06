---
status: 已定性
opened: 2026-12-06
---

# chairman-native-company-ux：V6.5 虚拟公司「董事长案头简报桌」原生交互范式

> 问题：历经三轮深度反思与实码对账（从搬运私人助理清理清单 → 提出三大空间 → 揪出假 RPC、角色闸冲突、同屏三重复读、叠罗汉遮蔽上下文、缺 Day 0 与异常恢复态、视觉失真等 7 项硬伤并彻底重铸），在严格保持 `vendor/dsh/` 零字节改动的前提下，如何把「1 位董事长 ↔ 6 高管组织 + 多工作区 + 保留分歧」打磨成「平时一张白纸、大事一页高定案头简报」的极致 DSH 原生体验？
> 消费者：用户 2026-12-06 拍板确认 Q1–Q7 全部方案，已显性化拆出下游四张 V6.5 垂直切片执行卡（Slice 1–4）。
> 产出的卡：[V6.5 Slice 1（Layer 0 净化与高管分组，已结归档）](../../settled_issues/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md) · [V6.5 Slice 2（空间正交与活态本案现场，已结归档）](../../settled_issues/2026-12-06-v65-slice2-spatial-orthogonality-and-live-matter-desk.md) · [V6.5 Slice 3（双闸决策桌、异常恢复与阅卷改稿，已结归档）](../../settled_issues/2026-12-06-v65-slice3-dual-gate-decision-desk-resilience-and-dossier.md) · [V6.5 Slice 4（董事长早报 HQ、公司底牌与一句话立规矩，已结归档）](../../settled_issues/2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md)
> 结论：已于 2026-12-06 定性并经用户全票确认 Q1–Q7——在 `vendor/dsh/` 零字节改动约束下，以「平时一张白纸、大事一页案头简报」为终极意象、DSH `design-platform.css` 中性墨色克制美学为视觉基准，按四条体验公理拆分为 **4 张可独立验收的垂直切片 Issue（Slice 1–4）** 推进落地：① Layer 0 15 项开发插件禁用 + `ui-chat: compact` + 4 项 `priority: -1` 零 CSS 遮蔽 + 解锁 V6.1 6 高管设置与 Hero 统筹/专项分组；② `companySessionPulse` v5 + 互斥 32px 丝带 + 一页式「今日案头 / 本案现场」+ 原生 `subagentchat` 可续话/只读区分；③ 双闸分治决策桌（`ctx.userQuestions` 分歧拍板 + `ctx.approval` 红线双签落印，零假 RPC 且可最小化）+ `pending-sources`/子代理失败恢复 + 阅卷数字溯源/复制/修订/合一复核；④ HQ 四正交经营空间 + Day 0 `sample: true` 非阻塞引导 + 真实 `policy-lines.md`/`startup.json` 收口 + 人侧 `/cultivation enact` 一句话立规矩（保留模型零自改红线与一键撤回）。
> 归档：2026-12-06（全部 4 张下游切片 Slice 1–4 已结项归档）

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-06-v65-chairman-native-company-ux-architecture.md](2026-12-06-v65-chairman-native-company-ux-architecture.md) | V6.5 终极打磨版架构研究：三轮自我审计纠偏、四条铁血体验公理、6 态全生命周期范式（含 Day 0、互斥丝带、原生 `subagentchat` 推门、双闸分治决策桌、缺料与异常恢复、阅卷溯源与诚实角色闸立规矩）、零造假源码映射、Layer 0 净化基线、DSH 原生视觉规范与 7 条 Owner 拍板 | 2026-12-06 |
| [prototype-chairman-ui.html](prototype-chairman-ui.html) | V6.5 终极交互式高保真原型（100% 对齐 `design-platform.css` 浅/深双主题、零 Emoji、7 大全生命周期场景、右栏显隐互斥丝带、原生 DockKit `subagentchat` 可直聊/只读推门、双闸决策桌最小化折叠、缺料/超时异常恢复、数字溯源与 Q4 角色闸对比 + X-Ray 透视镜） | 2026-12-06 |
