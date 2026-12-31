# Changelog

本文件只记用户/收件人可见的变化；维护者过程证据在 `notes/implemented/` 与 `_dist/release-manifest.json`。

## 0.15.1 — 2027-01-01

### Changed

- **发布门禁对齐与可复现验证**：`release --verify` 补上 typecheck / lint / dup / test:checks 并前置（便宜先跑），readiness 必选项与 `release.ts` 命令表用同一清单对账；同树 commit（squash / amend message）不再作废 READY；补了 Linux CI 上两处 pinned 文件的 branch 覆盖测试。无行为变化。

## 0.15.0 — 2026-12-31

### Added

- **一角一节点远端多角色协作（S0–S3）**：支持经 `.dsh-company/collaboration.json` 与 `company-node` provider 将六位高管分驻独立 DSH 节点；提供带「分身代答 · 非终局」标识与只读白名单的隔离值班外壳、单进程 SQLite 薄前台 Hub（`seats`/`messages`/`docs` CAS 与长轮询）、S3 夜间待答发现与 owner 作答回推，以及按席位表自适应的 `viewerSeats` 多节点界面（旧单机模式零变更）。
- **S4-local 六席 Docker 本地栈（`tools/deploy/`）**：提供 1 Hub + 6 独立高管容器的两阶段精简运行时镜像（Node 24 原生 TS）、独立持久化卷、席位凭据轮换与整卷备份/恢复脚本（云端真机 TLS 认证 S4-cloud 仍按决议挂起，不以本地栈冒充）。
- **整屏总部 UX、左栏热冷分层与原位阅卷台**：左上保留高频三条入口（梦之队总部 / 公司角色 / 公司与红线），历史档案室迁入左下 `sidebar.footer.action` 并升级为 1320px 主从原位阅卷台（一分钟摘要、草稿溯源切稿、专注模式与快捷键）；总部新增语义简报、就地直派条与规矩建议就地采纳；角色专页支持默认角色桥、6 角色顶栏快切与原位职责档案；提供 4 层渐进式首次上手引导。
- **「公司与红线」协作分层、角色只读联动与 `/company-charter` 极窄 CAS 读写**：左栏正名「公司与红线」，收敛页头唯一「查看源文件 ▾」页内只读预览抽屉，零注释按执行力度与共守高管分组并向角色页只读同步同源红线，策略面板降级为底部可折叠「本工作区运行覆盖」抽屉；新增 Host `/company-charter` RPC（owner + 公司盘白名单），支持零会话直读及 `company.md` 标量与 `policy-lines.md` 单行 CAS 原位直改（多行复杂条款安全退化）。

### Fixed

- **workspace fence 对未登记工具 fail-closed**：公司会话只允许明确分类为文件/执行或无文件权限的工具；未登记的 optional `lsp` / `terminal_*` 不再因不在围栏清单而直接放行。
- **围栏、审批与协作稳定性加固**：收口多轮缺陷清零（`BUG-754`–`BUG-1183`），涵盖工作区围栏与嵌套盘阻断、值班投影盘只读边界、Hub 幂等与租约指纹接管、账本与交付前校验及跨工作区待办隔离。
- **总部与待办跨会话历史扫描共享**：总部与角标复用同一份跨会话历史扫描源并延长不可变固定游标缓存（`30s`），降低刷新冷读重复 `session/page` 请求，同时消除切盘瞬时串盘与回退脏状态残留。

### Changed

- **DSH 兼容窗口与 peers 对齐**：`engines.dsh` 抬到 `>=0.3.0-rc.4 <0.4.0-0`（排除 0.4.0 prerelease）；`pack-engines` 机械核对 engines 与全部 DSH peer 的范围双向一致，避免安装器只按 engines 放行、却在运行期撞 peer 合同。
- **外置 wiki 根收窄为 file-only**：wiki 只允许逐文件 read，目录级 `glob`/`grep` 拒绝，防止经另一工作区根枚举隐藏的 `.dsh-company` 路径名。
- **复发熔断按模块棘轮**：30 天 circuit-breaker 默认上限收紧到 226；新增 per-module baseline，任何已有热点增长或新热点都使审计退出非零；`--as-of` 固定审计时钟，消除随日期滑动的测试假红。
- **观察窗缺省端口 3089**：`pnpm window` / `pnpm company` 缺省端口从系统分配（`--port 0`）改为 3089，重启后浏览器 origin 稳定（工作区连接与面板布局留得住）；`DSH_WINDOW_PORT` 可改缺省、`--port <n>` 优先，被占会报错并提示换端口（`--port 0` 仍交系统分配）。

## 0.14.2 — 2026-12-18

### Changed

- **运行时基线升级至 DSH `0.3.0-rc.4`**：同步上游 Computer Use 默认启用、user-questions 阻塞超时、Chat 工具面收窄与 CUA 预览/输入修复；`engines.dsh` 仍为 `>=0.3.0-rc.2 <0.4.0`，全部 DSH peer 对齐 `^0.3.0-rc.4`（`@deepseek-ai/cordis` 4.2.1）。
- **Computer Use 保持默认关闭**：公司角色未声明 CUA，本包在 bundle 层显式关闭 `ui-cua`，避免升级后静默获得 `cua_run_code` 与 `computer-use` skill；需要时仍可在常规设置手动打开。

## 0.14.1 — 2026-12-16

### Fixed

- **应用内首装启用步骤**：DSH 0.3.0 的 Add plugin 完成页默认仍为关闭；README 与安装手册现在要求在完成页点 **Enable now**（或到 Installed plugins 打开开关），只“已安装”不再算装好。CLI 安装示例改为先用 `--from-default-profile web` 建 profile，再用带 `--profile` 的 `dsh plugin` 命令。
- **随包 README 发布口径**：发布门禁拒绝裸 `dsh plugin add`、漏掉 Enable now、漏 web profile 初始化或缺 pnpm 诊断；手册与根/包 README 同步。

### Added

- **客户端模块图诊断**：`/company-diagnostics` 新增“客户端模块”行，按本包 client 行的 `dsh.client.inject` 声明点名缺失包或本包未进入图；启动日志 `company:client-readiness` 同步告警。该预检覆盖模块到达边，不替代 DSH 浏览器内 Cordis 服务诊断。

## 0.14.0 — 2026-12-15

### Breaking

- **运行时基线升级至 DSH `0.3.0-rc.2`**（`engines.dsh >=0.3.0-rc.2 <0.4.0`）：适配 `@deepseek-ai/dsh-session` 拆包（`dsh-session-store` / `dsh-session-data`）、`tool-registry-native/ptc` 改名、React 19 与 Node `^24.22.3 || >=26.13.1` 门槛。旧版 DSH `0.2.2` 用户请停留在 `0.13.x` 或先升级 DSH。

### Changed

