# 培养回路与学习载体（方法层）

> **读法**：改培养/方法层、journal 收敛或扩 `/cultivation` 时读。
> 角色语义与名册 = [presets.md](./presets.md)；数据落点 = [data-model.md](./data-model.md)；读面失败与作用域诚实 = [diagnosable-failure](../../notes/implemented/feature/2026-11-21-diagnosable-failure-and-scope.md)。

## 培养回路与学习载体

**培养动作分三面**（2026-10-13 培养卡拍板：对象 = 公司盘×角色，人人培养自己的分身）：

| 面 | 动作 | 谁 |
|---|---|---|
| **通用方法**（pack skills） | 改 `packages/company-pack/presets/<role>/skills/`——跨公司可复用的方法论 | 维护者（repo 写权限 = 培养权不变） |
| **角色方法层**（公司级） | 本人采纳（`/cultivation adopt`）或董事长人侧一句话直立（`/cultivation enact <role>`，见 [Note](../../notes/implemented/feature/2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md)）⇒ host 写 `<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md`——公司级、按角色隔离、pack 升级不擦；旧 `<profile>/company-cultivation/` 一次性迁移已下线 | 角色驾驭者/董事长（人）在原位轻卡片、总部工坊或命令行经**同一条人侧命令通道**（`remote.commands.execute`，host 记 `proposerKind: human`，`adopt` 原多人角色闸不变，`revoke/verify [--role=<role>]` 经 `revoke-journal` 与记录回填原子生效）；分身仍仅限 `cultivation_propose` 提案、零写权 |
| **素材**（journal） | 角色会话收工纪要，人审后按「轮末收敛」压进 CHARTER | 分身写、人收敛 |

**被问「去哪调能力」**：答产品入口（HQ → 高管班子），不指仓库文件。理由 = [角色能力指路](../../notes/implemented/feature/2026-12-13-shared-executive-role-tuning-skill.md)。

**名册外的能力档**（worker family / `quality-loop-*` 两档）不走 `/cultivation`（名册 = 六角色）：方法由**人**直接放进 `<DSH_HOME>/company/methods/<能力档 id>/<pack>/`，v1 没有采纳/撤回流水线（扩名册是另一张卡；质量环见 [presets.md](./presets.md) 名册）。

**培养记录 = 公司盘 `cultivation/records/*.md`**（纠正/建议/采纳回执/验证引用；UI 经
`workspaceFiles` 读、分身经 fs 读——写留日志）。闭环：纠正或跨角色建议（CEO 仅建议权，
目标角色本人采纳）→ 方法落方法层 → 新会话生效 → 同类任务验证回填（`verify`）→ 不灵可撤回
（`revoke`）。验证附采纳后的相似工作事实，pass/fail 与证据追加到记录历史；失败只记观察、不自动
撤回。数据诚实 = 不可达 ≠ 0、未验证 ≠ 已掌握。**撤回/对账（2026-11-13，2026-12-14 收口）**：
records 不可达 → 拒绝 `revoke`；本 workspace 无采纳记录需 `revoke <slug> --orphan`；`check` 排除
`revokedAt`、非法 `methodSlug`/非名册 `targetRole` 报「记录坏」，`--role=` 只核该角色、缺省对账
当前角色 + 跨角色 adopted。归档不隐藏生效记录：`records-archive/` 参与读模型，生效 adopted 不归档、
purge 不删唯一引用。slug 同 vendor loader 文法（kebab、禁纯数字/YAML 布尔、≤64）。
**可选参考背景（2026-10-23）**：`/cultivation correct|suggest|enact` 接受可选的
`--context=<base64url(ref JSON)>` 与 `--work=<uriEncoded>`（`enact` 另支持 `--slug=<slug>` 与 `--` 选项终结符；GUI 培养面板与原位卡片发出；不带 flag 的旧语法逐字不变）。命令只带引用
（session/成品 path + turn/address），**host 读后**把自包含 `contexts`（kind/ref/title/at/turn/excerpt/
truncated）写进记录 frontmatter；客户端只做预览。有背景或 `--work=` 时正文可空（方法正文回落为期望句）；
两者都无仍必填。
成品只认 `kb/deliverables-index.json` 条目；host 读不到就不落记录。背景随记录共享、相关角色可见；
只取用户/助手文字（排除 tool/reasoning/checkpoint）。teammate 会话只做背景源：记录按 Lead（CEO）身份
记账，成员继承 CEO 的方法层——指向成员名的 suggest 改不到该成员。机制判据 =
`tests/host/cultivation/cultivation-context.spec.ts` 与 `tests/client/cultivation/`。

