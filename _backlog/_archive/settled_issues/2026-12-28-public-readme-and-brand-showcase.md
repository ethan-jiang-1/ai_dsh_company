---
status: 已结
opened: 2026-12-28
---

# 推敲：对外发布级根部 README、品牌识别统一与开源门面重塑

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立只读盲审，BLOCKER=0；MAJOR 已修并重拍复检）
>
> **结论/去向**：note — [2026-12-28-public-readme-brand-and-budget-boundary.md](../../../notes/implemented/process/2026-12-28-public-readme-brand-and-budget-boundary.md)

**问题与期望结果：** 当前仓根 [README.md](../../../README.md) 仅 90 行（`7,644 / 7,680B`），仍停留在早期维护说明形态，2026-11-08 拍摄的两张截图严重过时且暴露旧鲸鱼徽标与未净化菜单；包内 `icon.svg` 与客户端六边形中枢徽标分裂，仓根缺 `LICENSE`。期望参考五类开源 README 风格基准与 `vendor/dsh` 上游规范，完成本仓品牌识别统一、视觉资产重拍与对外发布级根部 `README.md` 重塑，并守住全部机械门禁。
**当前情况：** 2026-12-28 维护者拍板采纳 Owner 推荐方案（D1 纯中文 `README.md` / D2 复用 `docs/assets/` 并清除旧图 / D3 移出 `DOC_BYTE_BUDGETS` 并立 Note / D4 同轮统一六边形 `icon.svg`、刷新 `market-index.json`、明暗 Hero 与仓根 MIT `LICENSE`、原位刷新 `0.15.0` `_dist/` / D5 延后 `640×300` 插件详情页配图）并指令立即落地收尾；S1–S4 实现已完成，正在跑全量验证与独立只读盲审。
**未决问题：** 无（D1–D5 已全部拍板；D5 按定案延后至公开发布前另立）。
**下一步：** 完成 `_dist/` 刷新、全量门禁/测试、独立只读盲审（`policy §P5`）后同批归档本卡与研究题目录。

## 外部结果三要素

- **触发**：仓库准备以开源 DSH 插件发行版形态对外展示，原根部 `README.md` 停留在旧截图与紧凑说明阶段，品牌徽标双轨分裂、仓根缺 `LICENSE`，且受限于 `7,680B` 预算无法承载完整门面。
- **用户得到**：一份达到 DSH 生态标杆水准的对外根部 `README.md`（明暗自适应 Hero 横幅、最新脱敏 HQ/作战室/档案室实景图、`Why` 六维对比表、六高管编队与四通道原生协作流转图、诚实安装步骤与已知边界、折叠源码开发与文档地图）、统一的六边形中枢 `icon.svg`（同步市场索引内联图标），以及仓根 MIT `LICENSE`。
- **完成条件**：D1–D5 定案并落地，新视觉资产单文件均 `< 1 MiB`（PNG 目标 `≤ 300 KiB`）且经真机 `read_file` 人工目检无遮挡/裁切/旧图标泄漏，12 项机械约束与 `pnpm verify`、`pnpm test`、`market-index` 校验全绿，经 `policy §P5` 独立只读盲审 0 Blocker 与人类视觉文案走查通过，刷新 `_dist/安装手册.md` 并同变更归档。

## 范围与排除项

- **范围内**：根部 `README.md` 重写；视觉资产（明暗 Hero SVG + `ui-scene.entry.ts` 隔离脱敏重拍）；品牌徽标统一（按 D4）；仓根 MIT `LICENSE` 及对应 `SURFACE_RULES` 登记；`doc-budget` 策略调整（按 D3）；`market-index.json` 与 `_dist/安装手册.md` 同代刷新（按 D4）；对应 `implemented` Note 落盘。
- **明确排除**：
  - 严格零改动 `vendor/dsh/`（遵守 [docs/policy.md §P0](../../../docs/policy.md)）；
  - 不修改 npm 包名 `dsh-company-pack` 与仓库 slug `ai_dsh_company`；
  - 未发布期不虚构公共 npm 安装命令，不在面向用户文档引导添加未托管市场索引（守 `dev-product-parity`）；
  - 本轮默认不做 DSH 插件详情页官方 `640×300` 文字转路径配图（`preview.{zh.,}svg`，见 D5）；
  - 本卡不新增或搬动公司业务内容（角色/方法/模板/政策），故不触发 `content-charter.md` 四问抽象度评估。

