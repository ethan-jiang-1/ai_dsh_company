<div align="center">

  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
    <img src="docs/assets/hero-light.svg" alt="梦之队 · Dream Team" width="100%">
  </picture>

  <p><strong>把 DeepSeek Harness 变成你的六人虚拟公司——会议式经营判断、可追溯成品、公司与红线全在项目本地（Overlay, not a fork）。</strong></p>

  <p>
    <a href="packages/company-pack/package.json"><img src="https://img.shields.io/badge/DSH-%3E%3D0.3.0--rc.4%20%3C0.4.0--0-2563eb?style=flat-square" alt="DSH Compatibility"></a>
    <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-0.15.0-059669?style=flat-square" alt="Version 0.15.0"></a>
    <a href=".github/workflows/ci.yml"><img src="https://img.shields.io/badge/CI-GitHub%20Actions-334155?style=flat-square&logo=github" alt="CI Workflow"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-d97706?style=flat-square" alt="License: MIT"></a>
  </p>

  <p>
    <a href="#界面预览"><b>界面预览</b></a> ·
    <a href="#为什么是它"><b>为什么是它</b></a> ·
    <a href="#六高管与协作"><b>六高管与协作</b></a> ·
    <a href="#核心亮点"><b>核心亮点</b></a> ·
    <a href="#快速安装"><b>快速安装</b></a> ·
    <a href="#定制与多角色"><b>定制与多角色</b></a> ·
    <a href="#数据与边界"><b>数据与边界</b></a> ·
    <a href="#源码开发"><b>源码开发</b></a>
  </p>

</div>

> **社区独立发行版声明**：`dsh-company-pack`（对外展示名：**梦之队 / DSH 梦之队**，`Dream Team`）基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 以标准 DSH Bundle Overlay 形式构建，不 fork 上游内核；本项目由社区独立维护，与 DeepSeek 官方无从属或背书关系。

---

## 界面预览

装入 DSH 后，左侧品牌统一切换为六边形中枢徽标与「DSH 梦之队」，并新增「梦之队总部」全局驾驶舱（支持亮色与暗色主题自适应）：

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/preview-hq-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/preview-hq-light.png">
    <img src="docs/assets/preview-hq-light.png" alt="梦之队总部 · 公司角色（随 GitHub 明暗主题自动切换）" width="100%">
  </picture>
</p>

| 核心工作面 | 实拍截图 |
|---|---|
| **作战室（本案现场）**<br>主对话流自动渲染 `@VP-Eng` / `@CFO` 与 `REQ-001` 语义芯片、协作收单卡和「培养 CEO」入口；右栏 **作战室** 实时呈现本案状态、待拍板卡点、参会高管席位与过程草稿（`mrd.md` / `prd.md` / `cfo-economics.md`）。 | ![活跃动议对话与右栏作战室](docs/assets/preview-warroom.png) |
| **档案室（左下原位阅卷台）**<br>沉底归位左侧底栏，按月分组聚合正式终稿与动议台账，支持搜索、筛选、专注阅读与草稿溯源原位直读；分歧与追溯编号完整保留在项目本地 `.dsh-company/deliverables/`。 | ![档案室：成品与动议台账](docs/assets/preview-archive.png) |
| **公司与红线（零代码换公司）**<br>直接读取当前项目 `.dsh-company/kb/company.md` 与 `policy-lines.md` 签字/预算红线，并配合「项目策略」按项目选择业务形态与交付模式；换项目无需重装插件。 | ![梦之队总部公司与红线、项目策略](docs/assets/preview-governance.png) |

---

## 为什么是它？

| 维度 | 普通云端 AI 聊天 | 默认编程向 DSH | **梦之队（本项目）** |
|---|---|---|---|
| **核心场景** | 单人临时问答与头脑风暴 | 面向代码仓库的终端/IDE 开发助手 | **面向业务动议的跨职能经营判断与产品定义** |
| **角色与判断** | 单一通用模型顺着你说 | 以代码/工具任务为核心 | **六高管各持本职视角与 veto 红线，分歧原样保留** |
| **编排机制** | 手动复制粘贴多轮上下文 | 需自行组织提示词与子会话 | **直接复用 DSH 原生四通道协作（spawn/fork/workflow/team），零自造调度器** |
| **产出与追溯** | 散落在聊天流水里 | 偏向代码 diff 与提交记录 | **MRD → StRS → PRD 编号可追溯，成品与台账落盘 `.dsh-company/`** |
| **治理与校准** | 靠堆长系统提示词 | 少有面向业务红线的双签/培养面 | **总部 HQ 四空间、签字红线、只读质量环与可撤回培养回路** |
| **定制与迁移** | 改提示词或重新建助手 | 改代码或手写组合配置 | **公司与红线住项目目录，换项目自动切换、升级只补缺不覆盖** |

---

## 六高管与协作