- **Host 与 preset 收敛**：`SessionOrigin` 新增的 `side` 会话（sidechat 派生子会话）不再触发根角色生命周期初始化；9 个可写 preset 显式 `applyPatch: false` 保持原工具面；`cordis_inspect` 合并后的只读豁免与工具面断言同步。
- **Client 适配 DSH 0.3.0**：`@deepseek-ai/dsh-client-ui-{slots,primitives,dockkit}` 全量切 `/client` 子路径；CSS Modules 改由模块 `meta.stylesheets` 注册，样式节点统一为 `style[data-plugin][data-path]`；禁用 `ui-session-panel`、`action-cards` 及推荐、`deepseek-chat-import` 等新增默认 UI，保留设备/远程连接能力；开发者开关遮蔽迁至 `settings.general.group.display.item`。
- **验证资产刷新**：五组 replay-smoke 按 0.3.0 多段 system prompt 与工具面重录并通过；Node 版本范围解析支持 `^` 并集；`tools/repo/sync-dsh.ts` 增加跨破坏性版本显式 `--staged` 迁移路径。

## 0.13.1 — 2026-12-14

### Fixed

- **质量环裁决头行**：`verdict-r<N>.md` 的 `body-sha256` 解析统一为「捕获字段区」单一边界；闭合符紧贴、空占位、重复 token 三种边界与审计/随包脚本同口径（BUG-682/705）。
- **高管编制与冒名通道**：`org.md` 编制解析覆盖中文零编制/全角/粗体/脚注/表格；代笔 owner 补全；公司角色子代理冒名写入按别名与全称归一拒绝（BUG-674/675/681/700/701）。
- **会话公司盘根与围栏**：盘根唯一解析、包根只读、权威文件全深度、嵌套 bundle 不抢锚、`bundle.json` 任意深度写拒绝、危险根 fail-closed（BUG-676/677/680、683/685/686/687/689/694/695/696/697/698/706）。
- **present 闸门**：deny 详情不再回显主机绝对路径；空 drafts、重复盘根、人工否决与 slug 背书收紧（BUG-702/703/704/707/714）。
- **划选培养与引用**：命令经 `leadOf` 归并到 Lead 根会话；选区/引用槽冲突、子代理标题双注册、分叉根会话误判与撤销恢复覆盖收口（BUG-669/679/684/690/691/692/693）。
- **培养与账本**：培养账本单一读写模型、归档可见性与跨角色对账、次盘 manifest 写闸（BUG-708/709/710/711/712、676/677/680）。

### Changed

- **首跑与发布维护面**：Node 下限在 `env.sh`/`setup` fail-fast；周 CI 增加 HEAD tarball 的 `release-smoke`；`DSH_DEV_HOME` 支持同级副本（维护者/收件人源码安装同收益）。

## 0.13.0 — 2026-12-11

### Changed

- **培养区改「班子卡下钻专页」**：一屏只培养一个人——班子卡墙（每卡带「培养」与「N 条待你批」计数）→「培养 X」专页（标题 + 返回、一句话立规矩、等你批的建议、现行规矩、右栏同角色对话）；培养动作改由该角色自己的工坊会话语境执行，「只读视角」整块退役，任何时刻看到的按钮都能点。
- **事故现场直达培养**：在已完成的回复里划选一段话，或点消息下的「培养 X」，弹同一个浮层——现场引文随规矩一并递交并留档；「先记一笔，回头再定」进待批；「去培养页深入」把手上的现场带进专页。
- **HQ 页签名 = 页内承诺**：页签改叫「要务」「决策与成品」「底牌与规矩」「高管班子」，与页内实际内容对齐；页面级页签换用 DSH 原生 `SegmentedTabs`，返回链接移出页签行，要务页带待拍板角标（有界时报下限）。
- **角色被问「去哪调能力」按产品入口指路**：CEO 等角色回答「怎么培养/立规矩」时给出 HQ 菜单路径，不再给仓库内部路径。

### Fixed

- **子代理对话页签（推门直聊）不再空白**：撤销对 `subagentchat` 的 kind 接管，标题改走 title 座位；页签标题不再回退成裸 session id。
- **回执不再回显主机路径与内部术语**（十处站点）：`/delivery`、`/req check`、`/deliverables audit`、`/cultivation check|revoke`、Audit 审计回执、撤回与写入失败、`presented` 账本告警——统一只给相对位置、文件名或 errno 短句；命令边界文案读写两类都成立。
- **可读性与窄屏几何**：浅色主题可读文本对比度升到 WCAG AA，右栏面板恢复内滚、窄分屏下页签条与分段控件不再左裁错位、`.wk-turn-tail` 与培养来源路径不再一字一行。
- **EN 一致性**：培养面板空占位、出厂样例品牌、错误与回执文案在 `en` 下不再泄漏中文；EN 清洁度覆盖扩到 HQ 四空间与其十个页签视图。
- **跨会话与身份**：继承的 `ceo` 预设不再压过名册真实角色；归档父会话下的子代理与跨工作区待办不再漏扫或串盘；子代理主视图与 `depth-2` 链路正常显示与返回。

### Internal

- 维护者内部重构，**无用户可见行为变化**：`styles.ts` 拆为 `ui/global.css` + 29 份 `*.module.css`（`lightningcss` 指纹纳管）、客户端 7 个业务域单向装配且跨域环清零、248 份维护脚本迁严格 TypeScript、全仓脚本零克隆。本次 bump 同时为刷新发布字节（源码面已变）。

## 0.12.0 — 2026-12-06

### Breaking

- **运行时基线升级至 DSH `0.2.2`（`engines.dsh >=0.2.2-rc.5 <0.3.0`）**：`dsh-company-pack` 0.12.x 全面适配 DSH `0.2.2-rc.5` 与 Node `>=24.9.0`；旧版 DSH `0.2.1` 用户请停留在 `0.11.13` 或先升级 DSH。

### Changed

- **统一具名委派与精准团队模式**：对齐 DSH 0.2.2 Agent Teams 毕业协议，CEO 与 5 位职能 VP 统一走具名职能委派（`vp_eng`/`vp_sales`/`vp_cmo`/`coo`/`cfo`）+ 共享任务板（`team_task_*`）+ 原生 `tool-subagent-control`（CEO 显式 `interrupt: true`，5 VP 显式 `interrupt: false`），彻底退役过渡模块 `delegation-control` 与 `spawn_teammate`；Host 仅对 6 位高管根会话自动开启 `team/mode` 并双层封堵全局 `team_task_*` 向 support 预设泄漏；禁用 `skill-office`（杜绝无 Shell 预设收到不可用 Python 技能）并启用 `fs-observation-policy`（保护共享公司盘并发防盲覆写）。
- **客户端数据面切 `subagentCatalog` v3 与 Layer 0 净身**：在 `agentTeam.members` 移除后，作战室/在场/任务板/委派树/培养背景/消息动作统一由 `subagentCatalog` v3 与子会话真实 `agentPreset` 驱动（屏蔽自动 `agent-1` 名称、过滤 `external`/`one-shot` 并保留历史日志降级）；`TeamToolCard` 优先读 `args.agent`；禁用上游 `ui-agent-team` 前端壳，撤除已迁入 `ctx.contextMenus` 的两条空转 slot 遮蔽并保持零 CSS 净化。
- **跨会话游标与态势修复**：`companySessionPulse` v6 解析 `started subagent <name>`（含深层斜杠路径）回真实子会话 ID 并支持 `CONTENT_REFUSED` 归类为不可重试拒答；跨会话待办扫描与日志读取兼容 0.2.2 `session history cut ... exceeds` 游标错误格式。

## 0.11.13 — 2026-12-03

### Changed

