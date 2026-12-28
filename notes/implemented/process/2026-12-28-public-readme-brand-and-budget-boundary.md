# Agent Note: 仓根 README 移出字节预算并统一梦之队品牌标识与开源门面

Status: implemented

> Owns: `packages/company-pack/icon.svg`
> Pin: `tests/repo/pack/pack-metadata.spec.ts`
> Supersedes: 无

> （2026-12-28）；关联已结问题卡 = `settled_issue: 2026-12-28-public-readme-and-brand-showcase`；现行导航 = [docs/README.md](../../../docs/README.md)。

## 问题

仓根 [README.md](../../../README.md) 原受 `checks/gates/doc-budget.ts` 的 `7,680B` 上限与 20% 反向棘轮约束（余量仅数十字节），实质停留在紧凑的维护者说明形态，无法承载对外发行版的明暗 Hero、实景截图、`Why` 对比表、协作流转图与诚实已知边界。同时存在三处门面欠账：① 包图标 [packages/company-pack/icon.svg](../../../packages/company-pack/icon.svg) 与 `market-index.json` 仍使用旧版蓝底「1 圆点 + 3 竖条」，与客户端 [Brand.tsx](../../../packages/company-pack/src/client/ui/Brand.tsx) 的六边形中枢徽标分裂；② `docs/assets/` 内两张旧截图暴露上游鲸鱼与旧右栏菜单；③ 仓根缺少 MIT `LICENSE`，GitHub 仓库主页无法自动识别许可。

## 决定

1. **预算分层划界（D3）**：将仓根 `README.md` 从 `DOC_BYTE_BUDGETS` 移出，因为仓根 `README.md` 面向 GitHub 人类访客、从不注入 Agent 上下文；`AGENTS.md`、`docs/**`、`.agents/skills/` 与 `packages/company-pack/README.md` 等内部/注入面继续严守 UTF-8 字节预算。`README.md` 的存在性与事实一致性改由 `readme-manual-commands`、`release-ready`、`dev-product-parity`、`nav-count-claims`、`command-refs`、`md-links` 与 `bare-path` 七项门禁共同兜底。
2. **语言与资产落点从简（D1/D2）**：仓根 `README.md` 保持纯中文单语（随 tarball 分发给英文消费者的 [packages/company-pack/README.shipped.md](../../../packages/company-pack/README.shipped.md) 已为英文，UI 已内置中英双语），避免双份门面同步漂移；视觉资产直接复用既有 `docs/assets/` 并清除两张过时旧图，不新建仓根 `assets/` 目录。
3. **品牌母题与开源标配同轮统一（D4）**：以 [Brand.tsx](../../../packages/company-pack/src/client/ui/Brand.tsx) 的六边形中枢 + 中心圆点 + 三射线几何母题统一 [packages/company-pack/icon.svg](../../../packages/company-pack/icon.svg)，刷新 `market-index.json` 内联 base64 图标，派生明暗自适应 Hero SVG 横幅并基于隔离 Chromium 实拍 HQ/作战室/档案室/底牌规矩实景图；在仓根补齐 MIT [LICENSE](../../../LICENSE) 并登记进 `tools/lib/core/asset-lanes.ts` 的 `SURFACE_RULES`（`coveredBy: ['verify']`）。
4. **门面结构**：采用「发行版门面为骨 + 叙事对比与诚实边界为魂 + 版本前置与重启硬刷新防坑」的 9 段结构，源码开发 commands 折叠后置；未发布期如实说明 tarball 手动分发，不写空头公共源或市场索引引导。

## 备选方案

- **上调 `README.md` 在 `DOC_BYTE_BUDGETS` 中的上限（例如 `14 KiB`）并保留 20% 反向棘轮**：虽可维持统一字节表形式，但门面页含 `<picture>` 标签、徽章 URL、Mermaid 与表格，每次微调文案或增减截图都会反复触发上限或空置反向棘轮；把预算收束在真正进入 Agent 上下文或治理规范的文档上，减少了无收益的调额噪声。
- **维护中英双文件（`README.md` + `README.en.md`）**：更利于海外星标，但当前尚未发布至公共 npm registry，双文件会把每次安装步骤或边界更新的同步成本翻倍；待公开发布且出现英文社区需求时再增补。
- **新建仓根 `assets/` 目录**：更贴合部分外部发行版目录习惯，但本仓 `layout-block` 将根部目录视作闭集，新建顶层目录须改动 `AGENTS.md`（余量紧）、`docs/contracts/repo-hygiene.md` 与 `SURFACE_RULES`，而复用既有 `docs/assets/` 对 GitHub 渲染零差别、结构零扩张。
- **仅改 README 与截图、暂不动 `icon.svg` 与 `market-index.json`**：虽能跳过包源指纹与 `_dist/` 刷新，但用户在「GitHub 门面 → Plugins 安装列表 → 应用内侧栏」路径上仍会撞见两套完全不同的徽标，故同轮统一并在 `0.15.0` 原位刷新产物。

## 后果

- **买到**：对外门面、包图标、市场内联图标与应用内侧栏品牌完全同源；仓库根具备 GitHub 可识别的 MIT `LICENSE`；`README.md` 迭代不再受无意义的反向字节棘轮干扰；真实界面图覆盖 HQ 高管班子、作战室、决策与成品及底牌与规矩。
- **付出与边界**：包内 `icon.svg` 改动会影响包源指纹，须同轮重生成 `market-index.json` 与 `_dist/` 安装手册；`preview-warroom.png` 使用隔离演示会话夹具呈现语义芯片、协作收单卡与作战室草稿，非真大模型在线长会话截图。
- **延后项（D5）**：DSH 官方插件详情页所需的固定 `640×300` 文字转路径配图（`preview.svg` / `preview.zh.svg`）本轮不做，留待正式发布至公共 npm 与市场索引前再立项。

## 验证

- `pnpm verify`：`surface-coverage`（漏登根 `LICENSE` 即红）、`doc-budget`（内部文档超限仍红；空置 >20% 自 2026-12-28 起 WARN；根 `README.md` 不再误拦）、`release-ready`（偏离 `engines.dsh` 或恢复旧 Plugins 页验装文案即红）、`dist-manual` / `readme-manual-commands`（写出手册未收录的 `dsh` 命令即红）、`dev-product-parity`（写入退役词或未发布市场索引名即红）、`nav-count-claims`（写入页签/preset/篇数计数短语即红）、`command-refs`（写出裸 `pnpm setup` 即红）、`md-links` / `bare-path`（坏链或死路径即红）。
- `pnpm exec vitest run tests/repo/pack/pack-metadata.spec.ts tests/tools/deploy-assets.spec.ts tests/repo/budget/asset-lanes.spec.ts`：守卫 `icon.svg` 合法且未超限、`README.md` 保留 `./tools/deploy/README.md` 以及 `LICENSE` 的 `SURFACE_RULES` 登记。
- `pnpm exec tsx tools/release/market-index.ts --check`：守卫 `market-index.json` 与新 `icon.svg` 内联图标及版本一致。
- `pnpm notes:audit --strict`：守卫本 Note 三边格式、无收据污染且具备活 `docs/` 入链。
