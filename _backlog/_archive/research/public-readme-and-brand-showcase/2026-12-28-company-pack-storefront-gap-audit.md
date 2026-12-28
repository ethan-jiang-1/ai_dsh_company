---
topic: 梦之队（dsh-company-pack）对外门面与品牌识别现状差距审计
intent: 基于仓内源码、现有截图、manifest 与四份对外文档的一手实查，列清 6 项实锤差距与文档分工矩阵。
---

# 梦之队（dsh-company-pack）对外门面与品牌识别现状差距审计

## 一、审计样本与基线

- 仓库：`ai_dsh_company`，核心分发包 `dsh-company-pack` 当前版本 **`0.15.0`**（见 [packages/company-pack/package.json](../../../../packages/company-pack/package.json)），钉住上游 `dsh-v0.3.0-rc.4`（`22a53e17`）。
- 现行仓根 [README.md](../../../../README.md)：90 行、`7,644B`（当前 `doc-budget` 上限 `7,680B`，仅余 `36B`）。
- 现行仓根 [market-index.staged.json](../../../../market-index.staged.json) 仍在场：`0.15.0` 尚未发布到公共 npm registry。

## 二、6 项一手实查差距

### 差距 1：品牌徽标双轨分裂，命名分层尚未显式说明

- **浏览器客户端 UI**（[Brand.tsx](../../../../packages/company-pack/src/client/ui/Brand.tsx) 的 `DreamTeamEmblemSvg`）已统一为**六边形中枢 + 中心圆点 + 三射线几何徽标**（纯 `--dsw-alias-brand-primary` / `--dsw-alias-label-primary-inverted` 自适应令牌），且 `cordis.patch.yml` 已显式禁用 `@deepseek-ai/dsh-client-ui-brand-official`（杜绝官方鲸鱼 logo 泄漏）。
- **随包图标与市场索引**：[packages/company-pack/icon.svg](../../../../packages/company-pack/icon.svg) 及内联进 [market-index.json](../../../../market-index.json) 的 base64 图标仍是旧版 `#1f6feb` 蓝底「1 圆点 + 3 竖条」图形，与客户端六边形徽标完全脱节。
- **命名分层现状**：
  - 客户端默认词标：`DSH 梦之队` / `DSH Dream Team`（[locales.ts](../../../../packages/company-pack/src/client/locales.ts)，可通过 `.dsh-company/kb/company.md` 的 `productName` 按部署定制）；
  - 全局总部标题：`梦之队总部`；
  - 插件展示元数据：`梦之队公司包` / `Dream Team Company Pack`（[zh.json](../../../../packages/company-pack/locale/zh.json) / [en.json](../../../../packages/company-pack/locale/en.json)）；
  - npm 包名：`dsh-company-pack`；仓库 slug：`ai_dsh_company`。
  - 以上三层（产品展示名 / npm 包名 / 仓名）职责合理，但缺一份对外说明把关系一次性讲清，同时必须把两套图标收成同一母题。

### 差距 2：现有两张 README 截图严重过时（2026-11-08 拍摄）

- 原 `docs/assets/` 下的 `readme-first-screen.png`（2026-11-08 拍摄，已于实施阶段替换删除）实图目检仍暴露：
  - 上游 DeepSeek 鲸鱼图标与 `Into the Unknown Preview` 标语；
  - 未净化的旧左侧栏入口（`Plugins` / `Automation tasks` / `More`）；
  - 早已收敛重构的旧右栏工具清单（`待办/看板/依赖图/在场/用量/任务板/培养/台账/成品`）。
- 原 `docs/assets/` 下的 `readme-plugins.png`（2026-11-08 拍摄，已于实施阶段替换删除）实图目检仍显示旧版「1 圆点 + 3 竖条」图标与鲸鱼侧栏。
- 近阶段落地的核心旗舰体验——**梦之队总部 HQ 四大空间（要务 / 决策与成品 / 底牌与规矩 / 高管班子）、作战室本案现场、档案室与动议卷宗、高管培养与对话划选立规矩、明暗自适应定制 Hero**——在仓根 `README.md` 里完全看不到。
- **现成自动化抓图杠杆**：本仓已内置 [ui-scene.entry.ts](../../../../checks/lanes/ui-scene.entry.ts)（支持 `--isolated --seeded --evidence-shots` 与 `--lang zh|en`）及 [cdp-probe.ts](../../../../probes/browser-visual/cdp-probe.ts)，可在隔离临时盘确定性拍摄脱敏真机明暗双主题界面图，无需手工拼接假图。

### 差距 3：缺乏产品门面首屏与信任锚