- 显式兜底可观测性标记与构建产物对齐：为 host/client/lib 共 23 处文件中的 44 处最佳努力兜底与清理 `catch` 补齐 `intentional-fallback:` 语义标注并归零静默异常基线；重打并同步 `0.11.13` 安装包与《安装手册》。

## 0.11.12 — 2026-11-30

### Fixed

- Client 与 Host 生命周期实例隔离：消除 4 处客户端模块级单例（`company-identity`、`deliverables-focus-store`、`compose-intent-store` 与培养语言模块全局），全部收敛为插件 `apply(ctx)` 实例仓与 React `CultivationLanguageContext`，并在 Host `runtime-guard` 双分支注册 `ctx.effect` 释放 `write-gate`，避免 HMR/热重载与多会话串态。
- 发布包形状净化：`export-dist` 在 `README.shipped.md` 覆盖为 `README.md` 后清除源模板文件，tarball 不再携带冗余 `README.shipped.md`。
- 安装/升级/卸载文档与实际运行态对齐：补齐 `cordis.patch.yml` 禁用 `ui-plugin-manager` 后的重启验装口径与 CLI 升/卸载指引；同步根 `README.md` 的 `engines.dsh` 兼容窗口至 `>=0.2.1-rc.2 <0.2.2`。

### Changed

- 角色常驻上下文瘦身：精简 `ceo` 与 `vp-eng` persona 中与注入委托合同/质量环技能重复的散文（最大 persona 从 4,485B 降至 2,845B，常驻角色上限同步收紧），不改变任何工具面、技能或交付物契约。

## 0.11.11 — 2026-11-28

### Fixed

- Host per-agent 生命周期双 owner 释放：全部 9 个会话级注入模块（手册、启动策略、工作语言、委托/工作流合同、委托控制、重试、工作流视图、团队座位守卫）在插件热卸载/重配或 agent 销毁任一侧触发时均完整释放 Cordis fiber，并支持向已在场活跃 agent 补挂。
- 英文工作语言（`en`）一致性：`company:startup-settings`（含产品类型、交付模式与三档 wiki 指针提示）随工作语言输出纯英文，`ceo` 计划模式声明跟随工作语言；公司视图（S1–S4 原生扩展面、总部面板、跨会话待办、签字卡双语理由）已完成多轮响应式与实时切换收口。

### Changed

- `/company-diagnostics` 新增无参 / `status` 只读自检分支（中英双语），在会话内直接返回 `workspace`、公司数据闸门状态、`presetHealth` 挂载诊断、`<DSH_HOME>/cache/company` 索引体积与最近客户端错误摘要。
- 兼容窗口与发布契约收紧：`engines.dsh` 收窄至已验证 minor 窗口 `>=0.2.1-rc.2 <0.2.2`；源包 `files` 收窄至精确 137 条目面并补裸 `npm publish` 拦截锁；公司手册外部取证条款对齐会话权限与审批策略；卸载说明补齐 `rm -rf <DSH_HOME>/cache/company`（覆盖 `.db-wal`/`.db-shm`）与浏览器 `localStorage` 键前缀。

## 0.11.10 — 2026-11-25

### Changed

- preset 挂载失败（行 config 校验不通过）现在在**启动日志**里点名 preset 与原因——此前 UI 只表现为“新建会话点了没反应”，只能开终端跑 preset-smoke。安装形状、命令、页签、工具与公司数据不变。
- 文档面：角色名册不再在散文里写死数量（清单 = `presets/` 目录），委托深度值改为指向 preset 行；仓库链接判据改为「干净 clone 可解析」。本次 bump 同时为重打发布字节（源码面变了）。

## 0.11.9 — 2026-11-17

### Changed

- 维护者内部重构，**无用户可见行为变化**：维护工具的共享实现按归属分层（跨面地基 / judge / show / 测试专属），并在包内注释里同步了新路径。安装形状、命令、工具、页签与公司数据均不变。本次 bump 只为重打发布字节（pack 源码面变了）。

## 0.11.8 — 2026-11-15

### Changed

- 维护者内部重构，**无用户可见行为变化**：company pack 源码按域分成八组（presence / cultivation / docs / deliverables / delegation / startup / accounting / shared），测试目录与源码目录同名对应（agent 找测试证据更快）；安装形状、命令、工具、页签与公司数据均不变。本次 bump 只为重打发布字节（源码面变了）。

## 0.11.7 — 2026-11-15

### Fixed

- PRD 定义点统一到 headings；`/prd check` 与 present 交付闸门共用编号/cwd/文件形状事实源，修复定义点与闸门不同源。
- 错误环不再把浏览器良性通知记为 client 错误；错误环文本回退与 headings 解析的文本形状层修复。
- 5 份 preset `SKILL.md` 的 YAML 头静默损坏修复（模型可见技能声明恢复）。

### Changed

- 文档/PRD 形状解析统一为 `markdown-shape-core`：门禁与 pack 共用同一状态机，围栏块/跨行代码/段语义按同一判据。
- 需求与 PRD 校验共用一套编号/追溯/退役词/计数判据（四消费者契约 + 路径读写闸门同判据矩阵）。
- 产品定义模板与 `product-definition` / `prd-playbook` 对齐 MRD → StRS → PRD 链。
- 包 README 与安装手册同步：repo handoff 不随仓库分发 tarball；`dsh.client.inject` 条数以 `package.json` 为准。

## 0.11.6 — 2026-11-13

### Fixed

- 公司状态盘的 symlink/越界防线：`.dsh-company` 根、中间目录、叶子被 symlink 或文件替换时，读面不跟随、写面不越界（catalog / ledger / startup / bootstrap / export / bundle / cultivation / revoke-journal / upgrade log 全接安全读写；BUG-090..151 批次）。
- 任务板 merge 改为按 revision + null 基座，取消认领清 owner；board / dag / tasks 的流错误提示统一。
- 导出与备份先 staging 再 swap，失败可回滚；saved workspace 用 temp+rename，坏文件可诊断。
- 并发写者 lease 心跳校验 token、锁路径分类，stale 接管只认存活判据；升级日志先做叶子目标预检。
- 发布/导出清单补齐 wiki 模板与共享 skill。

### Changed

- 启动与状态读写的坏形状各自报因（坏 JSON / symlink / 越界），不再静默回退。
- 首跑文档收敛：fresh clone 顺序只在 bootstrap 一处（install → bundle:init → setup），AGENTS 命令表只留指针。
- 维护者：对抗性边界矩阵覆盖 13 种根/叶/内容形状 × 写入口/读载体 + 进程 smoke；rename 前 recheck 收窄 TOCTOU 窗口（Node 无 renameat 的残余窗口见 Note）。

## 0.11.5 — 2026-11-11

### Changed

- root pnpm 与 vendor 同钉 11.28.5：clean clone 不再混用两套 pnpm；新增结构门禁防漂移。
- 首跑文档补 `pnpm bundle:init` 顺序；`release --check` 的 pre-publish 用法写入命令表与 release runbook。
- 修正随包 `cordis.patch.yml` 的角色计数（五→六）；新增角色计数回归 spec。
- README 说明源码 clone 的 `_dist` 只有 tracked 手册，tarball 由 `pnpm release --prepare` 生成。

## 0.11.4 — 2026-11-11

### Changed

