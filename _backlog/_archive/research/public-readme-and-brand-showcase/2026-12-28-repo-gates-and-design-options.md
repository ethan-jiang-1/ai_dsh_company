---
topic: 门面改造相关的 12 项机械门禁约束与 5 项设计决策
intent: 逐条梳理改动根部 README、视觉资产、LICENSE 与 icon.svg 时必过的 12 项仓内门禁/测试约束，并整理 5 项待维护者拍板的设计决策（D1–D5）。
---

# 门面改造相关的 12 项机械门禁约束与 5 项设计决策

## 一、本仓 12 项机械门禁与测试约束全表

改动仓根 `README.md`、视觉资产、仓根 `LICENSE` 或 `packages/company-pack/icon.svg` 前，必须同时满足以下机械约束：

| # | 门禁 / 测试文件 | 硬约束内容 | 改造踩坑点与避坑做法 |
|---|---|---|---|
| 1 | [doc-budget.ts](../../../../checks/gates/doc-budget.ts) | `README.md` 现上限 `7,680B`（实测 `7,644B`），含 `20%` 反向棘轮；`AGENTS.md` 现上限 `8,192B`（实测 `7,978B`，仅余 `214B`） | 不先调整 `DOC_BYTE_BUDGETS` 几乎一字都加不了；若同时改 `AGENTS.md`，须严控在 `214B` 余量内 |
| 2 | [layout-block.ts](../../../../checks/gates/layout-block.ts) + [policy.md](../../../../docs/policy.md) | 双向根部目录准入清单直接从 `AGENTS.md` 的 `## 布局` 解析；新增进 git 的顶层目录必须先商定并登记 | 若新建仓根 `assets/` 需同时改 `AGENTS.md` 与 `repo-hygiene.md`；**复用既有 `docs/assets/` 则零新顶层目录** |
| 3 | [surface-coverage.ts](../../../../checks/gates/surface-coverage.ts) + [asset-lanes.ts](../../../../tools/lib/core/asset-lanes.ts) | 全集 tracked 路径必须命中 `SURFACE_RULES`（asset 或 coveredBy），且 coveredBy 非无条件步骤须被 `planPrePush` 真实触发 | **新增仓根 `LICENSE`、英文 README 或新顶层目录时，必须同步登记 `SURFACE_RULES`（`coveredBy: ['verify']`），否则 `verify` 直接红** |
| 4 | [release-ready.ts](../../../../checks/gates/release-ready.ts) | 根 `README.md` 须含精确 `engines.dsh`（`>=0.3.0-rc.4 <0.4.0-0`）；`ui-plugin-manager: disabled` 时禁将重启后 Plugins 页写成装好标志 | 重写首屏与验证段时必须保留精确 `>=0.3.0-rc.4 <0.4.0-0`，且明确区分「重启前开关启用」与「重启后品牌/CEO/右栏页签」 |
| 5 | [dist-manual.ts](../../../../checks/gates/dist-manual.ts) | `readme-manual-commands`：根 `README.md` 至少含一条 `dsh` 命令，且所有围栏/行内反引号内的 `dsh ...` 命令必须原样存在于 [\_dist/安装手册.md](../../../../_dist/安装手册.md) | 写 `dsh` 命令只能取自手册已有集合（见下方安全清单），避免自造命令名导致 `verify` 红 |
| 6 | [dev-product-parity.ts](../../../../checks/gates/dev-product-parity.ts) | `market-index.staged.json` 在场时，面向用户文档禁出现 `market-index.json` / `index.json` / `Add index source`；根 `README.md` 禁出现退役词正则（`插件即产品\|产品形状\|产品安装\|产品入口\|产品 home\|产品文件\|产品承诺`） | **切勿在根 `README.md` 提及未发布的市场索引文件名，也不要写出「产品入口」「产品安装」等退役词** |
| 7 | [nav-count-claims.ts](../../../../checks/gates/nav-count-claims.ts) | 根 `README.md` 禁出现页签计数（如「两/2个页签」）、preset 计数（如「6个公司角色」「5个support preset」）、文档篇数括号计数与已证伪断言（`company profile 已退役` / `CompanyView.tsx 未注册`） | 用「六位高管（CEO / VP-Eng / VP-Sales / COO / CFO / CMO）」「作战室 / 档案室」「清单 = 注册面 / `presets/` 目录」等安全表述，避开正则触发 |
| 8 | [command-refs.ts](../../../../checks/gates/command-refs.ts) | 活跃文档反引号/代码围栏里的 `pnpm <script>` 须在根 `package.json` 存在；与 pnpm 内建撞名者必须写 `pnpm run setup` | 折叠的源码开发段禁止写裸 `pnpm setup` 或编造不存在的脚本名 |
| 9 | [md-links.ts](../../../../checks/gates/md-links.ts) + [bare-path.ts](../../../../checks/gates/bare-path.ts) | repo-closed 相对链接与锚点；禁链 gitignored 产物（如 `_dist/*.tgz` 或构建目录）；反引号内仓内裸路径必须真实存在 | 不链接未跟踪文件、本机路径或打包后的 tarball |
| 10 | [deploy-assets.spec.ts](../../../../tests/tools/deploy-assets.spec.ts) | 单测硬断言根 `README.md` 必须包含 `./tools/deploy/README.md` | 新版 README 务必保留指向 `./tools/deploy/README.md` 的链接 |
| 11 | [gitignore-shape.ts](../../../../checks/gates/gitignore-shape.ts) + [tracked-portability.ts](../../../../checks/gates/tracked-portability.ts) + [pack-metadata.spec.ts](../../../../tests/repo/pack/pack-metadata.spec.ts) | `tracked-file-size` 单文件硬上限 `2.00 MiB`（视觉资产建议 PNG `≤ 300 KiB` / `< 1 MiB`）；LF 行尾、零绝对 home 路径、大小写唯一；`icon.svg` 合法 SVG 且 `≤ 256 KiB`（市场内联图标另需 `≤ 32 KiB`） | 压缩全部新截图 PNG；SVG 保持精简纯几何无外链、无脚本 |
| 12 | [dist-freshness.ts](../../../../checks/gates/dist-freshness.ts) + [market-index.ts](../../../../tools/release/market-index.ts) | 改动 `packages/company-pack/icon.svg` 会改变包源指纹与内联图标，须重跑 `tools/release/market-index.ts --prepare` 与 `pnpm release:prepare`（强制重导可用 `-- --force`） | 若拍板统一 `icon.svg`，须在同批落地末尾刷新 `market-index.json` 与 `_dist/` 安装手册并核对同代 |