## 调研依据

| 材料 | 作用 |
|---|---|
| [研究题名页](../research/public-readme-and-brand-showcase/README.md) | 调研问题、结论与双向回溯入口（`已定性`） |
| [风格基准与上游共性规范](../research/public-readme-and-brand-showcase/2026-12-28-dsh-readme-styles-and-upstream-conventions.md) | 五类开源 README 风格（A–E）对照、选型树与 `vendor/dsh` 7 条共性底线 |
| [本仓门面与品牌差距审计](../research/public-readme-and-brand-showcase/2026-12-28-company-pack-storefront-gap-audit.md) | 6 项实查差距、`ui-scene` 抓图杠杆与四份对外文档分工矩阵 |
| [12 项机械门禁约束与设计决策](../research/public-readme-and-brand-showcase/2026-12-28-repo-gates-and-design-options.md) | 逐条门禁/单测避坑指南、手册安全 `dsh` 命令清单与 D1–D5 决策表 |

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 已核 [docs/AGENTS.md](../../../docs/AGENTS.md)（一层一个家、UTF-8 字节预算与反正文墙）、[docs/policy.md](../../../docs/policy.md)（§P0 vendor 只读、§P2 门禁封顶 `58` 不加第 59 道门、§P5 独立只读盲审、§P7 新根目录先商定）、[docs/contracts/release.md](../../../docs/contracts/release.md)、[docs/contracts/repo-hygiene.md](../../../docs/contracts/repo-hygiene.md) 与 [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)。
  - 已跑 `pnpm notes:for` 核对 `README.md`、[Brand.tsx](../../../packages/company-pack/src/client/ui/Brand.tsx)（核心主 owner = [hero-headline-brand-customization](../../../notes/implemented/feature/2026-12-03-hero-headline-brand-customization.md)）与 [doc-budget.ts](../../../checks/gates/doc-budget.ts)（核心主 owner = [doc-budget-caps-and-handoff-green](../../../notes/implemented/process/2026-12-12-doc-budget-caps-and-handoff-green.md)、[dev-skill-byte-budget](../../../notes/implemented/process/2026-12-07-dev-skill-byte-budget.md)）。
  - 已扫 `notes/rejected/` 全树（7 篇）与 [triggers.md](../../triggers.md)：无与本次开源门面改造冲突的否决路线或已触发重启项（尤其注意遵守 [2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md](../../../notes/rejected/process/2026-12-27-mechanical-comment-stripping-shadow-budgets-and-debate-proof.md)，不新建影子预算或重复台账）。
- **12 项机械门禁约束速览**：完整逐项明细与避坑清单见 [研究材料 3](../research/public-readme-and-brand-showcase/2026-12-28-repo-gates-and-design-options.md)（涵盖 `doc-budget`、`layout-block`、`surface-coverage`、`release-ready`、`dist-manual`/`readme-manual-commands`、`dev-product-parity`、`nav-count-claims`、`command-refs`、`md-links`/`bare-path`、`deploy-assets.spec.ts`、`tracked-file-size`/`tracked-portability`/`pack-metadata.spec.ts` 与 `dist-freshness`/`market-index`）。
- **本仓现状盘点（6 项实查事实摘要）**：
  1. 徽标双轨分裂：客户端 [Brand.tsx](../../../packages/company-pack/src/client/ui/Brand.tsx) 为六边形中枢 + 中心圆点 + 三射线，[icon.svg](../../../packages/company-pack/icon.svg) 与 `market-index.json` 仍为蓝底「1 圆点 + 3 竖条」；
  2. 两张旧截图（2026-11-08）过时：暴露上游鲸鱼、`Into the Unknown Preview`、旧左栏菜单与旧右栏列表，零总部 HQ / 作战室 / 档案室展示；
  3. 首屏缺明暗 Hero Banner、高信号徽章行、锚点导航与非官方社区独立声明；
  4. 差异化未充分外显（缺 `Why` 对比表、四通道原生编排流转图、MRD→PRD 可追溯检核与 HQ/培养说明）；
  5. 仓根缺 MIT `LICENSE`（仅包内有），已知边界分散在包内文档；
  6. `README.md` 字节预算已用 `7,644 / 7,680B`（仅余 `36B`），且 `0.15.0` 仍处未发布期（`market-index.staged.json` 在场）。