- `pnpm install` 现在自动接 `.githooks`（prepare），fresh clone 不再依赖 `source run/env.sh` 才有 pre-push 门禁。
- `npm pack` 在缺 `lib/` 时由 prepack 守护 fail-loud，避免手工打包产出不可安装的空包。
- 包 README 的卸载清单补齐 lease/日志/检索索引，并与《安装手册》§八 由 parity spec 对账。
- 修正 `cordis.patch.yml` 的发布合同指针（`docs/release.md` → `docs/contracts/release.md`）；bootstrap 标明 setup 内部步骤勿重复。
- clean clone 的 setup 补 vendor Typert pass；冻结层 runtime 证据链接不再让 verify 红；sandbox spec 反例改用 HOME；link-debt 基线 20→4。
- fresh-clone CI 新增 macOS 全量 `setup + verify + test` job；`market-index.staged.json` 明确为未发布哨兵。

## 0.11.3 — 2026-11-11

### Changed

- 干净 clone 首跑新增 `pnpm setup`：vendor host/client/native/web 与 pack 构建一条命令；`pnpm company` 缺 vendor CLI 时直接指向它。
- 包 README 的《安装手册》指针改为仓库绝对 URL；tarball 与手册仍是同目录两件套，避免从 registry 安装时相对路径不可达。
- `release-manifest.json` 记录 vendor HEAD、CLI sha256 与 mtime；`release --check` 对不上即红。
- fresh-clone 的 global DSH 通道钉回 rc.5，并在导出前补 vendor 类型面。
- `link-debt` 基线从 32 降到 20（归档层实测已下降）。

## 0.11.2 — 2026-11-11

### Fixed

- host config 现在拒绝未知键（如 `cultivationroot` 拼写错误），不再静默回到默认；值类型/空值校验保持。
- `release --check` 在 `market-index.staged.json` 与根 index 同时在场时默认拒绝 READY；
  确认不托管时需显式 `--allow-pre-publish-index`。

### Changed

- `release --check` 明示 READY 的适用面 = 当前工作树（暖 `lib/` + `_dist/`）；干净 clone 只承诺
  fresh-clone CI 的 `install + bundle:init + verify`。
- `tracked-file-size` 只扫索引面（tracked + staged）；本地未提交大件不再让 verify 误红，
  安全/portability 仍扫 working-tree。

## 0.11.1 — 2026-11-11

### Fixed

- 非法 `cultivationRoot` / `handbookSkipPresets` 现在在 host `apply` 前 fail-loud，不再静默带入
  migration 或 preset 构造；包 README 的 Config 说明同步。
- 新增 `pnpm market:hosted`：`market-index.staged.json` 在场时拒绝托管未发布版本；`release --check`
  的 READY 行后同时打印 pre-publish 警告。

### Changed

- 仓库内容门禁改扫 working-tree（tracked + untracked 非 ignored），避免 `git add` 前 verify 假绿；
  owner 文档相对路径测试扩到 `src/**/*.md` + pack README，并排除生成物 `lib/`。

## 0.11.0 — 2026-11-11

### Added

- 交付模式第二轴：`productized`（默认）/ `project-services` / `managed-service`；新增
  `content/delivery-modes/` 包（SOW/UAT/RACI、SLA/Runbook/月报/续费模板与规则）。
- 新增 `/delivery check <slug>`：按 `meta.md` 的交付模式检查交付文档与 requiredSections；
  未知模式报错，`productized` 出现 SOW/SLA 只提醒。
- 新增 `business-software` 产品类型、动议级路由与 `hardware-software/capabilities.md`
  硬件能力前置清单（缺能力先报缺，不进入报价/承诺）。
- CFO/COO/VP-Sales 各新增 `managed-service-*` 方法；经营工作流按产品类型 + 交付模式加载。

### Fixed

- `/req`、`/prd` 的只读检查改用会话 cwd，并修复 slug 越界读与停写回执的真实原因（BUG-057/058/060）。
- 质量环 verifier 的原文索引在 R2 新会话不再假红；裁决头 `body-sha256` 只由 pack 工具回填（BUG-056/059）。
- 团队任务书署名锚与 `kb` 旁路按 seed 派生，避免成员写入被误记（BUG-054/055）。

## 0.10.0 — 2026-11-10

### Added

- 新增 worker family 三档：`worker`（执行手）、`worker-researcher`（只读调研）、`worker-orchestrator`
  （可带 leaf 的小工头）；不占公司编制、不注入公司手册。
- 新增质量环两档：`quality-loop-producer`（做）与 `quality-loop-verifier`（只读验）；配套 VP-Eng
  的 `quality_loop_produce` / `quality_loop_verify` 两条命名委托，严格串行、方法由任务书点名。
- 新增共享 `quality-loop` skill：产出 → 独立验证 → 三选一处置 → 复验的流程契约。

### Fixed

- 发布物与源码重新对齐：`_dist` tarball 现在包含 `dsh.bundle.patch` 声明的全部 11 个 preset；
  `dist-freshness` 与 `release-smoke` 增加 source→artifact 校验，防止 tarball 少 preset 仍假绿。
- 清理“五角色/六角色/六个 preset”旧口径，统一为“6 公司角色 + 5 support preset”；修复 preset 注释里
  指向已不存在的 `docs/design/*` 的指针。

## 0.9.0 — 2026-11-05

### Added

- 新增第六个公司角色 **CMO**（市场机会 / 产品定义 / MRD）；与 VP-Sales 分工：新市场/新产品归 CMO，
  现有客户/销售/定价归 VP-Sales。
- **VP-Eng 增加 PRD 主笔能力**：MRD → PRD 需求账本（REQ/AC/slice、DoR/DoD），一 REQ 一任务。
- **共享 product-definition 能力**（CMO 与 VP-Eng 共用）：产品定义脊柱 + 品类 playbook
  （项目制/系统集成、硬软一体）。
- 新增 `/prd check <目录名>` 命令：机械校验 MRD/PRD 的编号、来源追溯、验收、依赖与状态。
- CEO 组队升级：按问题选最少角色；产品定义动议默认 CMO + VP-Eng，不默认全员。

## 0.8.8 — 2026-11-05

### Changed

- 无用户可见行为变化：基座升 pin `dsh-v0.2.1-rc.5`（兼容台账加列，`release-smoke` 全链重验）；
  README 兼容段改为 rc.5 为当前基线、rc.2 转历史。证据见
  `notes/archived/process/2026-11-05-pin-upgrade-0.2.1-rc.5.md`。

## 0.8.7 — 2026-11-03

### Changed

- 无用户可见行为变化：host `api-session/*` 事件类型与 client `agentTeam` 投影类型改为显式 type import；
  `tests/client` / `tests/company` 进 `pnpm typecheck`（测试面不随包）。证据见
  `notes/implemented/2026-11-03-client-test-typecheck.md` / `...-company-test-typecheck.md`。

## 0.8.6 — 2026-11-03

### Changed

- 无用户可见行为变化：`/deliverables audit` 命令抽为 `host/deliverables-command.ts`（解析/注册可直测），
  行为与 0.8.5 相同。维护者证据见 `notes/implemented/2026-11-03-d2-deliverables-command.md`。

## 0.8.5 — 2026-11-03

### Changed

