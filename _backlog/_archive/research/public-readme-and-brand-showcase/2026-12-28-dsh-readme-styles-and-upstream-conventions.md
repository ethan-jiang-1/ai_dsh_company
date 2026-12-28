---
topic: DSH 插件对外根部 README 五类风格基准与上游共性规范
intent: 整理五类主流开源 README 风格对照、跨仓选型树与基于 vendor/dsh 钉位源码实核的 7 条生态共性底线，为梦之队门面选型提供可溯源依据。
---

# DSH 插件对外根部 README 五类风格基准与上游共性规范

## 一、来源与证据口径

- **外部五类风格样板**：参考自外部仓 `ai_dsh_assitant`（2026-12-27 调研归档快照），在本仓按实际定位独立重整理与核验；为遵守 repo-closed 与可移植性规范，本文不写本机绝对路径或越仓链接。
- **DSH 上游规范**：全部直接复核自本仓只读子模块 `vendor/dsh/`（钉位 `dsh-v0.3.0-rc.4` @ `22a53e17`），含 [vendor/dsh/README.md](../../../../vendor/dsh/README.md)、[publish.zh.md](../../../../vendor/dsh/docs/user/develop/basic/publish.zh.md)、[plugin-market.zh.md](../../../../vendor/dsh/docs/user/guide/plugin-market.zh.md) 与 [adding-a-plugin-preview.zh.md](../../../../vendor/dsh/docs/cookbook/adding-a-plugin-preview.zh.md)。
- **获取限制**：下列外部项目特征与样本表现基于 2026-12-27 调研快照，不代表实时星标数或最新 README 版本；落地时若需引用外部数据，应按当下事实重新核对。

## 二、五类风格横向对比表（A–E）

| 风格代号与定位 | 代表真实项目 | 第一屏抓手 | 视觉投入 | 适用仓库画像 | 核心优点 | 最大踩坑点 |
|---|---|---|---|---|---|---|
| **风格 A**：开源桌面产品 / DSH 发行版门面型 | `amplifthq/oh-my-dsh`、`CherryHQ/cherry-studio`、`lobehub/lobe-chat` | 居中宽幅明暗 Hero 横幅 + 一句话定位 + 首屏全景 UI 图 | 高（Hero + 多场景明暗截图） | 完整桌面体验、多插件 Bundle 发行版、重塑原生 UI 与侧栏 | 30 秒建立成熟产品信任感，源码开发后置不劝退终端用户 | 截图过重不压缩、空洞营销词替代真实能力与边界 |
| **风格 B**：DSH 工作台 / 能力增强插件直给型 | `omdsh-dev/DSH-better-sidebar`、`Anionex/dsh-vision-toolkit`、`songoao25/dsh-bottom-info-bar`、`dsh-market` | 兼容版本门槛 + 一行安装命令 + 局部或前后对照实拍图 | 中（1–3 张聚焦实拍图） | 面向已有 DSH 用户的局部增强插件、侧栏/工具/底栏扩展 | 阅读摩擦最低，安装转化快，硬刷新与配置路径直给 | 缺少「为什么需要它」的心智铺垫，容易把整套发行版压扁成功能列表 |
| **风格 C**：概念隐喻 + `Why` 叙事转化漏斗型 | `kenz1117/dsh-engram` | 概念隐喻头图 + `Why this one?` 对比表 + 机制流转图 + 诚实局限 | 中高（概念头图 + 流转图 + 标注 UI 图） | 引入新心智模型（多角色协同、隔离、长期记忆、质量环）并需说服专业读者 | 说服链严密，`Known Limitations` 显著提升工程师群体信任感 | 隐喻过度生造晦涩，或对比表失真拉踩、前后承诺自相矛盾 |
| **风格 D**：轻消费 / 伴生应用痛点故事型 | `shaobeichen/dsh-pocket`、`Clarklevis1995/dsh-mobile`（*Whaleness*）、`saya-ch/dsh-mobile` | 独立品牌名 + 口语化 Slogan + 痛点场景开场 + 4 步极简图文 | 高（定制品牌 Hero + 多设备故事图） | 面向非极客终端用户的伴生客户端、生活化高频痛点 | 温度感与社交传播力强，上手门槛低 | 过度弱化安全模型、权限边界与前提要求，易劝退严肃读者 |
| **风格 E**：极简硬核工程 / 方法论极客型 | `deepseek-ai/deepseek-harness`、`code-yeongyu/oh-my-opencode`、`obra/superpowers`、`anomalyco/opencode` | 一句话精确主张 + 两行命令 + 架构/编排流图或目录树 | 低（纯排版 / ASCII / Mermaid） | CLI、协议、技能库、底层 harness 或纯开发者仓库 | 信噪比最高，无截图腐烂开销 | 套用在强 UI 桌面工作台时，访客完全看不到软件界面长相 |

### 各风格核心配方要点

- **风格 A 配方**：居中 `<div align="center">` 首屏（明暗自适应 `<picture>` Hero）+ 4–5 枚高信号徽章 + 页内锚点 + 非官方社区独立声明 + 首屏高清真实工作面截图 + 单列安全/隐私/边界 + `<details>` 折叠源码开发。
- **风格 B 配方**：兼容门槛紧贴安装入口前 + CLI 与应用内 Plugins 页双路径 + 安装后验证与重启 / 硬刷新提醒（`Cmd/Ctrl + Shift + R`）+ 配置默认项速查表 + 排障 FAQ。
- **风格 C 配方**：`Why this one?`（3 列×多维真实架构取舍表）+ Mermaid 流转图 + 带要点标注的实拍 UI 截图 + 诚实 `Known Limitations`（不吹绝对、不藏限制）。
- **风格 D 配方**：独立品牌与 Slogan + 具体日常场景痛点 + 1-2-3-4 傻瓜式首次体验 + 校验和与数据安全人话说明。
- **风格 E 配方**：克制文字 H1 + 状态/安全警告 + 极速运行与源码命令 + 架构目录树/能力矩阵表 + 文档路由与 License。