### `_dist/安装手册.md` 现行可用 `dsh` 命令安全清单（供门禁 #5 核对）

- `dsh --version`
- `dsh --profile company --from-default-profile web --dump-default-config`
- `dsh plugin --profile company add /path/to/dsh-company-pack-0.15.0.tgz`
- `dsh --profile company`
- `dsh --profile company --dump-config | grep -c company-pack`

> 注：撰写根 `README.md` 时，`dsh` 命令行（含行内反引号与代码围栏）必须精确命中手册里列出的命令；不要新增手册未收录的 `dsh` 子命令或参数变形。

## 二、5 项关键设计决策与备选比选（D1–D5）

以下 5 项涉及公开形态、门禁策略或包内字节变化，需人类维护者拍板后才进入实施：

| 编号 | 决策项 | 推荐方案 | 备选方案 | 主要权衡与影响面 |
|---|---|---|---|---|
| **D1** | **语言策略** | **纯中文 `README.md`**（不设英文副页） | 中英双文件互链（`README.md` + `README.en.md` 或 `README.zh.md`） | 本仓目标受众与既有手册/笔记均以中文为主，纯中文零双份漂移维护成本；双文件利于国际访客，但每次改稿需双语同步并登记 `SURFACE_RULES` |
| **D2** | **视觉资产落点** | **复用既有 `docs/assets/`** | 新建仓根 `assets/` 目录 | 复用 `docs/assets/` 零新顶层目录、零挤占 `AGENTS.md`（仅余 `214B`）、已被 `layout-block` / `SURFACE_RULES` / `doc-taxonomy` 原生接纳；新建仓根 `assets/` 更贴近外部发行版习惯，但须商定新根目录并改 `AGENTS.md`、`repo-hygiene.md` 与 `asset-lanes.ts` |
| **D3** | **`README.md` 字节预算策略** | **选项 A：将根 `README.md` 移出 `DOC_BYTE_BUDGETS`**（立 implemented Note 论证） | **选项 B：上调 `DOC_BYTE_BUDGETS` 上限**（例如 `13,312B–14,336B`，保留 80%–100% 反向棘轮） | 选项 A 区分「对外 GitHub 门面」与「Agent 注入/治理文档」（后者继续严守预算），避免每次修文案都调上限；选项 B 延续统一防膨胀护栏，但易反复踩 `20%` 下限或超限 |
| **D4** | **品牌徽标统一与开源标配范围** | **同轮统一 `icon.svg`（改用 `Brand.tsx` 六边形中枢母题）+ 刷新 `market-index.json` + 派生明暗 Hero Banner + 仓根补齐 MIT `LICENSE`** | 仅重写 README 与重拍截图，暂不动包内 `icon.svg` 与 `market-index.json` | 同轮统一可彻底消除「插件列表 3 竖条 vs 客户端六边形」分裂，并让 GitHub 自动识别 MIT；代价是会变更包源指纹，须同轮刷新 `_dist/` 与 `market-index.json` |
| **D5** | **DSH 插件详情页官方 `640×300` 配图（`preview.{zh.,}svg`）** | **不纳入本轮**，留待正式发布至公共 npm / 市场前另立 | 本轮一并制作中英双语文字转路径 SVG | 该配图要求固定 32:15 画布、无 `<text>`（文字全转路径）、明暗双主题兼容且双图合计 `≤ 1 MiB`；未发布期收益低且会抬高包体积，留待发布前性价比更高 |