- 无用户可见行为变化：host 成品目录拆分（`catalog-state` / `presented-ledger` / `catalog`），
  client 入口接线抽为 `context-wiring` / `member-navigation` / `title-state`；均为内部结构，
  行为与 0.8.4 相同。维护者过程证据见 `notes/implemented/2026-11-03-d2-*` 与 `...-coverage-thresholds.md`。

## 0.8.4 — 2026-11-03

### Fixed

- 客户端错误留痕：`/company-diagnostics client-error` 现在能正确处理命令名后的前导空白
  （vendor `parseCommand` 的真实形状）。此前页面错误进错误环但写不进
  `$DSH_HOME/logs/company-client-errors.log`；现在无需手动命令即可留痕（token 仍脱敏）。

## 0.8.3 — 2026-11-03

### Changed

- 无用户可见行为变化：删除不可达的 CompanyView 与两个测试；安装手册的“包内内容”表纠正为
  `lib/**` / `presets/**` / `content/**` 等实际 `files`。维护者过程证据见
  `notes/implemented/2026-11-03-d2-companyview-removal.md` 与 `2026-11-03-d1-dev-loop-and-manual.md`。

## 0.8.2 — 2026-11-03

### Changed

- 无用户可见变化（维护者过程见 `notes/implemented/2026-11-03-release-0.8.2.md`）。

## 0.8.1 — 2026-11-03

### Fixed

- **交付审计的 slug 写入**：v3 路径下 `setPresentedAudit` 用 `split('/')[1]` 取到字面 `deliverables`，
  presented=true 的 slug 永远写错，归档后按 slug 延续的 catalog 命中会失效。改为取 `final.md` 父目录
  并剥日期前缀。

### Changed

- 背景选择面板在成品目录不可读时显示错误，不再静默空态。

## 0.8.0 — 2026-11-03

### Breaking

- 根入口不再 re-export `lib/presence` / `lib/doors`：公开面收窄为 loader 需要的 `apply` / `inject`。
  包未提供 `./lib/*` 子路径导出；若曾从包根 import 这两个读模型，需自行复制或从源码取。

### Changed

- `peerDependencies` 删除 3 个无引用项（`session-persistence-jsonl` / `tool-workflow` / `workflow-ptc`），
  50 → 47；preset 行/import/patch 三源核对，`preset-row-deps` 与 `release-smoke` 复验。
- README 写清：只支持 web 组合（`workspaceRegistry` 由 web-app 提供，base-only/headless 不加载本包）；
  品牌只占 `sidebar.brand.name`，保留官方 mark/hero（与 `ui-brand-official` 共存的最小侵入）。

## 0.7.2 — 2026-11-03

### Changed

- **客户端错误留痕**：`/company-diagnostics` 不再因公司盘停写（`dataBlocked`）而拒绝写入；错误环
  镜像 `sessionStorage`，页面刷新后仍能读到；落盘失败在页面提示一次。日志仍写
  `$DSH_HOME/logs/company-client-errors.log`（256 KiB 轮转，token 脱敏）。
- **发布 readiness 指路**：入口命令表与发布清单补 `pnpm release --check`；`verify` 的
  `dist-freshness` / `release-ready` 输出标明可发布性由 `release --check` 判定（`verify` 绿 ≠ 可发布）。
- **兼容性表述**：`0.2.1-rc.5` 的验证范围写清为“生命周期实验的 host 面”，与
  `checks/gates/lib/compat-tags.json` 的认证 tag 台账区分（台账仍只列 rc.2）。

## 0.7.1 — 2026-11-02

### Changed

- **FAQ 26 Harness 发行版对齐**：读者面统一为 Harness 发行版 / 交付形态 / 公司状态（company state）/
  run trace；清掉 current docs 的「插件即产品 / 产品形状 / 产品入口」旧说法与 v2 残留；代码/持久名保留
  legacy，不再把 `run bundle` 当 DSH bundle。
- **发布证据链**：`release-smoke` 装 `_dist` 同一份 tarball（`--tarball/--expect-sha`）；`release --check/--stamp`
  加 `sourceFingerprint`，源变而产物未重打即拒绝；`publish-handoff` 改为 `npm publish <tgz>`。
- **安装前置与 README**：Desktop 自带 Node/pnpm、npm CLI / `dsh web` 需 pnpm 在 PATH，分开写；
  包 README 补 `description`/`kind`、升级/排障；browser 两包标 optional；应用内安装接受 `restart-required`。
- **文档事实**：`run/README` 重写 v3；外部研究 26 目录改 `26_harness-release`；profile 初始化统一官方
  `--from-default-profile web`，删除已不存在的 `patchReload`；手写 roster/seed-consent 的旧引导删除。

## 0.7.0 — 2026-11-02

### Changed

- **默认应用内安装修复**：会话全文检索改由 `company-session-search`（insert + isolate 组）提供，
  不再替换 host 的 `session-query-sqlite`。Plugins 页 / `plugin_manager` 安装不再报
  `file-upload: Agent resolver is already registered`；六个 preset 的 `tool-session-query` 行收敛到组内。
  角色 `session_search` 工具不变；DSH 侧栏内容搜索保持出厂行为（`openAt: never`）。
- **发布身份**：`license: MIT` + `LICENSE`、`author`/`homepage`/`bugs`/`keywords`/`publishConfig.access`；
  移除 `private`。npm 发布与 market index 走发布 handoff（发布字节 = `pnpm release --check` 的 tarball）。
- **升级/卸载说明修正**：外部插件没有 Update 按钮，升级 = 卸载再装 + 重启；卸载不再建议删整个
  `DSH_HOME`，改为 run bundle / `company/` / ledger storage 的精确删除面。
- **验收面**：`release-smoke` 增加应用内安装 `application: applied` 断言；README 补 Verify /
  Compatibility，手册补市场开关与精确卸载面。

## 0.6.0 — 2026-11-01

### Changed

- **DSH-native 产品入口**：删除 package bin / 产品启动器。安装默认 DSH **Plugins** 页（web/Desktop
  同一句）；CLI `dsh plugin --profile company add <tgz>` 仅 `dsh web` 自动化。启动 = `dsh --profile company`。
- **workspace 是启动输入**：`DSH_COMPANY_HOME` → 启动 cwd → 保存的最近选择 → DSH Workspace picker；
  Host boot 不等用户；无 `--workspace` flag、无 TTY 询问。一个安装 = 一个公司，可顺序服务多个 workspace。
- **插件内容与 run bundle 分家**：手册/模板/默认章程/状态默认值住 pack `content/`，不复制到 workspace；
  run bundle 全部收进 `<workspace>/.dsh-company/`（`kb/`、`deliverables/`、`cultivation/`、`logs/`、
  `exports/`、`overrides/`、`bundle.json` v3）；workspace 根不再出现产品文件。
- **presented 账本按 workspace 分区**：新 domain `company_run_bundle_ledger` v1（或
  `<DSH_HOME>/company/ledger/<hash>.json`）；方法层/账本仍留 home（D25/M2）。
- **0.5.0 布局不自动迁移**：旧根目录骨架/旧 manifest/旧账本原样保留；新 workspace 重新开始，或按
  安装手册手工搬 `.dsh-company/`。版本 0.6.0 是破坏性改版。

## 0.5.0 — 2026-11-01

