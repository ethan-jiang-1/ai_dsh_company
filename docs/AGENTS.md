# AGENTS.md — 文档层的规范

> 什么时候读：写/改/搬 `docs/` 下的文档、判断某事实该住哪层时。

本文件是 `docs/` 的**分层规矩唯一家**：哪层放什么、**哪层不放什么**、写多长、写完了怎么更新。
文档地图 = [docs/README.md](./README.md)；写作风格 = 根 [AGENTS.md](../AGENTS.md) 纪律表。
依据 = [骨架对齐](../notes/implemented/process/2026-11-27-docs-16-file-standard-alignment.md) · [skill 预算](../notes/implemented/process/2026-12-07-dev-skill-byte-budget.md) · [ADR 原生 SSOT](../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md) · [退役台账](../notes/implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md)。
**本文件管形状，不管事实**——现在时语义住各合同文件，本文件不复述。

## 一处事实一个家（顶层 5 文件 + 三分区）

每个事实住**该管它的那一层**；别处只链接，不复述。目录深度上限为 2（`docs/<分区>/<文件>.md`），分区目录内**不建子 `README.md`**（树本身即清单）。

| 层 | 目录 / 文件 | Job（这层管什么） | **不属于这层** |
|---|---|---|---|
| 导航 | [docs/README.md](./README.md) | 30 秒按问题路由、推荐阅读顺序与顶层书架 | 决定正文与理由（→ Note）；逐份枚举 tier 内文件（→ 目录树） |
| 架构总纲 | [architecture.md](./architecture.md) | 系统分层、组合链、Web 运行时序、四条状态轴与技术入口 | 逐行工具/文件枚举（→ 实现自己）；历史备选与理由（→ Note） |
| 政策 | [policy.md](./policy.md) | 常设规则：授权与材料性、门禁升格、自动化上限、越界写入、自主协议、维护面契约 | 操作步骤与命令（→ 指南）；机制依据（→ `notes/`） |
| 测试宪法 | [testing.md](./testing.md) | 测试分层、完成定义证据门槛、pre-push 与真入口契约 | 单次测试跑法日志（→ Note）；逐 spec 清单（→ `tests/`） |
| 规范 | [AGENTS.md](./AGENTS.md) | 文档层自身的分层、长度、单向依赖与更新规矩 | 主题事实（→ 合同层）；操作步骤（→ 指南） |
| 合同层 | [contracts/](./contracts/) | **是什么**：子系统与代码面**现在时**语义（含 [content-charter.md](./contracts/content-charter.md)、[repo-hygiene.md](./contracts/repo-hygiene.md)、[host-and-lib.md](./contracts/host-and-lib.md)、[client-ui.md](./contracts/client-ui.md) 等），随代码同 diff | 历史决策（→ Note）；迁移计划；未来设想 |
| 指南层 | [guides/](./guides/) | **怎么操作**：引导、开发环、环境与排障 runbook、演示、发布交接 | 机制依据（→ `notes/`）；枚举清单（→ 实现自己）；常设禁令（→ 政策层） |
| 参考层 | [reference/](./reference/) | **纯查表与登记**：自动生成目录、命令表、术语映射、外部材料、面例外 | 决定正文（→ Note）；主题事实（→ 合同）；手工抄写的易漂清单 |

- **单向依赖规则**：`docs/` 只依赖代码实现与已定型的 `notes/`，**禁止出现指向 `_backlog/` 的 Markdown 链接**（`_backlog/` 是上游探索与缺陷跟踪沙盒，重要结论须先升格进 `notes/` 再由 `docs/` 引用；机械门 = `doc-taxonomy`）。
- **「理由」的边界**：为什么选 A 不选 B、输掉的方案与验证指针 → `notes/`（`implemented/` 与 `rejected/`）；`docs/` 合同页**允许且要求**用极短相对链接原地挂靠本域核心 `implemented/` 与全部活跃 `rejected/` 禁区，但**绝不复述**备选推理正文。
- **不留考古脚注**：`docs/` 正文只写现在时，不写「2026-10-27 自 §X 迁出」「某轮实证删过 N 份」等变更史注记（历史归 git 与 `notes/`）。

## 长度：UTF-8 字节预算与反正文墙

字节上限唯一源 = [`doc-budget.ts`](../checks/gates/doc-budget.ts)（`DOC_BYTE_BUDGETS` 与 `SKILL_BYTE_CAP`），并禁 `AGENTS.md` 与 `docs/**` 出现单行超 350 字符的非表格/非代码块正文墙（按语义拆段或列表）。

- **棘轮语义**：只降不升；上限长期高于内容 20% 报 WARN（非阻塞）；`docs/`（除 `docs/reference/`）保留 ≥5% headroom。
- **超限处置次序**：**① 搬**（内容属别层 → 迁走，原处留指针）→ **② 压**（确属本层但可更短）→ **③ 提额**（仅前两步不成立时，在 Note 论证）。

## 更新时机与新文档

- **合同层**：随代码**同 diff** 更新；改了行为没改合同 = 谎报。
- **指南层**：步骤变了就改，不留“旧步骤 + 新注记”。
- **理由层（`notes/`）**：机制被推翻时归档或核销旧 Note 并更新所属活合同挂链；`docs/` 不叠新旧依据。
- **新文档**：先定位分区 → 放进 `contracts/`、`guides/` 或 `reference/`（顶层 5 文件封闭，不随意增建顶层文档）；tier 内文档由目录树承载，**不建集中清单**（枚举归实现，禁集中索引）。

## 负知识（本仓明确不借的）

| 不借 | 为什么 |
|---|---|
| 按时间分目录（"初始化"一类） | 必然长出烂尾层：始终为真归合同，已失真归 `notes/` 或 git（见 [docs/README.md](./README.md)） |
| 集中 `INDEX.md`、文件内 `Domain:` 头、平行分域 ADR 目录或手写集中决策台账 | 违反 one home per fact 与 no-index（[否决](../notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md) · [退役](../notes/implemented/simplification/2026-12-04-retire-decision-ledger-one-home.md)） |
| 在文档里复述枚举型清单或写死计数 | 实测多份清单同病必漂（导航文档计数禁令见 [nav-count Note](../notes/implemented/process/2026-11-16-nav-count-doc-class.md)）：家 = 实现自己或自动生成物 |
| 用物理行数当预算或完成门槛 | 行数预算反噬出单行压缩正文墙（改 UTF-8 字节）；完成门槛 = 最小真检查通过 |
