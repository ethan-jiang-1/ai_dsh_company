# Agent Note: _backlog/_archive 三层物理代谢与闭式冷账

Status: implemented

> Owns: `_backlog/_archive/AGENTS.md`
> Pin: `tests/checks/backlog-metabolism.test.ts`
> Supersedes: 无

## 问题

`_backlog/_archive/` 随开发持续累积至占全仓 tracked 文件数与体积约四成，且总索引与 `fixed_bugs/` 索引膨胀到数千行。若继续全量常驻磁盘，冷上下文持续挤占检索与门禁 I/O；若直接删除旧卡而不建冷索引，又会打断 `guard-red-record`、`company-root-carriers`、`retired-path`、`bug-coverage` 棘轮、`escape-rate-audit` 逃逸统计、`Next BUG ID` 单调水位，并丢失 L2 原文回溯与研究题跨池链接解析。

## 决定

参考 `ai_dsh_assitant` 的 `_backlog/_archive` 三层代谢设计并按本仓闭式合同扩展，自此按 L0 / L1 / L2 三层运行（[索引链接旧 Note](2026-12-11-archive-index-links-stay-resolvable.md) 的「正文允许腐烂」仍保留，仅扩展分池索引与冷账边界）：

1. **L0 有界热池、活跃索引封顶与 Pin 解耦**：`fixed_bugs/` 与 `settled_issues/` 默认仅保留最新 60 张卡加活文档引用钉住卡（超过 120 张软水位由 `backlog-liveness` 发出非阻塞 `WARN backlog-gc-due`）；`research/` 默认全保留，显式 `--prune-research` 才按 30 天热窗剪枝；`suspended_bugs/`、`suspended_issues/`、`legacy/` 永久豁免。`_backlog/_archive/README.md` 降为总枢并附 `_backlog/_archive/AGENTS.md` 契约门牌，六个子池各自维护 `${pool}/README.md`；活跃三池 `_backlog/{issues,bugs,research}/README.md` 移除已结摘要墙、历史交接表与归档迁移流水并接入 `doc-budget` 活跃索引上限（只设上限 `ACTIVE_INDEX_BYTE_CAP`，不设下限 `SLACK_FLOOR`）；`notes-format` 禁止活跃 `notes/implemented/` 与 `notes/rejected/` 直连可剪枝单卡或研究目录（改写逻辑 ID 并按需用 `pnpm backlog:history` 回溯），阻断 Pin 蔓延锁死 GC。
2. **L1 读写分离、紧致格式与机器只读边界（`_backlog/_archive/ledger.json` + `_backlog/_archive/escape-stats.json`）**：两者 Schema 均由 `tools/lib/repo/backlog-ledger.ts` 唯一封闭定义。核心账本 `ledger.json` 紧致排版（无零消费 `pinnedOut`、`research` 仅存 slug `string[]`、数组单行内联），仅存 `epochs`、`bugIntervals`、`nonFixedBugIds`（兼容撤回 `status: 已结` 与无 frontmatter 历史卡）、`postRatchetBugIntervals`（保护 `bug-coverage` 棘轮日期口径）、`settledIssues`、`research` 与 `watermark`，供 5 条热路径门禁零解析逃逸桶；90 天滚动窗口逃逸统计（`daily` 每天一行 / `undatedFixed` / `olderFixedCount`）拆入独立单写者文件 `_backlog/_archive/escape-stats.json`，仅由 `escape-ledger` 与 `escape-rate-audit` 消费，并由 `backlogEscapeStatsProblems` 对账累计已修卡数守恒。同时仓根 `.rgignore` 屏蔽 `/_backlog/_archive/`（由 `gitignore-shape` 门禁守卫），阻止默认全文检索与 Agent 上下文误加载 L1 JSON（历史检索走 `pnpm backlog:history`）。单一合法写者 = `tools/repo/backlog-gc.ts`（`pnpm backlog:gc -- --apply`），写入前强制 `_archive/` 干净且双文件闭式校验通过后再删 L0 文件。
3. **L2 Git 历史按需回溯**：被剪枝卡原文驻留对应 epoch 的 `parentSha` Git 对象，通过只读工具 `tools/repo/backlog-history.ts`（`pnpm backlog:history`，在 `checks-index.ts` 与 `docs/reference/surface-exceptions.md` 登记为 `query` 非面）按编号 / stem / slug 查询 L0 → L1+L2，浅克隆缺失历史对象时明确提示 `git fetch --unshallow`。
4. **门禁与审计联动**：不新增顶层门禁文件与探针（守 `MAX_GATES` / `MAX_PROBES`），将 L1 双文件闭式校验、L0-L1 非重、守恒对账、`Next BUG ID` 单调水位、`_backlog/triggers.md` 活链与非阻塞 `backlog-gc-due` 软告警并入 `checks/gates/backlog-liveness.ts`；将活跃索引上限并入 `checks/gates/doc-budget.ts`、Pin 物理路径阻断并入 `checks/gates/notes-format.ts`；并让 `guard-red-record`、`company-root-carriers`、`retired-path`、`bug-coverage`、`escape-ledger`、`escape-rate-audit` 与 `tests/repo/docs/archive-index.spec.ts` 联合消费 L0 + L1。

