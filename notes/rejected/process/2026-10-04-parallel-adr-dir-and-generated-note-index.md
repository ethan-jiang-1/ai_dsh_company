# Agent Note: 引入集中式 Note INDEX.md、文件内 Domain 头、平行分域 ADR 目录或手写集中决策台账

Status: rejected — 否决任何集中式 Note INDEX.md、文件内 Domain 头、平行分域 ADR 目录与手写集中决策台账（含自增 D# 编号表）；遵循 vendor/dsh one home per fact（合同挂链 + 活跃目录树 + notes:for）

## 问题

随着已交付与历史 Agent Notes 数量增长，开发 agent 或维护者在冷启动或改子系统前容易产生“把全部架构决策集中汇总到一处”的诉求，进而演变为给 `notes/` 建集中 `INDEX.md`、在 Note 头部加 `Domain:` 分类标签、在 `docs/` 下建平行分域 ADR 目录，或维持一张按自增编号（原已退役的 decisions.md 与 D# 表）汇总摘要的手写集中决策台账。

## 提案

在现有 `docs/contracts/*.md`（与顶层总纲）和 `notes/{lifecycle}/{class}/` 之外，引入集中编目或台账层：

1. 在 `notes/` 根目录或子目录维护集中式（或脚本生成的）`INDEX.md` 列出所有 Note 摘要；
2. 在每篇 Agent Note 文件头部增加 `Domain:` 等自定义多维分类字段，按域重新编目；
3. 在 `docs/` 下新建平行分域 ADR 目录或手写单文件集中决策台账（按自增 `D#` 编号复述各域决定的一句话摘要）。

## 否决理由与证据

1. **正面违背 `vendor/dsh` 上游三项原生裁决与 one home per fact**：唯一权威 `vendor/dsh` 已先后明文裁定删除生成式 Note 索引（`2026-07-19-remove-generated-agent-note-index.md`：“生成式索引成为合并冲突磁铁且逼迫维护者每次同步”）、否决文件内分类标签头（`2026-06-20-agent-note-classification.md`：“分类必须编进路径双轴，文件内头只会漂移”），并以「每项事实只有一个家 + 现行文档原地直链 owning Note + `.rgignore` 屏蔽归档」在千篇 Note 规模下稳定运行。
2. **必然退化成无代谢出口的第二事实源与同步税**：在 `docs/contracts/*` 与 `notes/` 之间夹出任何手写汇总表（无论单文件还是分域多文件）都会制造第三本账——改子系统时既要改合同、又要写 Note、还要同步集中台账；只增不减的自增编号制更会导致文件单调膨胀、混杂过时波次记录并推高新维护者的 `D#` 黑话解密成本（本仓原决策台账实证已于 2026-12-04 彻底退役，见 [退役 Note](../../implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md)）。
3. **本仓已有更精准的现算与挂链机制**：`Owns` / `Pin` / `Supersedes` 三边由门禁机械校验，`pnpm notes:for <path>` 按路径实时算出主 owner 与 `rejected/` 护栏，完全无需维护第二套手写或生成式索引。

## 备选方案

- **已采用（`vendor/dsh` 原生 one home per fact + 三边点查）**：
  - 现行 `docs/contracts/*.md` 与顶层 5 文件（`README / AGENTS / architecture / policy / testing`）承载全部现在时语义，原地以极短相对链接挂靠本域核心 `notes/implemented/` 与全部活跃 `notes/rejected/`（零摘要复述）；
  - `notes/` 保持唯一 ADR 正本，仓根 `.rgignore` 默认屏蔽 `/notes/archived/`，活跃 `notes/rejected/` 直接浏览目录树即可全览；
  - 按源码/合同路径精确追溯依赖 `pnpm notes:for <path>`（默认仅活跃、`Owns` 精确置顶、含 `rejected/` 与合同出链反查）。

## 重启条件

- 仅当 `vendor/dsh` 上游放弃 one-home / no-index 教义，或实证表明「合同挂链 + 活跃目录树 + `.rgignore` 检索 + `pnpm notes:for <path>`」无法支撑冷启动维护者与 Coding Agent 定位关键决策时，才允许重议是否增加不入库的按需终端视图（仍不恢复提交进 git 的手写静态台账或生成式 `INDEX.md`）。

## 历史出处

- 历史入口链信噪比审计卡（确立禁 `INDEX.md`）：[2026-10-04-doc-snr-cleanup-audit.md](../../../_backlog/_archive/settled_issues/2026-10-04-doc-snr-cleanup-audit.md)
- 原决策台账退役裁决：[retire-decision-ledger-one-home.md](../../implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md)
- 现行规范：[docs/AGENTS.md](../../../docs/AGENTS.md) · [notes/README.md](../../README.md)
