---
status: 已定性
opened: 2026-12-26
---

# `tools/sim/` 模拟矩阵扩展占位与 GitHub 云端资源利用调研

> 问题：除本地 Docker 单机多容器栈外，`tools/sim/` 还应规划哪些模拟域与运行载体（含显式「暂不支持」占位边界），以及本仓作为 GitHub Public 仓库可合法、低摩擦借用哪些 GitHub 云端虚机与生态资源辅助模拟验证？
> 消费者：用户 2026-12-26 显性探索委托（服务 [`tools/sim/README.md`](../../../../tools/sim/README.md) 模拟专区演进与云端仿真选型；已落地至 [sim 注册表与 L2 工作流 Note](../../../../notes/implemented/architecture/2026-12-26-sim-registry-and-cloud-l2-workflow.md)）
> 产出的卡：—（按用户 2026-12-26 Owner 授权直接落地阶段 1，决定沉淀至 [sim 注册表与 L2 工作流 Note](../../../../notes/implemented/architecture/2026-12-26-sim-registry-and-cloud-l2-workflow.md)）
> 结论：Owner 裁定分三步推进——① 占位采用 **P1 双面互锁**（`tools/sim/README.md` 两轴占位表 + `deploy-sim.ts` 单源 `SIM_TARGETS` `--target` fail-fast + doc-as-test 单测，不建空脚本）；② 新建独立 L2 工作流 `.github/workflows/sim-deploy.yml`（窄 `paths` + 周频 + 手动），在免费 `ubuntu-latest` 跑全套 keyless 7 容器模拟与 `inspect.ts` 摘要，配 **GHCR 专用滚动 tag 缓存**（不挤占 10 GB `actions/cache`、不对外发业务镜像）与周频原生 `ubuntu-24.04-arm`（零 QEMU）；③ 后续优先序为 `multi-browser`（补多人 UX）→ `windows-latest` 轻量路径子集，而 Codespaces / `network-chaos` / `local-vm` / `cloud-ssh` / `k8s` 均保持显式占位。
> 归档：2026-12-26

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-26-sim-targets-and-github-resources.md](2026-12-26-sim-targets-and-github-resources.md) | `tools/sim/` 模拟域与运行载体占位矩阵、GitHub Public 仓库可用虚机/生态资源实证评估、现有脚本上云代码级审计与安全红线 | 2026-12-26 |
| [2026-12-26-owner-judgment-and-best-practices.md](2026-12-26-owner-judgment-and-best-practices.md) | 2025–2026 业界 Best Practice（GHCR vs GHA 缓存、原生 ARM64、Compose+Playwright、Codespaces DooD）与 Owner 最终裁决及阶段 1 切片 | 2026-12-26 |