## 备选方案

- **只靠按年目录拆分子文件夹而不剪出磁盘**：不解决问题——所有卡仍占工作树、git clone 与全量扫描成本，`fixed_bugs/` 与 `settled_issues/` 总体积依旧线性增长。
- **直接 `git rm` 清理旧卡而不建 `ledger.json`**：不可接受——会直接击穿 `guard-red-record` 的 BUG 解析、`retired-path` 的删除拦截、`Next BUG ID` 水位记忆以及 `bug-coverage` / `escape-rate-audit` 的连续统计口径。
- **把 90 天逃逸审计指标改为仅基于 L0 热池**：被否——热池窗口一滚就会让历史失败类分布、跨波次复发热点与守卫率发生跳变失真；改为保存在独立 L1 汇总文件后指标连续保真且不逐卡膨胀。
- **把活跃索引加入常规 `DOC_BYTE_BUDGETS`、把 `escapeStats` 长期内联在 `ledger.json`，或把 `ledger.json` 再拆成 `epochs/*.json` 分片**：均被否——第一项含 20% `SLACK_FLOOR` 下限会在活跃队列清零时假红；第二项让 5 条热门禁每次被迫解析每日逃逸桶，改为拆出独立 `escape-stats.json`；第三项在紧致后 `ledger.json` 仅 ~7.5 KB 且被 `.rgignore` 屏蔽出默认上下文的前提下属于过早复杂化（会破坏单文件原子写与零目录扫描），重议触发线为 `ledger.json` 体积超过 50 KB。

## 后果

- 付出：首次剪枝前需提交源码锚点 commit 以便 L1 记录真实 `parentSha`；浅克隆环境查询 L2 原文需先 `git fetch --unshallow`；以后给 `ledger.json` 或 `escape-stats.json` 增减字段须严格通过 `tools/lib/repo/backlog-ledger.ts` 闭式解析并同步单测；活跃 Note 不再直连可剪枝归档文件而改用逻辑 ID 按需回溯。
- 买到：工作树常驻归档文件与总索引规模收口至有界稳态；活跃队列 README 永不再随归档无限膨胀；热门禁零解析逃逸桶；`Next BUG ID` 永不回退；所有门禁、具名守卫棘轮、90 天逃逸审计与 L2 原文回溯全程无缝衔接。

## 验证

- 账本区间、闭式 Schema、L0-L1 非重、覆盖与逃逸统计合并单测：`tests/tools/backlog-ledger.spec.ts`
- `pnpm backlog:gc` / `pnpm backlog:history`、脏树保护、浅克隆提示与四门禁负例端到端测试：`tests/checks/backlog-metabolism.test.ts`
- 分池索引、水位与冷账联动门禁与变异测试：`tests/tools/backlog-liveness.spec.ts`、`tests/checks/gate-mutation.test.ts`、`tests/checks/gates-negative.test.ts`
- 归档图谱可达性与跨池链接边界：`tests/repo/docs/archive-index.spec.ts`
- 仓级门禁、覆盖率生成物与逃逸审计命令：`pnpm verify`、`pnpm test`、`pnpm test:checks`、`pnpm coverage:ratchet`、`pnpm exec tsx tools/repo/bug-coverage.ts --write`、`pnpm exec tsx checks/audit/escape-rate-audit.ts --window-days 30`