### Changed

- **插件即产品：workspace 自持公司身份与产物**。`bundle.json` 从 `<DSH_HOME>/` 搬到
  `<workspace>/.dsh-company/bundle.json`（v2：身份跟盘走，去掉 `workspace` 字段，新增 `handbookTarget`）；
  骨架、业务产物与升级日志跟 workspace，`home` 只留 DSH 运行时与 host 治理（sessions / 凭据 /
  workspace 登记 / lease / 方法层 / 审计账本）以及一份身份备份。
- **workspace 必须显式**：`DSH_COMPANY_HOME` 由启动器给出；取消默认 `<DSH_HOME>/company-workspace`。
  没有 workspace、manifest 损坏或 lease 冲突时停写公司数据并点名原因（DSH 会话仍可用）。
- **`DSH_COMPANY_REBIND` 退役**：设了只告警，不再执行旧改盘逻辑。
- **新 workspace 需 seed 同意**：只有 `.dsh-company/.seed-consent` 匹配（workspace + pack 版本）或盘上
  已有公司标记时才补骨架；直接启动无同意只告警、不写身份。`DSH_COMPANY_BOOTSTRAP=if-missing` 可显式放行。
- **手册种子碰撞感知**：`AGENTS.md` 优先；已有项目里 `AGENTS.md` 被占用时写 `COMPANY.md`，角色
  `agent-instructions` 候选同步为 `AGENTS.md` / `COMPANY.md` / `CLAUDE.md`。

### Added

- **`dsh-company` 启动器 + `pnpm company`**：解析/询问 workspace → 建/验 `company` profile（只在缺失时
  `--from-default-profile web`，已存在只验证不 reset）→ 装/修 pack → 写 seed consent → 设
  `DSH_HOME`/`DSH_COMPANY_HOME` → 起 web。`--print` 只打印解析结果，`--reset` 只删带 `.company-home`
  标记的 home（不删 workspace）。repo 形态入口 = `pnpm company`。
- **boot 自动登记 workspace**：独立 host row（`inject: workspaceRegistry` + async apply）在 Web readiness
  前把 `DSH_COMPANY_HOME` 登记进 DSH Workspace，浏览器打开即选中目标 workspace（压掉首用 Documents 默认盘）。
  只登记，不建目录、不 seed、不授权；失败只告警。
- **`dsh-company --doctor`**：只读检查 home/profile/pack/workspace/seed consent/manifest/身份备份/
  settings/lease；全绿 0，否则 1。
- **治理导出**：workspace `.dsh-company/exports/` 只读快照（methods / presented ledger），权威仍在 home；
  `bundle.json` 升级时同步 home 身份备份。

### Known

- Web 内 onboarding 选 workspace 未做（v1 用终端启动器询问/`--workspace`）。
- Windows / 容器 / npm registry 发布未验证/未启用；不冒充支持。
- 不可信项目不承诺消除 prompt injection；只做边界/形状测试。

## 0.4.6 — 2026-10-29

### Added

- **培养左右分界可调整宽度**：拖动中间分界改变左板/培养对话宽度；键盘 ←/→ 调 16px，Home 复位，双击分界复位；宽度按浏览器持久化。
- 右栏最小 280px、最大 720px，并保证左板至少 380px；窄屏仍走 45% 上限。

## 0.4.5 — 2026-10-28


### Added

- **培养对话 attach**：右栏可选择左侧培养记录作为上下文；prompt 带 `【附加记录】` 引用，界面只显示用户原话。
- **流式/工具行**：assistant transient text-delta 显示「生成中」；tool/call、tool/result 以紧凑行显示，失败带原因。
- 范围前缀 + `【用户问题】` 标记，渲染时剥离；审批仍走平台审批面（面板只显示工具状态，不伪造审批卡）。

## 0.4.4 — 2026-10-28


### Added

- **培养对话绑定独立培养会话**：右侧面板用 `sessions.create` / `retain` 建独立 session，从 `binding.eventSource` 读历史、用 `binding.session.prompt` 发送；主 Chat / 轨迹不受影响。
- 每次 prompt 带「只谈培养」范围前缀，渲染时剥掉；真页面已跑通一问一答（CEO 只答培养范围）。
- 同一主会话按 localStorage 复用培养会话；缺 cwd/角色时显示等待，不静默建错。

### Known

- 工具/审批的完整渲染、attach 记录/方法与写回仍待后续切片；当前只展示 user/assistant 文本与 running 状态。

## 0.4.3 — 2026-10-28


### Added

- **培养主视图**：主区第三个 `conversation.view` 从“公司整页”改为「培养」；左侧复用培养领域板（纠正/方法/journal/赞踩/怎么养），右侧是培养专属面板（自有 composer，隐藏 shell 全局 composer）。公司总览（看板/依赖/在场/交付）改为无对话右栏入口。
- 右栏第一切片先接 `/cultivation ...` 命令面，结果只回培养面板；自由培养对话需等独立培养会话接入，**不伪造模型回复**。

## 0.4.2 — 2026-10-28


### Fixed

- **方法层迁移的 check-then-copy 竞态**：旧 `<profile>/company-cultivation/` → 公司级迁移改用 `COPYFILE_EXCL` 发布；目标已存在则比较内容，冲突备份同样 EXCL，不再可能覆盖并发写入的新方法/既有备份。marker `wx` 不变。

## 0.4.1 — 2026-10-28


### Changed

- **模型发起的写走 `ctx.fs`**：`cultivation_propose` 在 `ctx.fs` 可用时用 `resolve + writeText({createIfAbsent})`（并传会话 sandbox policy），既有文件零覆盖；服务缺席才回退 `node:fs` link wx。真 fs-local 测试覆盖 createIfAbsent/`FS_NOT_OBSERVED`。
- **索引读信任明示**：成品页签脚注明确「本索引是 host 生成的派生显示，presented 以 domain 审计账本为准」；静态渲染测试钉住。
- **会话全文索引落 K cache**：`<DSH_HOME>/cache/company/session-search-<profile>.db`（仍 per-profile 单进程 owner）；`preset-smoke` 用真 `session/search` 断言新路径、旧 profile 路径不出现。
- **升级日志有界**：`logs/company-pack-upgrade.log` 与 client-errors 共用 256 KiB 轮转 `.1`。
- **client inject peers 补齐**：`dsh.client.inject` 的 8 个包全部进 `peerDependencies`（受控 lock 不变）。

## 0.4.0 — 2026-10-28

### Changed

- **审计账本迁宿主状态**：`presented` 从公司盘 W 迁 `ctx.storageDomain`（domain `company_deliverables`，`<DSH_HOME>/storages/company_deliverables.json`）；旧 W 账本一次性迁移、只读留一版；`/deliverables audit` 写 domain，模型不再能改审计权威；索引仍是派生显示。
- **方法层归公司级**：`<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md`；旧 `<profile>/company-cultivation/` 启动迁移、只读留一版，冲突落 `.legacy/`；同 home 多 profile 共享方法。
- **数据卡 v2**：写者/通道、可见性、硬软边界、六版本、标识符 API、威胁模型进 `docs/data-model.md`；README Data 改 6+2，`Backup` 独立成节。
- **client-errors 迁宿主日志**：`<DSH_HOME>/logs/company-client-errors.log`；256 KiB 轮转 `.1`；旧 `cultivation/client-errors.log` 只读留一版。
- **records schema 1**：新记录写 `schema: 1`，旧记录缺字段按 1 读。
- **依赖声明**：`@deepseek-ai/dsh-storage-domain` 与 `zod` 进 peer + dev；受控 lock 只加 importer 两行（未引入 rc.4 漂移）。