**生效边界按面**（依据 = vendor 源码 + [2026-09-24 活体探针](../../notes/archived/feature/2026-09-24-twin-cultivation.md)）：

| 改动面 | 生效时点 | 依据 |
|---|---|---|
| persona / 组合文件（工具行、skill 根） | **新会话**（运行中的会话保持自己的 generation）；⚠ **新增依赖模块 / 新行解析时还须重启观察窗**——2026-09-29 实测：旧进程上新开会话仍是 25 工具（无 `web_search`），重启后 27 工具含之（该轮两个变量同时变，故取稳妥口径） | vendor `agent-preset` 的 preset stamp 机制；**活体已跑**（2026-09-29 联网整治，见 [role-web-access](../../notes/archived/feature/2026-09-29-role-web-access.md)） |
| skill 正文（`SKILL.md` body，含方法层） | **同会话下一轮**（`get()` 每次读盘） | 活体实证（日志工具结果层）+ vendor 源码一致；**修正** 2026-09-22 U1"只有新会话变"（U1 量的是模型转述） |
| skill 条目（增删改名，含方法层） | 下一轮（pre-step digest 重算 → 替换目录注入）；2026-10-13 实测 watcher 连**运行中会话**的 catalog 都会刷新（探针 NOTE 行） | vendor skill digest；培养决定 = [twin-cultivation](../../notes/archived/feature/2026-09-24-twin-cultivation.md) |
| 方法层撤回（`revoke` 删目录） | 删除后新会话不再加载；已加载进历史的正文不回改（append-only） | 2026-10-13 机制探针 |

**培养验收**：完整完成定义 = [preset-change-definition skill](../../.agents/skills/preset-change-definition/SKILL.md)（次序/最小证据/场景义务的唯一家；`pnpm test`/`preset-smoke`/场景义务都在那里）。本段只补“培养内容”特有的一条：最小证据按 skill + [tests/README](../../tests/README.md) 的改动面选择，行为质量抽检走 Eval 车道与 [probe-smoke](../../checks/lanes/probe.entry.ts) 连通档（~6s）。方法层机制改动另跑
`tests/host/cultivation/` 与 `checks/lanes/ui-scene.entry.ts`（keyless 真 boot；
判写隔离前先钉 `DSH_PERMISSION_MODE=workspace-write`——本机 Seatbelt 禁用时 env.sh 的
danger-full-access 处方会让围栏缺席，这是机器条件不是机制缺口）。

**学习载体 = workspace journal 唯一**（`kb/<role>/journal/`，经工具调用进日志）。
提升回路 = **人读 journal → 提炼 → 写进 pack skills**：只采纳有证据的教训、不自动提升、
单人维护者的 bus factor 写进风险；
提升文本只写方法论、不含公司事实与出处（出处留收尾 Note，pack 换公司可复用）。
**[分身运行时自改 skill 已否决](../../notes/rejected/feature/2026-09-24-runtime-self-modifying-skills.md)**；写隔离实测（2026-10-13）：**workspace-write 部署下**
分身 fs 写方法层被沙箱拒（`[sandbox: file access denied]` 活体留证），danger-full-access
部署无围栏——不宣称绝对隔离；采纳/拒绝/撤回/验证只走 `/cultivation` 人侧命令
（不经模型、run 进会话日志），模型无此工具；多节点见 [Part 2](../../notes/implemented/architecture/2026-12-19-part2-multi-node-ux-and-collaboration-polish.md)。 [2B 修复](../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)