### 待人类维护者拍板的 5 项决策（D1–D5）

| 编号 | 决策项 | 推荐方案（回复「按推荐」即采纳） | 备选方案 | 主要影响面 |
|---|---|---|---|---|
| **D1** | 语言策略 | 纯中文 `README.md`（不设英文副页） | 中英双文件互链（`README.md` + `README.en.md` 或 `README.zh.md`） | 双份维护成本与 `SURFACE_RULES` |
| **D2** | 视觉资产落点 | 复用既有 `docs/assets/`（零新根目录） | 新建仓根 `assets/` 目录 | `AGENTS.md`（余 `214B`）、`repo-hygiene.md`、`layout-block`、`SURFACE_RULES` |
| **D3** | `README.md` 预算策略 | 选项 A：移出 `DOC_BYTE_BUDGETS`（区分对外门面与 Agent 注入文档） | 选项 B：上调上限（如 `13,312B–14,336B`，保留 20% 棘轮） | `checks/gates/doc-budget.ts` + Note 论证 |
| **D4** | 品牌统一与开源标配 | 同轮统一 `icon.svg`（六边形中枢）+ 刷新 `market-index.json` + 明暗 Hero + 根 `LICENSE` | 仅改 README 与截图，暂不动 `icon.svg` 与 `market-index.json` | 包源指纹、`_dist/` 手册与 manifest 刷新 |
| **D5** | 插件详情页 `640×300` 配图 | 不纳入本轮，留待公开发布前另立 | 本轮一并制作 `preview.{zh.,}svg`（文字转路径） | 额外美术开销与包体积 |

## 方案与取舍（推荐方案草案）

### 1. 风格选型：风格 A 为骨 + 风格 C 为魂 + 风格 B 补安装防坑

- 用 **风格 A** 的居中明暗 Hero + 实景工作面 + 折叠源码开发立住成熟桌面发行版气质；
- 用 **风格 C** 的 6 维 `Why` 对比表 + 原生协作流转图 + 诚实已知边界讲清护城河与取舍；
- 用 **风格 B** 的版本门槛前置、`Enable now` 硬要求、重启/硬刷新提醒与装好三标志减少真实安装踩坑。

### 2. 品牌与视觉识别统一（三层解耦 + 单一母题）

- **对外展示名**：「梦之队 / DSH 梦之队」（英文 `Dream Team / DSH Dream Team`，支持通过 `.dsh-company/kb/company.md` 的 `productName` 按公司定制）；
- **npm 包名**：保持 `dsh-company-pack` 不变；
- **仓库 slug**：保持 `ai_dsh_company` 不变；
- **几何母题单一真源**：以 [Brand.tsx](../../../packages/company-pack/src/client/ui/Brand.tsx) 的**六边形中枢 + 中心圆点 + 三射线**为唯一母题，同步更新 [icon.svg](../../../packages/company-pack/icon.svg)（纯几何 SVG、`< 1 KiB`）并由脚本刷新 `market-index.json` 内联 base64 图标，派生明暗双态 Hero Banner（拟建于 `docs/assets/`：亮色 `hero-light.svg` / 暗色 `hero-dark.svg`）。

### 3. 根部 `README.md` 9 段内容架构草案

