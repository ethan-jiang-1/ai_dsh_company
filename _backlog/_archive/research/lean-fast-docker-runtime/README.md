---
status: 已定性
opened: 2026-12-26
---

# 又小又快的多角色 Docker 模拟环境：生产等价瘦身与快启方案

> 问题：在保留「一角一独立 Node 容器 + Hub + 独立卷 + 沙箱 + Web UI」完整实施保真度的前提下，如何把当前 4.86 GB 的多角色 Docker 镜像与分钟级冷构建压缩为**又小（目标 ≤ 1–1.5 GB）又快（秒级增量/启停）**的环境，使其足以高保真模拟绝大多数真实实施与交付场景？
> 消费者：用户 2026-12-26 显性委托（见当前两阶段瘦身基线 [S4-local 多席位栈 CLI 与两阶段瘦身运行时 Note](../../../../notes/implemented/architecture/2026-12-26-multi-role-docker-stack-cli-and-slim-runtime.md) 与落地 [瘦身运行时与模拟专区 Note](../../../../notes/implemented/architecture/2026-12-26-lean-docker-runtime-and-sim-zone.md)）
> 产出的卡：—（按用户 2026-12-26 授权直接落地 `R2 + R4` 并收口进 `tools/sim/deploy/`）
> 结论：选定 **R2（上游 `dsh-python-runtime-closure` `pnpm deploy --prod --legacy` 单份生产闭包 + 外部工作区软链物化）叠加 R4（节点入口直跑编译态 `bin.js` 去 `tsx` + 统一 `tools/sim/deploy/` 重型模拟专区）**——镜像由 `6.13 GB → 4.86 GB → 1.04 GB`（-83%），Hub + CEO 冒烟降至 `2.0 s`，4 容器 keyless 隔离/协作模拟 `3.9 s`（内存 ~747 MiB），含真模型跨容器委派（`--live-llm`）全套 5 套件 `11.0 s` 全绿；零外网依赖且 `vendor/dsh/` 零改动。
> 归档：2026-12-26

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-26-baseline-and-research-questions.md](2026-12-26-baseline-and-research-questions.md) | 实测体积账本（6.13 GB → 4.86 GB → 1.04 GB）、剩余 4.2 GB 拆解、R1–R4 路线对比与落地实证结论 | 2026-12-26 |