```mermaid
flowchart LR
  User["业务动议"] --> CEO["CEO 澄清目标与约束"]
  CEO --> Orch["DSH 原生四通道协作<br/>spawn / fork / workflow / team"]
  Orch --> Execs["职能高管出稿与互审<br/>VP-Eng / VP-Sales / COO / CFO / CMO"]
  Execs --> Guard["HITL 双签与只读质量环<br/>producer + verifier"]
  Guard --> Out["定稿与台账落盘<br/>.dsh-company/deliverables/"]
```

| 角色 | 管什么 | 核心 veto / 把关线 |
|---|---|---|
| **CEO · 首席执行官** | 接动议、澄清目标、拆任务、合稿与拍板 | 不代笔职能稿件；全局取舍与收口 |
| **VP-Eng · 工程副总裁** | 技术可行性、架构方案、PRD 主笔与测试 | 架构风险与交付可行性否决权 |
| **VP-Sales · 销售副总裁** | 现有客户、竞品、报价策略与销售判断 | 需求不成立、报价撑不住成本否决权 |
| **COO · 首席运营官** | 交付承接、排期产能、SOW 与流程合规 | 产能撑不住、流程/合规缺位否决权 |
| **CFO · 首席财务官** | 毛利测算、现金流、预算与财务合规 | 毛利底线、现金流与账务红线否决权 |
| **CMO · 首席营销官** | 市场洞察、MRD / StRS、增长与品牌定位 | 市场机会不成立否决权 |

> 除六位高管外，[`packages/company-pack/presets/`](packages/company-pack/presets/) 还提供按需委派的 `worker` 家族（执行 / 只读调研 / 编排）以及质量环两档（`quality-loop-producer` 与只读 `quality-loop-verifier`）。完整角色语义与四形态边界见 [docs/contracts/presets.md](docs/contracts/presets.md)。

---

## 核心亮点

- **热冷分层整屏入口**：左上为高频工作入口——梦之队总部（直派任务、统一待批与就地采纳规矩、推进中与快捷席位）/ 公司角色（默认角色、高管团队工位与规矩库）/ 公司与红线（章程正文、签字红线与项目策略）；左下为历史资料入口——档案室（1320px 主从原位阅卷台）。
- **可追溯产品定义链**：内置默认链 `MRD（MR-###）→ StRS（REQ-###）→ PRD（REQ-### / AC-###-#）`，配操作员命令 `/prd check`、`/req check` 与 `/delivery check` 做结构与编号校验，避免需求链脱节。
- **质量环与分歧保留**：关键方案走跨角色互审与只读验证档（`quality-loop-verifier` 无写盘/命令权限，由产出者提供原始证据）；高管之间的实质分歧与红线约束会原样保留在定稿里。
- **底牌可配与可撤回培养**：业务背景、签字与预算红线保存在项目 `.dsh-company/kb/`；支持在对话中划选或通过「公司角色」立规矩与采纳方法，并保留证据与撤回通道。

---

## 快速安装

### 前置要求

| 依赖 | 要求 |
|---|---|
| **DeepSeek Harness（DSH）** | 窗口 `>=0.3.0-rc.4 <0.4.0-0`（先跑 `dsh --version` 确认） |
| **Node.js** | `^24.22.3 \|\| >=26.13.1`（Desktop 自带；CLI 版用本机 Node；范围 `^24.22.3 || >=26.13.1`） |
| **pnpm** | Desktop 自带；npm CLI / `dsh web` 需 pnpm 在 PATH（或 `corepack enable pnpm`） |
| **模型凭据** | DSH 的 **Settings → Models** 中配置 DeepSeek API Key |

> **分发说明**：当前版本（`0.15.0`）**尚未发布至公共 npm registry**，手动分发采用 `dsh-company-pack-0.15.0.tgz` 与 [_dist/安装手册.md](_dist/安装手册.md) 两件套。本仓不随 git 分发 `.tgz`，维护者可在仓内通过 `pnpm release:prepare` 生成。

### 方式 A：DSH 应用内 Plugins 页安装（推荐，Desktop 与 `dsh web` 通用）

1. 打开 DSH 的 **Plugins** 页 → **Add plugin**。
2. 未发布期粘贴 `dsh-company-pack-0.15.0.tgz` 的**绝对路径**（发布后可填包名 `dsh-company-pack`）。
3. 安装完成页务必点击 **Enable now**（或到 **Plugins → Installed plugins** 打开本包开关）；DSH 0.3.0 的外部插件安装默认仍为关闭。
4. 按提示重启**当前这个 profile**（装进哪个入口，就从哪个入口重启），并执行浏览器硬刷新（`Cmd/Ctrl + Shift + R`）。

**装好的可见标志**：
- **重启前**：Plugins 页 **Installed plugins** 中出现 `Dream Team Company Pack`（`dsh-company-pack`）且开关为**启用**；
- **重启后**：本包默认精简左侧栏并隐藏 Plugins 页（`ui-plugin-manager: disabled`），请以三项变化为准：① 侧栏品牌切换为六边形徽标与「DSH 梦之队」；② 新建会话默认角色为 CEO；③ 右栏出现公司业务菜单（**作战室 / 档案室**）。

### 方式 B：CLI 安装到独立 `company` profile（仅 `dsh web` 自动化）

