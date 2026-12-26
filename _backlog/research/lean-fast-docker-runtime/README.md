---
status: 调研中
opened: 2026-12-26
---

# 又小又快的多角色 Docker 模拟环境：生产等价瘦身与快启方案

> 问题：在保留「一角一独立 Node 容器 + Hub + 独立卷 + 沙箱 + Web UI」完整实施保真度的前提下，如何把当前 4.86 GB 的多角色 Docker 镜像与分钟级冷构建压缩为**又小（目标 ≤ 1–1.5 GB）又快（秒级增量/启停）**的环境，使其足以高保真模拟绝大多数真实实施与交付场景？
> 消费者：用户 2026-12-26 显性委托（见当前两阶段瘦身基线 [S4-local 多席位栈 CLI 与两阶段瘦身运行时 Note](../../../notes/implemented/architecture/2026-12-26-multi-role-docker-stack-cli-and-slim-runtime.md)）
> 产出的卡：—

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-26-baseline-and-research-questions.md](2026-12-26-baseline-and-research-questions.md) | 实测体积账本（6.13 GB → 4.86 GB）、剩余 4.2 GB 拆解、候选瘦身/提速路线与待验证问题清单 | 2026-12-26 |
