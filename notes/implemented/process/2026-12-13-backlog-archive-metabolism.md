# Agent Note: _backlog/_archive 三层物理代谢与闭式冷账

Status: implemented

> Owns: `_backlog/_archive/AGENTS.md`
> Pin: `tests/checks/backlog-metabolism.test.ts`
> Supersedes: 无

## 问题

`_backlog/_archive/` 随开发持续累积至占全仓 tracked 文件数与体积约四成，且总索引与 `fixed_bugs/` 索引膨胀到数千行。若继续全量常驻磁盘，冷上下文持续挤占检索与门禁 I/O；若直接删除旧卡而不建冷索引，又会打断 `guard-red-record`、`company-root-carriers`、`retired-path`、`bug-coverage` 棘轮、`escape-rate-audit` 逃逸统计、`Next BUG ID` 单调水位，并丢失 L2 原文回溯与研究题跨池链接解析。

## 决定

参考 `ai_dsh_assitant` 的 `_backlog/_archive` 三层代谢设计并按本仓闭式合同扩展，自此按 L0 / L1 / L2 三层运行（[索引链接旧 Note](2026-12-11-archive-index-links-stay-resolvable.md) 的「正文允许腐烂」仍保留，仅扩展分池索引与冷账边界）：

1. **L0 有界热池与分池独占索引**：`fixed_bugs/` 与 `settled_issues/` 默认仅保留最新 60 张卡加活文档引用钉住卡；`research/` 默认全保留，显式 `--prune-research` 才按 30 天热窗剪枝；`suspended_bugs/`、`suspended_issues/`、`legacy/` 永久豁免。`_backlog/_archive/README.md` 降为总枢并附 `_backlog/_archive/AGENTS.md` 契约门牌，六个子池各自维护 `${pool}/README.md`。
2. **L1 单一闭式冷账（`_backlog/_archive/ledger.json`）**：Schema 唯一由 `tools/lib/repo/backlog-ledger.ts` 封闭定义，除 `epochs`、`bugIntervals`、`settledIssues`、`research`、`watermark` 外，针对本仓补齐 `nonFixedBugIds`（兼容撤回 `status: 已结` 与无 frontmatter 历史卡）、`postRatchetBugIntervals`（保护 `bug-coverage` 棘轮日期口径）以及 90 天滚动窗口 `escapeStats`（保真 `daily` / `undatedFixed` / `olderFixedCount`）。单一合法写者 = `tools/repo/backlog-gc.ts`（`pnpm backlog:gc -- --apply`），写入前强制 `_archive/` 干净且闭式校验通过后再删 L0 文件。
3. **L2 Git 历史按需回溯**：被剪枝卡原文驻留对应 epoch 的 `parentSha` Git 对象，通过只读工具 `tools/repo/backlog-history.ts`（`pnpm backlog:history`，在 `checks-index.ts` 与 `docs/reference/surface-exceptions.md` 登记为 `query` 非面）按编号 / stem / slug 查询 L0 → L1+L2，浅克隆缺失历史对象时明确提示 `git fetch --unshallow`。
4. **门禁与审计联动**：不新增顶层门禁文件与探针（守 `MAX_GATES` / `MAX_PROBES`），将 L1 闭式校验、L0-L1 非重、`Next BUG ID` 单调水位与 `_backlog/triggers.md` 活链并入 `checks/gates/backlog-liveness.ts`；并让 `guard-red-record`、`company-root-carriers`、`retired-path`、`bug-coverage`、`escape-ledger`、`escape-rate-audit` 与 `tests/repo/docs/archive-index.spec.ts` 联合消费 L0 + L1。

## 备选方案

- **只靠按年目录拆分子文件夹而不剪出磁盘**：不解决问题——所有卡仍占工作树、git clone 与全量扫描成本，`fixed_bugs/` 与 `settled_issues/` 总体积依旧线性增长。
- **直接 `git rm` 清理旧卡而不建 `ledger.json`**：不可接受——会直接击穿 `guard-red-record` 的 BUG 解析、`retired-path` 的删除拦截、`Next BUG ID` 水位记忆以及 `bug-coverage` / `escape-rate-audit` 的连续统计口径。
- **把 90 天逃逸审计指标改为仅基于 L0 热池**：被否——热池窗口一滚就会让历史失败类分布、跨波次复发热点与守卫率发生跳变失真；改为在 L1 `ledger.json` 保存 90 天有界滚动汇总桶后指标连续保真且不逐卡膨胀。

## 后果

- 付出：首次剪枝前需提交源码锚点 commit 以便 L1 记录真实 `parentSha`；浅克隆环境查询 L2 原文需先 `git fetch --unshallow`；以后给 `ledger.json` 增减字段须严格通过 `tools/lib/repo/backlog-ledger.ts` 闭式解析并同步单测。
- 买到：工作树常驻归档文件规模与总索引体积大幅收缩且保持长期有界；`_backlog/bugs/README.md` 编号永不回退；所有门禁、具名守卫棘轮、90 天逃逸审计与 L2 原文回溯全程无缝衔接。

## 验证

- 账本区间、闭式 Schema、L0-L1 非重、覆盖与逃逸统计合并单测：`tests/tools/backlog-ledger.spec.ts`
- `pnpm backlog:gc` / `pnpm backlog:history`、脏树保护、浅克隆提示与四门禁负例端到端测试：`tests/checks/backlog-metabolism.test.ts`
- 分池索引、水位与冷账联动门禁与变异测试：`tests/tools/backlog-liveness.spec.ts`、`tests/checks/gate-mutation.test.ts`、`tests/checks/gates-negative.test.ts`
- 归档图谱可达性与跨池链接边界：`tests/repo/docs/archive-index.spec.ts`
- 仓级门禁、覆盖率生成物与逃逸审计命令：`pnpm verify`、`pnpm test`、`pnpm test:checks`、`pnpm coverage:ratchet`、`pnpm exec tsx tools/repo/bug-coverage.ts --write`、`pnpm exec tsx checks/audit/escape-rate-audit.ts --window-days 30`
