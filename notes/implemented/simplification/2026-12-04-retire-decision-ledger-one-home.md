# Agent Note: 彻底退役决策台账（decisions.md）与 D# 编号制，回归 DSH one home per fact

Status: implemented

> Owns: `checks/gates/retired-path.mjs#RETIRED_PATH_PREFIXES`
> Pin: `tests/checks/adr-lookup-consistency.test.mjs`
> Supersedes: notes/archived/process/2026-11-14-decision-ledger-unification.md（完整取代并归档；同时部分取代 notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md 中保留 6 域决策台账与 ledger-routing 门禁的部分）

> 现行载体 = [docs/AGENTS.md](../../../docs/AGENTS.md) · [docs/README.md](../../../docs/README.md) · [checks/gates/retired-path.mjs](../../../checks/gates/retired-path.mjs) · [否决护栏](../../rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md)。

## 问题

尽管此前已把原决策台账（原 `decisions.md`，已退役）压成纯路由双表（[归档件](../../archived/process/2026-11-14-decision-ledger-unification.md)）并在 [adr-lineage-dsh-native-ssot](../process/2026-12-04-adr-lineage-dsh-native-ssot.md) 中将其按 6 域分节、口头收紧新 D 号准入，全仓一手审计暴露出它与 `vendor/dsh` 根本原则 **one home per fact** 存在不可调和的结构矛盾：

1. **没有代谢出口，数学上必然单调膨胀**：原台账门禁强制自增编号永不删除、永不跳号、退役项永久占位，同时又强制所有现行行持续维护活载体链接。该文件已达 22 KB 且仅靠一次补链与分域就膨胀 3 KB，按原 32 KB 拆 6 文件触发器演进最终只会退化成自己刚在 [rejected 护栏](../../rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md) 里否决掉的平行分域 ADR 目录。
2. **本质仍是高维护税的手写半残 Index / 第二事实源**：72 条现行条目中仅 41 条指向活跃 `implemented/` Note（不足全库活跃 Note 的三分之一），另 31 条只是对现行合同、政策或门禁的一句话重复摘抄；维护者一边在 [docs/AGENTS.md](../../../docs/AGENTS.md) 禁集中 `INDEX.md`，一边却供养着一份要手工同步摘要、376 行专用门禁与 400+ 行单测的集中台账。
3. **「删不掉」的耦合假设经实测不成立**：剔除冻结历史区、构建产物与同名假阳性（如培养背景卡设计项、六维审计维度编号）后，全仓活区带锚点链接仅 18 处（活 `docs/` 中仅 5 处），活文档裸 `D#` 仅 41 处且多自带中文语义，整整一半 D 号在活文档与代码中零引用。保留 `D#` 密码黑话反而给新维护者与 Coding Agent 增加无意义的查表解密税。

## 决定

彻底删除原决策台账与 `D#` 编号路由体系，完整回归 `vendor/dsh` **one home per fact**（顶层 5 文件 + 三分区合同/指南/参考 + `notes/` 唯一 ADR 正本 + `pnpm notes:for` 动态点查）：

1. **完整移除原台账与专用门禁**：
   - 删除原决策台账文件及其专用门禁与单测（原 `ledger-routing` 门禁与单测、变异分支全量移除），活跃门禁总数净减 1，同步将 [gate-wiring.mjs](../../../checks/gates/gate-wiring.mjs) 的 `MAX_GATES` 棘轮收紧至现行门数（只降不升）；
   - `docs/` 顶层文档由 6 文件收束为 5 文件（[docs/README.md](../../../docs/README.md)、[docs/AGENTS.md](../../../docs/AGENTS.md)、[docs/architecture.md](../../../docs/architecture.md)、[docs/policy.md](../../../docs/policy.md)、[docs/testing.md](../../../docs/testing.md)）。
2. **孤语义吸收并升格为确定性守卫**：
   - 逐条核查全部 72 条现行条目的现行归属，确认 71 条已在各自活合同、总纲、活 `implemented/` Note 或门禁头注中完整承载；
   - 将唯一漏网的孤语义（原 D16：角色模型路由默认全员同模型、preset 不写 `agentOptions` 覆盖）补写进唯一合同家 [docs/contracts/presets.md](../../../docs/contracts/presets.md)，并在 [tests/presets/presets.spec.ts](../../../tests/presets/presets.spec.ts) 新增 fail-closed YAML 守卫用例（经真实 preset 注入红→绿反证），将纸面规则升格为确定性代码守卫。
3. **孤儿入链、三边 `Owns` 与活区指针全量清零**：
   - 将原仅由台账入链的 5 篇活跃 `implemented/` Note 全部挂回各自真正的唯一家（[notes/README.md](../../README.md)、[checks/README.md](../../../checks/README.md)、[docs/guides/repo-handoff.md](../../../docs/guides/repo-handoff.md)、[docs/testing.md](../../../docs/testing.md)），同步归位失去唯一非 Note 文档入链的核心 Note；
   - 归档封存被完整取代的 [decision-ledger-unification](../../archived/process/2026-11-14-decision-ledger-unification.md) 与已无本仓现行交付面的 [surface-root-unification-direction](../../archived/process/2026-11-16-surface-root-unification-direction.md)；将 [adr-lineage-dsh-native-ssot](../process/2026-12-04-adr-lineage-dsh-native-ssot.md) 的 `Owns` 改锚为 `notes/rejected/AGENTS.md` 并与本 Note 双向互链；
   - 活区 18 处台账锚点全部改写为直链对应活合同或活 Note（少跳一次），活文档、skill、活跃 `notes/rejected/`、preset 与源码注释里的台账 `D#` 密码黑话改写为自解释语义或直链唯一家；既有 `notes/archived/` 封存件正文与 `snapshots/` 零改动，`_backlog/_archive/` 正文零改动（仅同步归档卡 `2026-11-14-decision-ledger-unification.md` 的 1 行 `结论/去向` 落点路径至 `notes/archived/process/` 以满足 `backlog-liveness`）。