- 当前根 `README.md` 无居中明暗自适应 Hero Banner，无高信号徽章行（DSH 兼容窗口 / 版本 `0.15.0` / CI / MIT），无页内锚点导航，也没有显式的「非官方社区独立项目（Overlay, not a fork）」免责声明。

### 差距 4：核心护城河与架构机制外显不足

当前根 `README.md` 用简短列表概括「你会得到什么」，缺 `Why this one?` 对比表与协作流转 Mermaid 图，以下本仓独有差异化尚未翻译为陌生访客 30 秒可读的产品语言：

1. **六高管显式 veto 与分歧保留 + support 能力档**：除 CEO / VP-Eng / VP-Sales / COO / CFO / CMO 六席外，还有 worker 执行/调研/编排档与只读验证的质量环两档（`quality-loop-producer` / `quality-loop-verifier`），见 [presets.md](../../../../docs/contracts/presets.md)。
2. **四通道原生 DSH 编排（零自造调度器）**：`spawn` / `fork` / `workflow` / `team` 全部建立在 DSH 原生能力上，配合 HITL 澄清与高管双签门，见 [architecture.md](../../../../docs/architecture.md)。
3. **可追溯产品定义链与操作员检核**：`MRD（MR-###）` → `StRS（REQ-###）` → `PRD（REQ-### / AC-###-#）`，配 `/prd check`、`/req check`、`/delivery check` 机械检核。
4. **梦之队总部 HQ 四空间与轻量培养回路**：`要务` / `决策与成品` / `底牌与规矩` / `高管班子`，支持对话内划选立规矩、待确认建议审阅与可撤回的方法层沉淀，见 [client-ui.md](../../../../docs/contracts/client-ui.md)。
5. **零代码换公司与多角色 Docker 栈**：公司底牌与红线住 `.dsh-company/kb/company.md`（见出厂示例 [content/state/company.md](../../../../packages/company-pack/content/state/company.md)），支持多产品类型与交付模式；一角一容器的本机七容器栈见 [tools/deploy/README.md](../../../../tools/deploy/README.md)。

### 差距 5：开源门面标配缺件与诚实边界未集中呈现

- **缺仓根 `LICENSE`**：当前仅 [packages/company-pack/LICENSE](../../../../packages/company-pack/LICENSE) 存放 MIT 许可文本，仓库根目录缺少 `LICENSE`，GitHub 仓库主页右侧栏无法自动识别 MIT 许可徽标。
- **诚实边界分散在包内文档**：Web-only 组合限制、重启后精简隐藏 `ui-plugin-manager`（升级需 CLI 或临时重开）、`bundle.json` 在 `workspace-write` 下非防篡改边界、未发布期无公共 npm 源等重要边界目前集中在 [packages/company-pack/README.md](../../../../packages/company-pack/README.md)，仓根 `README.md` 尚未集中交代。

### 差距 6：`README.md` 字节预算见顶与分发口径需严格诚实

- `checks/gates/doc-budget.ts` 将根 `README.md` 锁在 `7,680B`（现已 `7,644B`，仅余 `36B`），若不先拍板预算策略（移出或提额），无法承载完整 9 段门面结构。
- 当前 [market-index.staged.json](../../../../market-index.staged.json) 在场（`0.15.0` 未发布），根 `README.md` 不可虚构可安装的公共 npm 源或引导用户添加未托管的市场索引。

## 三、本仓四份对外文档分工矩阵

| 文档 | 读者与场景 | 职责边界 |
|---|---|---|
| 仓根 [README.md](../../../../README.md) | GitHub 陌生访客、潜在试用者、生态目录 | 品牌门面、明暗 Hero 与实景图、`Why` 对比、角色与协作流、快速安装与首次体验、诚实边界、折叠源码开发与文档地图 |
| [packages/company-pack/README.md](../../../../packages/company-pack/README.md) | 仓内包维护者与深度集成者 | 包级配置、平面数据模型、卸载明细、完整已知限制与技术契约（维持 `doc-budget` 约束与绝对手册 URL） |
| [packages/company-pack/README.shipped.md](../../../../packages/company-pack/README.shipped.md) | 随 tarball / npm 分发的终端安装者 | 自闭英文装包与排障契约（清洗打包时覆盖为包内 `README.md`，禁外链仓内私有文档） |
| [\_dist/安装手册.md](../../../../_dist/安装手册.md) | 手动分发 tarball 的收件人 | 由 `export-dist` / `release --prepare` 生成的带 SHA256 校验、升级、备份、回退、附录 CLI 与排查唯一事实源（永不手改） |