### Fixed

- `preset-smoke` 在 adopt 过方法的 home 上假红（期望集 = 包内 + 本角色方法层；用临时方法 fixture 真红→绿）。
- T4 措辞：catalog 是“未注入指令面”，不是“模型不可见”（workspace 文件仍可被 fs 读）。
- 方法层探针 cwd 对齐公司盘根（原 rehearsal cwd 会被公司根守卫拒绝）。

## 0.3.15 — 2026-10-28

### Added

- **真实页面自检车道**：`node checks/lanes/ui-scene.entry.mjs` 一条命令起隔离实例 → 断言全部公司页签 + 浏览器错误环 → 成功/失败都落证据目录（维护者与交付验收用）。
- **浏览器错误环**：页面内捕获 `error` / `unhandledrejection` / `console.error`，随真页面探针进入 verdict 与证据（不写会话日志——边界见模块头注）。
- `pnpm typecheck`（pack 两面 `tsc -b`）与 `dist-freshness` 门禁（交付产物与版本记录自洽）。

### Changed

- 收尾次序与六行回执收进 `close-out-definition` skill（唯一家）；缺陷卡自授权边界只住 `_backlog` 章程。
- 文档入口瘦身：AGENTS 顶部「开工最小路径」（三样就够）；政策层 `docs/policy.md` 独立；dev-loop 349→155 行；checks/README 193→78 行。
- 门禁「零对象」改为 SKIP（不再把没有回放场景/金样印成 PASS）；`pnpm diagnose` 认中断轮并支持 `--strict`。
- 分层方向由 `src-layering` 门禁在默认回路守护（client↔host 互不可见、lib/client 禁 `node:` 内建）。

### Fixed

- `cdp-probe` 把未登录/未配凭据判成渲染失败 → 现在 exit 2（环境未就绪）并说明。
- 声明与资产脱钩：r2/r3 场景、UI 金样、判据语料的失效引用从活文档清理；入口探针 Q4 改绑 AGENTS 簿记 pin。
- 交付面：0.3.14 期间 `_dist` 三处版本不一致（tarball 0.3.14 / manifest 0.3.10）→ 本版重建并加门禁防复发。

## 0.3.14 — 2026-10-27

### Fixed

- **BUG-033**：revoke 恢复不再用 `revokedAt:` 猜目标态——从旧全文 + revokedAt 推导目标全文；恢复只认 old/target，第三态 conflict 不覆盖；用户后改正文不再被回滚。
- **摘要不再冒充全文**：非 open 记录只读摘要时，面板明确“正文只加载了摘要”；全文读失败计入未展开，不再静默。

### Changed

- **presented 重建证据升级**：present-catalog-smoke 改用 vendor `sessionQuery` 服务（live session）回扫真实事件，不再用手写 fake query。
- **revoke 恢复真启动证据**：新增 revoke-recovery-smoke，在真 home/公司盘/方法层注入两态，启动真 host 验证回滚/补完。
- **business 恢复覆盖方法层**：lifecycle-smoke 恢复 fixture 增加 `company-cultivation/`，恢复后断方法文件仍在。
- **保留/清理**：`/cultivation purge <天数>` 清旧 records-archive；`bundle.json.bak-*` 只保留最新 5 份；升级日志保持追加（人工清理）。
- **交付审计入口**：`/deliverables audit <final.md> true|false` 写 presented 账本并重生成索引，不再要求手改 JSON。
- **迁移演练夹具**：`tests/fixtures/bundle-manifest-v1.json` + v2 unsupported 边界；真实 v2 schema 出现前不猜。
- **敏感背景提示**：培养背景命中密钥/令牌样式时创作面明示警告（只提示、不自动脱敏）。
- **浏览器真场景**：`multi-window-banner-smoke` 同源两页面横幅；`cultivation-gui-probe --summary` 真浏览器 records 未展开/坏记录。

## 0.3.13 — 2026-10-27

### Changed

- **records 面板不再全量读**：先读全部记录头部摘要，open 全部读全文、非 open 只读最近 120 条；面板显示“还有 N 条旧记录只读了摘要”，不藏旧 open。
- **同 home writer lease**：`<DSH_HOME>/company-pack.lock` 让第二个进程停写公司数据并点名 holder（DSH 会话仍可用）；崩溃后 stale PID 可接管，不再静默互写。
- **revoke 崩溃恢复**：revoke 前写 `cultivation/.pending-revoke.json`；启动时按“方法还在 ⇒ 回滚记录；方法已不在 ⇒ 补完 revokedAt”恢复，外部改动报 conflict 不覆盖。
- **`/cultivation check`**：只报告 adopted 记录缺方法 / 方法无记录，不自动删改。
- **manifest 首建 hard link 回退**：网络盘/特殊 FS 不支持 hard link 时退回 `wx` 单写并告警，仍不覆盖。
- **presented 重建真证据**：present-catalog-smoke 增删 index/ledger 后从会话事件恢复 true、false 审计保留；concurrent-home-smoke 增 writer lease/stale 接管断言。

## 0.3.12 — 2026-10-27

### Changed

- **培养记录写入加 CAS**：`/cultivation adopt|reject|verify` 与 `revoke` 在读取后若记录被外部改动，拒绝覆盖并提示重试；revoke 先改记录、后删方法，删除失败时回滚记录（同步失败路径；跨 store 崩溃窗口仍不是事务）。
- **records 归档与坏记录可见**：新增 `/cultivation archive <天数>`，只把已处理（非 open）且早于天数的记录移到 `cultivation/records-archive/`；坏记录在培养面板点名，不再静默消失。
- **同 home 多 profile 点名**：启动时列出装了本包的 profile，并明确提示方法层按 profile 隔离、一公司请固定一个 web profile。
- **公司盘落点安全**：`DSH_COMPANY_HOME` 等于/包含 `DSH_HOME` 或 OS home、或指向普通文件时，停写公司数据并告警（默认 `<DSH_HOME>/company-workspace` 不受影响）。
- **浏览器本地键版本化**：浮窗几何改为 `dsh-company-pack/float/v1/`（旧键只读迁移），实例心跳改为 `dsh-company-pack/instances/v1`。
- **降级 smoke**：lifecycle-smoke 增加 v2→v1 降级，验证改过的基部保留、未改的回到旧版、扩张面不动。

## 0.3.11 — 2026-10-27

### Changed