1. **居中 Hero 首屏**：明暗自适应 SVG Banner + 一句话定位 + 4 枚高信号徽章（DSH `>=0.3.0-rc.4 <0.4.0-0` / 版本 `0.15.0` / CI / MIT `LICENSE`）+ 页内锚点导航 + 非官方社区独立声明（Overlay, not a fork）；
2. **界面预览（30 秒看懂）**：明暗自适应主界面/总部 HQ 图 + 3 张核心场景脱敏实拍图（梦之队总部 HQ 四空间 / 作战室本案现场与高管协作 / 档案室动议卷宗与高管班子培养），全部经 `ui-scene.entry.ts --isolated --seeded` 实拍并逐张目检，替换 2026-11-08 过时旧图；
3. **为什么是它？（6 维对比表）**：横向对比「普通云端 AI 聊天 vs 默认编程向 DSH vs 梦之队虚拟公司」；
4. **六高管编队与四通道原生协作**：紧凑 Mermaid 流转图 + 六高管职责与 veto 边界表 + support 与质量环说明（表述严格避开 `nav-count-claims` 正则）；
5. **核心体验亮点（4 块去内部黑话）**：总部 HQ 四空间 / 可追溯 MRD→StRS→PRD 与检核 / 质量环与分歧保留 / 底牌可配与可撤回培养回路；
6. **快速安装与第一次经营**：前置窗口（`>=0.3.0-rc.4 <0.4.0-0`、Node `^24.22.3 || >=26.13.1`、pnpm）→ 应用内 Plugins 页默认路径（含 `Enable now`、重启与 `Cmd/Ctrl + Shift + R` 硬刷新提醒）→ 装好的标志（明确区分重启前开关与重启后品牌/CEO/右栏公司页签）→ 仅 `dsh web` 的 CLI 路径（所有 `dsh` 命令精确复用 `_dist/安装手册.md` 清单）→ 首次动议 6 步体验；
7. **定制你的公司与多角色 Docker 栈**：精简 `.dsh-company/kb/company.md` 示例 + 保留 `./tools/deploy/README.md` 链接；
8. **数据落点、隐私与诚实已知边界**：`<workspace>/.dsh-company/` 与 `$DSH_HOME` 分界、卸载保数据、Web-only 组合、`ui-plugin-manager` 重启后精简隐藏、`bundle.json` 非防篡改边界、未发布期说明；
9. **源码开发、文档地图、致谢与 MIT License**：`<details>` 折叠源码构建与验证命令（`pnpm run setup` / `pnpm verify` / `pnpm test`），文档地图链接 `AGENTS.md`、`docs/README.md`、`docs/architecture.md`、`notes/README.md`、`packages/company-pack/README.md`、`_dist/安装手册.md`，致谢 DeepSeek Harness 并链接仓根 `LICENSE`。

> 撰写硬红线：避开 `nav-count-claims`（禁写具体页签/preset/篇数数字短语）、避开 `dev-product-parity` 退役词与市场索引文件名、保留精确 `engines.dsh` 与 `./tools/deploy/README.md`、每条 `dsh` 命令原样来自 `_dist/安装手册.md`。

### 4. 四份对外文档分工

见 [差距审计材料第三节](../research/public-readme-and-brand-showcase/2026-12-28-company-pack-storefront-gap-audit.md)：仓根 `README.md` 负责品牌门面与快速上手；`packages/company-pack/README.md` 负责包级技术契约；`packages/company-pack/README.shipped.md` 负责随 tarball 英文自闭说明；`_dist/安装手册.md` 由脚本生成作为完整安装与排查权威。

### 5. 建议实施切片（待授权后执行）

| 切片 | 目标 | 主要改动面 |
|---|---|---|
| **S1** | 基座、预算策略、根 `LICENSE`、`SURFACE_RULES` 与 `icon.svg` 六边形母题统一 | `LICENSE`、`tools/lib/core/asset-lanes.ts`、`checks/gates/doc-budget.ts`、`packages/company-pack/icon.svg` |
| **S2** | 产出明暗 Hero Banner SVG 与 `ui-scene.entry.ts --isolated --seeded` 脱敏实景 PNG 并逐张目检 | `docs/assets/`（按 D2 确认；目标 PNG `≤ 300 KiB`） |
| **S3** | 重写根部 `README.md`（落地 9 段骨架并逐项核对 12 项门禁约束） | `README.md` |
| **S4** | 刷新 `market-index.json` 与 `_dist/安装手册.md`，全量校验、落盘 Note、`policy §P5` 独立只读盲审与同变更归档 | `market-index.json`、`_dist/`、`notes/implemented/`、`_backlog/` |

## 事实与读者