## 三、一手复核的 DSH 上游 7 条共性底线

以下规律直接核对自 `vendor/dsh/` 钉位文档（`dsh-v0.3.0-rc.4`）与生态标杆，任何风格都应守住：

1. **非官方社区独立声明与不 fork 立场**：首屏显式说明本项目以 DSH Bundle Overlay 形式独立维护，非 DeepSeek 官方产品、未获官方审查或背书（Overlay, not a fork），第一时间划清上下游边界。
2. **兼容性窗口前置**：在安装步骤之前或紧贴处写明 `engines.dsh`（如 `>=0.3.0-rc.4 <0.4.0-0`）、`engines.node` 与 pnpm 前置条件，避免用户照抄安装后才撞版本门。
3. **终端用户安装与源码贡献者开发彻底分流**：
   - 前半区只讲「怎么装进 DSH、怎么启用、怎么重启硬刷新与验证」；
   - 后半区（或 `<details>` 折叠）才放 `git clone`、构建、测试与仓内门禁；
   - 据 [publish.zh.md](../../../../vendor/dsh/docs/user/develop/basic/publish.zh.md)，通过 `github:` / git 源码直装拉取的是仓库源码而非构建产物，需要自包含 `prepare` 脚本，且 pnpm ≥ 10 要求用户在 profile `pnpm-workspace.yaml` 显式配置 `allowBuilds` 授权执行构建脚本；若不想把授权负担转嫁给终端用户，应分发预构建 npm 包或 tarball。
4. **品牌与视觉标识单一真源**：
   - 产品展示名、npm 包名与仓库 slug 允许职责解耦，但 `icon.svg`、客户端 BrandMark、README Hero 与市场图标应同源同母题；
   - 对接 DSH 插件市场索引时（据 [plugin-market.zh.md](../../../../vendor/dsh/docs/user/guide/plugin-market.zh.md)）：`icon` 支持相对路径文件或不超过 **32 KiB** 的内联 `data:` URL；
   - 若制作 DSH 官方插件详情页配图（据 [adding-a-plugin-preview.zh.md](../../../../vendor/dsh/docs/cookbook/adding-a-plugin-preview.zh.md)）：固定 `640×300`（32:15）的 `preview.svg` 与 `preview.zh.svg`，自包含且禁用 `<text>`/脚本/样式表/动画/外链（文字需转路径），明暗双主题兼容，中英双图合计 `≤ 1 MiB`。
5. **徽章克制纪律**：只留 4–5 枚高信号徽章（DSH 兼容范围、包版本、CI 状态、License、可选语言切换），不堆徽章墙。
6. **双语策略三选一与开源发现标配**：
   - 双语三选一：单语中文 `README.md`（零双份维护漂移，适合中文默认受众）/ 双文件互链（`README.md` + `README.en.md` 或 `README.zh.md`）/ 单页上下双语（仅适合极短 README）；
   - 开源标配：仓根 `LICENSE`（使 GitHub 右侧栏自动识别许可）、GitHub Topics 添加 `dsh-plugin`（见 [vendor/dsh/README.md](../../../../vendor/dsh/README.md)），并补齐包 manifest 的 `description`、`icon`、`homepage`、`repository` 与 `engines.dsh`。
7. **多份 README 职责分家**：仓根 `README.md` 是面向陌生访客的产品门面与快速上手；包内 `README.md` 与随 tarball 清洗版 `README.shipped.md` 承担自闭装包契约；生成式安装手册承担带 SHA256 溯源的完整安装、升级、备份与回退指南。

## 四、跨仓 5 分钟选型树与本仓选型结论

按五问定位：① 是否完整桌面体验/多插件发行版 → 风格 A；② 是否局部功能增强 → 风格 B；③ 是否引入新心智模型且需说服专业读者 → 风格 C（或嫁接 `Why` 对比表 + 流转图 + 诚实边界）；④ 是否强日常痛点/面向大量非技术用户 → 风格 D；⑤ 是否纯 CLI/协议/方法论无 UI → 风格 E。

**梦之队（`dsh-company-pack`）推荐选型：风格 A 为骨 + 风格 C 为魂 + 风格 B 补安装防坑。**

- **不单选风格 B**：梦之队重塑了品牌、左栏、总部 HQ 四空间、作战室/档案室与六高管协作体验，仅靠「版本门 + 一行安装 + 功能清单」会把整套虚拟公司工作台压扁成普通工具插件。
- **不单选风格 D**：企业经营决策、高管 veto、可追溯 MRD→PRD 编号与签字红线要求严肃可信的工程表达，纯情绪痛点故事会削弱专业信任感。
- **不单选风格 E**：本仓在 Web 客户端与视觉体验上投入巨大，纯文字/命令风格会让陌生访客完全看不到梦之队总部与作战室长相。
- **为何「A + C + B」最贴合**：用 **A** 立住完整发行版门面与最新实景图（开发命令折叠后置），用 **C** 的 6 维 `Why` 对比表 + 协作流转图 + 诚实已知边界讲清「为什么它不是普通聊天也不是默认编程向 DSH」，用 **B** 的版本前置、`Enable now` 硬门槛、重启/硬刷新提醒与装好三标志防住真实安装踩坑。