4. **双层防回潮闭环**：
   - 在 [checks/gates/retired-path.mjs](../../../checks/gates/retired-path.mjs) 的 `RETIRED_PATH_PREFIXES` 登记原决策台账路径退役规则，任何活文档、skill 或脚本注释再写回该路径即刻报红；
   - 升级 [tests/checks/adr-lookup-consistency.test.mjs](../../../tests/checks/adr-lookup-consistency.test.mjs) 反向断言原决策台账不存在，并统一全仓入口的 ADR 两步找法（① 所属域合同挂链 + `pnpm notes:for <path>`；② 扫 `notes/rejected/` 目录树 + `.rgignore` 默认搜活跃 `notes/`）；
   - 升级否决护栏 [parallel-adr-dir-and-generated-note-index](../../rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md)，永久封死“再建集中手写决策台账或自增 D# 编号表”，并删除 [_backlog/triggers.md](../../../_backlog/triggers.md) 中的 32 KB 拆表触发器。

## 备选方案

- **保留单页 6 域决策台账，待突破 32 KB 后机械拆成 6 个分域文件**：此前在 [adr-lineage-dsh-native-ssot](../process/2026-12-04-adr-lineage-dsh-native-ssot.md) 采用的折中方案。否决：它仍是只增不减的第二份手写摘要，且真到 32 KB 拆 6 文件即与自家否决平行分域 ADR 目录的护栏正面冲突。
- **删除活台账，但把历史 `D1–D80` 编号对照表作为只读快照封存进 `notes/archived/process/`**：否决。按 DSH 规范 `notes/archived/` 只收曾经的 `implemented` Agent Note，塞入非 Note 编号字典会污染封存语义；极低频历史考古直接用 `git show` 查历史提交即可。
- **新增不入库的 `pnpm notes:list` 按需全览 CLI 命令**：否决。遵循上游 `vendor/dsh` 删除生成索引时的同款裁决（不预铺额外渲染命令），现有 `notes/{implemented,rejected}/<class>/` 目录树 + `.rgignore` 默认活跃检索 + `pnpm notes:for <path>` 已覆盖全部发现场景。

## 后果

- **买到**：真正落实 `vendor/dsh` **one home per fact**——现在时语义只住活总纲与 `docs/contracts/*.md`，设计理由与否决只住 `notes/`，动态点查走 `pnpm notes:for <path>`；彻底消除第二份摘要同步税、只增不减增长隐患与 `D#` 黑话解密成本；活跃门禁净减 1 道并卸掉 700+ 行专用门禁与单测；原漏网的「全员同模型」规则首次获得确定性代码守卫。
- **付出与放弃的能力**：放弃全局单页静态摘要表与 `D#` 短码行级锚点；极偶尔查阅冻结档案里的历史 `D#` 编号需通过 git 历史提交（原台账末版在 `9777f975`）回溯。
- **重引入条件**：仅当 `vendor/dsh` 上游放弃 no-index / one-home 教义，或实证表明「合同原地挂链 + `notes/rejected/` 目录树 + `.rgignore` 检索 + `pnpm notes:for <path>`」无法支撑冷启动维护者与 Coding Agent 定位关键决策时，方可重议是否引入动态按需视图（仍不恢复手写静态编号台账）。
- **已核未覆盖面**：本次重构为文档、门禁、Note 元数据、preset 注释与 keyless 单测清理，不改变运行时业务代码逻辑；已跑 keyless 门禁/单测与真实 preset 挂载验证，未运行需真 LLM API Key 的行为评估或人工浏览器目视走查。

## 验证

- **原台账已清零与防回潮**：[checks/gates/retired-path.mjs](../../../checks/gates/retired-path.mjs)（`RETIRED_PATH_PREFIXES` 登记退役路径；任一活文档或脚本注释再出现该路径即报红）+ [tests/checks/adr-lookup-consistency.test.mjs](../../../tests/checks/adr-lookup-consistency.test.mjs)（反向断言原台账文件不在盘上且全仓入口维持统一 ADR 两步找法）。
- **孤语义 D16 升格守卫**：[tests/presets/presets.spec.ts](../../../tests/presets/presets.spec.ts)（任一角色或 support preset 声明 `agentOptions` 时 YAML 递归断言必红）。
- **门禁减负、Note 孤儿与封存完整性**：`pnpm verify`（`gate-wiring`、`doc-taxonomy`、`doc-budget`、`md-links`、`bare-path`、`retired-path`、`notes-format`、`notes-supersession`、`notes-archive-seal`）、`pnpm test:checks`、`pnpm notes:audit --strict`、`pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm dup` 及 `preset.entry.mjs` 真挂载检查。