- **事实（新增/修改）**：本轮仅新增调研与推敲卡，不改现行系统事实；落地时将变更仓根 `LICENSE`、`icon.svg`、根部 `README.md`、`docs/assets/` 截图、`doc-budget` 策略及 `SURFACE_RULES`。
- **唯一入口**：本卡 + [研究题名页](../research/public-readme-and-brand-showcase/README.md)（落地后对外唯一门面 = 仓根 `README.md`）。
- **读载体 / 写载体**：维护者与外部访客读 `README.md` 与 `docs/assets/`；实施时由维护者/agent 写入仓根、包图标、门禁配置及生成式产物。
- **环境坏法**：本任务重点关注**来源与内容漂移**（截图停留在旧版本界面、未发布期误写公开安装源、图标两套打架）以及**门禁与生命周期耦合**（改 `icon.svg` 须同代刷新 `market-index.json` 与 `_dist/`）。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm verify` | 58/58 门禁全绿（含 `doc-budget`、`layout-block`、`surface-coverage`、`release-ready`、`dist-manual`/`readme-manual-commands`、`dev-product-parity`、`nav-count-claims`、`command-refs`、`md-links`、`bare-path`、`tracked-file-size`、`tracked-portability`、`vendor-clean`） | 任一门禁报红（如漏登 `LICENSE`、误写退役词或自造 `dsh` 命令、超单文件上限）即红 |
| `pnpm exec vitest run tests/repo/pack/pack-metadata.spec.ts tests/tools/deploy-assets.spec.ts tests/repo/budget/asset-lanes.spec.ts` | `icon.svg` 为合法 SVG 且 `≤ 256 KiB`（内联市场图标 `≤ 32 KiB`）；根 `README.md` 保留 `./tools/deploy/README.md`；`SURFACE_RULES` 登记完整一致 | 图标非法/超限、漏 `./tools/deploy/README.md` 链接或规则失配即红 |
| `pnpm exec tsx tools/release/market-index.ts --check` | 市场索引格式与内联图标同 `packages/company-pack/icon.svg` 及版本 `0.15.0` 一致 | 改 `icon.svg` 后漏刷新 `market-index.json` 即红 |
| `pnpm release:check --allow-pre-publish-index` | 提交/刷新后 `_dist/安装手册.md` 与当前包源指纹同代（注：须在 `release:prepare` 与 `release:stamp` 后对干净树验真） | 包内 `icon.svg` 变更后未重导 `_dist` 导致指纹不匹配即红 |
| `pnpm test` | 全量 keyless 回归通过（`assert` 零回归） | 任一仓库合同、预算或资产单测失败即红 |
| `git -C vendor/dsh status --porcelain` + 视觉目检 | `vendor/dsh` 输出严格为空；全部新截图 PNG 单文件 `< 1 MiB`（目标 `≤ 300 KiB`）且经 `read_file` 逐张目检无旧鲸鱼/旧菜单/裁切/敏感 token 泄漏 | `vendor/dsh` 有改动、图像含脏串或超体积即红 |

## 落地证据

- 改了哪些系统面（路径）：
  - `LICENSE`、`tools/lib/core/asset-lanes.ts`、`tests/repo/budget/asset-lanes.spec.ts`
  - `checks/gates/doc-budget.ts`、`packages/company-pack/icon.svg`、`market-index.json`
  - `docs/assets/hero-light.svg`、`docs/assets/hero-dark.svg`、`docs/assets/preview-hq-light.png`、`docs/assets/preview-hq-dark.png`、`docs/assets/preview-warroom.png`、`docs/assets/preview-archive.png`、`docs/assets/preview-governance.png`（删除旧 2026-11-08 截图）
  - `README.md`、`docs/README.md`、`_dist/安装手册.md`
  - `notes/implemented/process/2026-12-28-public-readme-brand-and-budget-boundary.md`
- 实跑命令与结果：待下方 S4 验证链实跑后以最终盲审及归档回执为准（执行 `pnpm release:prepare -- --force --allow-dirty`、`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test:checks`、`pnpm notes:audit --strict`、`pnpm exec tsx tools/release/market-index.ts --check` 与资产/发布相关单测）。

## 关闭条件

- 维护者拍板 D1–D5 并授权实施 → 本卡翻 `待落地` 并补齐 `去向`（预计 `note`）；
- S1–S4 落地完毕且上方验收标准全部实跑通过 → 人类完成最终视觉与文案走查 → `policy §P5` 独立只读子代理盲审 `BLOCKER=0` → 在干净工作树按发布管线刷新 `_dist/安装手册.md` → 补齐 `## 落地证据`、确定 `去向` 链接与 `审查：` 行，同变更 `git mv` 本卡至 `_backlog/_archive/settled_issues/` 并随迁研究题目录至 `_backlog/_archive/research/`。