- **公司数据作用域收口**：培养记录/成品目录/方法层命令只认 `bundle.json` 解析出的公司盘根；session `header.cwd` 在盘子目录或盘外时明确拒绝公司数据写入（不再只告警），避免一个公司盘长出多份账本。
- **显式换盘**：新增 `DSH_COMPANY_REBIND=1` 一次性换盘；旧盘必须已搬走，先备份 `bundle.json` 再改写 workspace，并写升级日志。默认硬阻断不变；只迁 pack 数据，不迁 DSH session 的绝对 `header.cwd`。
- **`presented` 拆成审计账本 + 派生索引**：新增 `kb/deliverables-presented.json`（`true` 来自会话事件，`false` 是操作员审计）；索引只做派生视图。账本缺失时从旧索引迁移，`true` 可从会话事件回扫；账本损坏/更高 schema 保留原文件并 fail loud。
- **版本与原子写**：`bundle.json` 校验 `v`/必填字段，更高版本保留原文件并告警；catalog/账本 schema 更高时告警；首建 manifest 与基部升级改临时文件 + rename/link，升级中断不再留下半截基部文件。
- **备份合同拆分**：安装手册把备份分为 `business`（公司盘 + `bundle.json` + 方法层，不含 sessions/密钥/搜索索引）与 `full`（整 home，加密限权），并补恢复与换盘步骤。
- **事实级数据卡**：新增 `docs/data-model.md`；README Data 与 FAQ 26 登记同步。

## 0.3.10 — 2026-10-26

### Fixed

- **真实 npm 发布版 DSH 上五角色可用**：`@deepseek-ai/dsh` meta package 不含 browser 两包，旧 presets 会把五个角色全部标 broken、`session/create` 直接失败。browser 组改为条件启用：profile 可解析两包即自动开；缺包时整组禁用，五角色照常可用；`DSH_COMPANY_BROWSER=on/off` 可强制（dev 的 `run/env.sh` 设 on）。
- **`DSH_COMPANY_HOME` 归一**：`~` 展开、相对路径按启动 cwd 绝对化、空白视为未设置；不再把不可复现的字符串写进 `bundle.json`。
- **换盘不再静默分裂**：已有 `bundle.json` 时改 `DSH_COMPANY_HOME`，启动输出明确警告并拒绝在新路径建第二份公司盘。
- **`export-dist` 先 build**：`lib/` 是 gitignored 的构建目录，直接 `npm pack` 会打出旧代码；导出前跑 `tsc -b` + `tsdown`。
- **发布面包瘦身**：`files` 只留 `lib/index.js`、`lib/client.js`、`lib/types/**/*.d.ts`；tsc 中间 `.js`/`.map`/`.tsbuildinfo` 不再进包。
- **搬家后 workspace 登记体检**：启动点名 `storages/workspace.json` 里已不存在的绝对旧路径（只告警，不自动改 DSH 存储）。

### Added

- `channel-matrix-smoke`：vendor built CLI + 真实全局 `dsh` 的五角色 roster/会话；`--with-browser` 验可选 browser 包自动启用。
- `isolation-matrix-smoke`：改 `DSH_COMPANY_HOME` 的告警/不建新盘 + 相对/`~` 落点归一。
- 安装手册补 pnpm 11/12、npm 发布版 `0.2.1-rc.3`、可选 browser、换盘/搬家与备份敏感面。

## 0.3.9 — 2026-10-26

### Changed

- 明确 profile 合同：公司包要求含 `@deepseek-ai/dsh-web-app` 的 web profile；base-only 自定义 profile 的 preset 行会 pending。
- 明确一个 `DSH_HOME` = 一个 run bundle：同 home 多 profile 共享 bundle/sessions/workspace，不是隔离；第二个公司用第二个 home。
- 新增 `multi-install-smoke`：双 home 真装隔离、非空 home 后装、同 home 多 profile 反例、自定义 profile 补 web-app、空 bundle 共存、重复安装幂等。

## 0.3.8 — 2026-10-26

### Changed

- 安装前置补 **pnpm 11 / `corepack enable pnpm`**：第二机模拟证实，只有 Node+DSH 时 `plugin add` 会报 `pnpm was not found`；手册与 README 都写明，`dist-manual` 门禁检查。
- 手册安装步骤加 `command -v pnpm` 预检，避免装到一半才失败。

## 0.3.7 — 2026-10-26

### Changed

- 发布可复现护栏：同版本 tgz 已存在时 `--prepare` 拒绝重打（npm pack 带 mtime，重打会让 sha 漂移）；确要重打用 `--force`。
- 0.3.6 因 test-only commit 后误重打包导致同版本字节漂移，不再作为 handoff；0.3.7 为重新导出的交付字节。

## 0.3.6 — 2026-10-26

### Changed

- 成品目录：真 vendor `present` 工具 → session `deliverables/presented` → host catalog 的端到端 smoke；修 macOS `/var`→`/private/var` symlink 导致事件路径永远匹配不上 catalog 的 bug。
- 盘守卫：host 在 `api-session/added` 比较会话 cwd 与 `bundle.json.workspace`，不一致记警告；新增 keyless 正/负测试。
- 生命周期负例：单字节篡改 tarball 拒绝安装；standalone 缺 pnpm 时拒绝且不创建 home。
- 测试矩阵：catalog 不进模型指令面（T4 无新 replay 场景）、`engines.dsh` 窗口语义（T6 真实多版本矩阵仍待环境）、发布 runbook 补供应链 checklist。

## 0.3.5 — 2026-10-26

### Changed

- 数据边界：README Data 补 D 平面与 session cwd 不一致的提示；catalog 的 `presented=false` 只按精确 path 保留，同 slug 新件不继承旧结论。
- 发布复现：`release --check` 要求 manifest dirty=false 且 verify/test/所有 smoke 全 pass；新增 `release --stamp` 把 manifest 钉到发布 commit；`--verify` 拒绝验旧 HEAD 的产物。
- 手册日期改为 Asia/Shanghai，与 CHANGELOG 一致（0.3.4 手册误写 10-25）。
- 测试资产：移除 catalog wiring 的 mock；补空态、tarball locale/icon、两侧 metaProblems 一致性、persona 公司名断言。

## 0.3.4 — 2026-10-26

### Changed

- preset 定义层去掉公司事实（梦之队/业务/编制），改为引用 `kb/company.md` 与 `kb/org.md`；不同公司不再需要改包源码。
- 包 README 增加 Install / What it contributes / Configuration / Data / Compatibility / Uninstall；Data 节写明包目录只读与 workspace/home/session 边界。
- 增加 `locale/en.json`、`locale/zh.json` 与原创 `icon.svg`，Plugin Manager 可显示真实标题/描述/图标。
- `dsh.compatibility` 从 package manifest 移除；已认证 tag 台账迁到仓库内 `checks/gates/lib/compat-tags.json`，运行时只认 `engines.dsh`。
- 发布内化：`CHANGELOG.md`、`tools/release.mjs`（bump/prepare/verify/check）、`_dist/release-manifest.json`、`release-ready` 门禁与发布 runbook。

## 0.3.3 — 2026-10-25

### Changed

- 分发契约：`engines.dsh` / Node 窗口、tarball sha256、卸载/回退手册。
- 出厂内容自足：去掉安装后指向仓库的路径；成品目录由 host 首启生成。
- 独立启动：`pnpm standalone` 的隔离 home/profile、copy 骨架、relink、reset。
- 审查加固：bundle.json 原子写/损坏诊断、升级日志、catalog metaProblem、standalone 接管安全。

## 0.3.2 — 2026-10-25

### Changed

- 分发契约（engines/license/repository/sha256）与安装生命周期证据。
- 成品目录 host 生成与 present 投影。
- 目录独立启动入口。
