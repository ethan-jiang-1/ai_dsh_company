# Agent Note: 引入集中生成式 Note INDEX.md、文件内 Domain 头与平行分域 ADR 目录

Status: rejected — 否决集中生成式 Note INDEX.md、文件内 Domain 头与平行分域 ADR 目录；遵循 vendor/dsh 原生 SSOT（合同挂链 + 活跃目录树 + notes:for）

## 问题

随着已交付与历史 Agent Notes 数量增长，以及 `docs/decisions.md` 逐步变长，开发 agent 在冷启动或改子系统前容易漏读历史“为何不选 B”的决策背景与负知识，从而产生“给 `notes/` 建一份总目录 `INDEX.md`、在每篇 Note 头部加 `Domain:` 分类标签，或在 `docs/decisions/<domain>.md` 新建按域拆分的平行 ADR 账本”的治理诉求。

## 提案

在现有 `docs/contracts/*.md` 与 `notes/{lifecycle}/{class}/` 之外，引入三件套集中索引架构：

1. 在 `notes/` 根目录或子目录维护集中式（或脚本生成的）`INDEX.md` 列出所有 Note 摘要；
2. 在每篇 Agent Note 文件头部增加 `Domain:` 等自定义多维分类字段，按域重新编目；
3. 在 `docs/decisions/` 下新建平行分域 ADR 目录（`docs/decisions/<domain>.md`），替代或并行于 `docs/decisions.md` 汇总各域全部 ADR。

## 否决理由与证据

1. **正面违背 `vendor/dsh` 上游三项原生裁决**：唯一权威 `vendor/dsh` 已先后明文裁定删除生成式 Note 索引（`2026-07-19-remove-generated-agent-note-index.md`：“生成式索引成为合并冲突磁铁且逼迫维护者每次同步”）、否决文件内分类标签头（`2026-06-20-agent-note-classification.md`：“分类必须编进路径双轴，文件内头只会漂移”），并以目录树 + 现行合同直链 + `.rgignore` 屏蔽归档作为渐进披露原语。
2. **破坏单一事实源（SSOT）并制造三方同步债**：在 `docs/contracts/*` 与 `notes/` 之间夹出一层 `docs/decisions/<domain>.md` 会制造第三本账——改子系统时既要改合同、又要写 Note、还要同步分域 ADR 页，必然滑向摘要过时或与合同打架；同时直接击穿本仓 `doc-taxonomy`（顶层 6 文件 + 三分区最大深度 2 + 禁分区子 README）与 `notes-tree`（明禁 `INDEX.md`）既有门禁（D34）。
3. **破坏既有引用锚点且迁移税高**：拆散或废弃 `docs/decisions.md` 会打断全仓既有的 `#dN` 锚点链接与大量 `D#` 简称沟通坐标；给百余篇既有活跃 Note 补写 `Domain:` 头则毫无必要，本仓已有机器校验的 `Owns` / `Pin` / `Supersedes` 三边与 `pnpm notes:for <path>` 按路径现算能力。

## 备选方案

- **已采用（`vendor/dsh` 原生 SSOT + `docs/decisions.md` 6 域宪法化 + 三边点查）**：
  - 现行 `docs/contracts/*.md`（及顶层合同）原地以极短指针挂靠本域核心 `notes/implemented/` 与全部活跃 `notes/rejected/`（零摘要复述）；
  - `notes/` 保持唯一 ADR 正本，仓根 `.rgignore` 默认屏蔽 `/notes/archived/`，活跃 `notes/rejected/` 直接浏览目录树即可全览；
  - `docs/decisions.md` 降维为原位按 6 域分节的跨切面宪法短锚（保持 `D1–D80` 锚点零断链，新决策默认不再发 D 号）；
  - 按源码/合同路径精确追溯依赖 `pnpm notes:for <path>`（默认仅活跃、`Owns` 精确置顶、含 `rejected/` 与合同出链反查）。

## 重启条件

- **集中 `INDEX.md` 与文件内 `Domain:` 头**：除非 `vendor/dsh` 上游放弃 no-index 教义并改变原生 Note 树规范，否则不重启；
- **`docs/decisions.md` 按域拆文件**：仅当严格执行“新 D 号跨切面严准入”后，[docs/decisions.md](../../../docs/decisions.md) 仍自然突破 **32 KB**（约 100 条活跃宪法 D 号）且单页 6 域分节明显拖慢冷启动扫描时，才按既定 6 域小节重议 1-to-1 机械拆分（拆分触发已登记在 `_backlog/triggers.md`，且届时仍不建 `notes/` 集中 `INDEX.md`）。

## 历史出处

- 历史入口链信噪比审计卡（D34 确立禁 `INDEX.md`）：[2026-10-04-doc-snr-cleanup-audit.md](../../../_backlog/_archive/settled_issues/2026-10-04-doc-snr-cleanup-audit.md)
- 现行规范与台账：[docs/AGENTS.md](../../../docs/AGENTS.md) · [docs/decisions.md](../../../docs/decisions.md)