```sh
dsh --version                                                            # 确认在兼容窗口内
dsh --profile company --from-default-profile web --dump-default-config   # 仅首次建档时执行
dsh plugin --profile company add /path/to/dsh-company-pack-0.15.0.tgz
dsh --profile company
```

> 已有 `company` profile 时切勿重跑 `--from-default-profile`（会覆盖依赖与 patch）。可选机器核对：`dsh --profile company --dump-config | grep -c company-pack`（期望 ≥ 1），启动 stderr 不应出现 `did not activate` 或 `skipping profile bundle`。

### 第一次经营一家公司

1. 在 DSH 中点 **Choose workspace / Add workspace** 选定你的项目目录（本包只在 `.dsh-company/` 内写入）。
2. 新建会话（默认 CEO），直接发出一条业务动议，例如：
   > 下季度我们想把 <一件事> 做成付费功能。先问清目标和约束，再判断值不值得做、怎么定价、团队接不接得住。
3. 回答澄清后，在右栏 **作战室** 查看高管席位、过程草稿与待拍板事项；定稿会写入 `<项目>/.dsh-company/deliverables/<日期>-<slug>/final.md`，也可在左侧 **档案室** 中检索。
4. 若遇异常，先在公司会话输入 `/company-diagnostics` 获取只读运行态摘要，再查阅 [_dist/安装手册.md](_dist/安装手册.md) §九。

---

## 定制与多角色

### 零代码定制公司底牌

在 `<项目>/.dsh-company/kb/company.md` 修改 frontmatter 即可切换公司身份、侧栏品牌展示名、业务形态与时区（升级只补缺，不覆盖你的改动）：

```yaml
---
company: 星帆云软件（示例）
productName: ''            # 留空时回退出厂词标「DSH 梦之队」
productType: business-software
timeZone: Asia/Shanghai
sample: false
---
```

签字与预算红线编辑 `<项目>/.dsh-company/kb/policy-lines.md` 后即在左侧「公司与红线」生效，所有高管以此为准绳。

### 多角色 Docker（本机七容器）

需要一角一独立容器本地运行时（1 个 Hub + 6 个独立角色容器与数据卷），请查阅 [tools/deploy/README.md](./tools/deploy/README.md)。

---

## 数据与边界

- **本地数据分界**：公司业务状态（`kb/`、`deliverables/`、`cultivation/`、`logs/`、`exports/`、`overrides/`、`bundle.json`）全部住在 `<workspace>/.dsh-company/`；DSH 会话、凭据与治理锁住在 `$DSH_HOME`。**卸载只摘插件，不删你的公司数据**。
- **已知边界（诚实声明）**：
  - **仅支持 Web 组合**：面向 `dsh web` 与 Desktop 的 Web 面（依赖 `workspaceRegistry`），base-only / headless profile 不加载本包；Desktop 路径未做逐平台真机认证。
  - **重启后默认精简 Plugins 页**：`cordis.patch.yml` 禁用 `ui-plugin-manager`，升级与卸载可通过 CLI 执行或在 profile patch 中临时恢复。
  - **`bundle.json` 非防篡改边界**：它位于 `workspace-write` 目录内，模型理论上可写；host 仅做校验与 `$DSH_HOME/company/identity/` 备份。
  - **浏览器能力按需启用**：npm 版 `@deepseek-ai/dsh` 不含 browser 两包，未安装时默认禁用；按手册附录 A 另装两包后自动启用。
  - **完整技术限制与卸载清单**：见 [packages/company-pack/README.md](packages/company-pack/README.md) 与 [_dist/安装手册.md](_dist/安装手册.md) §八。

---

## 源码开发

<details>
<summary><b>从源码构建、启动隔离观察窗与跑门禁（维护者 / 贡献者展开）</b></summary>

仓内开发使用隔离双 home（不碰日用 `~/.dsh`）；**首次克隆与全量构建唯一顺序见 [docs/guides/bootstrap.md](docs/guides/bootstrap.md) §一**，接手说明见 [源码 handoff](docs/guides/repo-handoff.md)。完成首跑后常用命令（完整清单见 [docs/reference/commands.md](docs/reference/commands.md)）：

```sh
source tools/dev/env.sh                # 双 home 兜底 + 裸 dsh 拦截 + pre-push 接线
source tools/dev/env.sh && pnpm window --detach
pnpm verify                            # 结构、合同、链接与安全门禁
pnpm test                              # keyless 回归测试
pnpm typecheck                         # 全部 tsconfig 面类型检查
pnpm release:check                     # 发布就绪检查（dist 与源码指纹）
```

</details>

- 维护者常驻规则：[AGENTS.md](AGENTS.md)
- 文档总入口与架构：[docs/README.md](docs/README.md) · [docs/architecture.md](docs/architecture.md)
- 决策记录与备选：[notes/README.md](notes/README.md)
- 包级契约与安装手册：[packages/company-pack/README.md](packages/company-pack/README.md) · [_dist/安装手册.md](_dist/安装手册.md)

---

## 致谢与许可证

基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 构建（只读钉位见 `vendor/dsh/`）。本项目以 [MIT License](LICENSE) 开源。
