# Agent Note: 用户可见回执只用工作区内相对位置，绝不回显主机绝对路径

Status: implemented

> Owns: `packages/company-pack/src/host/commands/req-command.ts`
> Pin: `tests/host/commands/delivery-command.spec.ts`
> Supersedes: 无

> （2026-12-09）

## 问题

一轮探索在**十个**不同站点拿到同一种用户可见泄漏：命令回执把内部路径/原始 errno 直接摊给用户。

| 站点 | 现象 | 卡 |
|---|---|---|
| `cultivation correct` / `adopt` | `EACCES … open '<home>/…md.<uuid>.tmp'` | 647 |
| `cultivation revoke` 失败 | `Permission denied: '<home>/…/methods/<role>/<slug>'` | 648 |
| `cultivation revoke` **成功** | `（删除 <home>/company/methods/<role>/<slug>）` | 659 |
| `cultivation check` 的目录不可达 / 读方法失败 | `${recordsDir}` / errno 原文 | 657 |
| `catalog` 索引写回 | `…<home>/…/deliverables-index.json.<pid>.<uuid>.tmp` | 650 |
| presented 账本写回 / 损坏告警 | `<home>/…/deliverables-presented.json` + 绝对账本路径 | 651 / 652 |
| writer lease 获取失败 | `<dshHome>/company-pack.lock` | 653 |
| `/delivery check` 缺 meta.md | `<home>/…/deliverables/<dir>` | 660 |
| `resolveDeliverablePath` 三条形状错误 | 同形（`/delivery`、`/req`、`/prd` 共用） | 660 |
| `/req check` 缺需求文档 | `<home>/…/deliverables/<slug>/drafts` | 661 |

## 决定

**用户可见回执里只出现「工作区内相对位置」或「无路径短句」，绝不出现主机绝对路径、临时文件名、原始 errno 消息。** 具体三条：

1. 路径一律写成 `.dsh-company/deliverables/<slug>/…`、`company/methods/<role>/<slug>`、`cultivation/records-archive/` 这种**相对位置**（与 `/deliverables audit` 的既有口径一致）。
2. 失败原因写成**无路径短句**：errno 码 + 一句行动建议（`host/fs/write-failure.ts` 的 `writeFailureClause`、`cultivationFailureReason`），或只给错误类名。
3. **只进主机日志**的插值不受此约束（`logHost(...,'warn',…)`、catalog 的 `warnings` 数组）——排障需要路径与 errno，删掉只会让现场消失。

## 备选方案

- **在 UI 层统一正则遮罩路径**：被否。日志、第三方消费方仍拿到脏串；且会遮掉真正有用的文件名。
- **回执完全不提路径**：被否。用户需要知道"哪个交付物/哪个方法"；相对位置既定位又不泄漏。
- **保留绝对路径但加"仅本机可见"提示**：被否。提示不改变泄漏事实，回执还会被复制进工单/聊天记录。
- **把日志也一起脱敏**：被否。与排障需求冲突；本条规则的边界就是「用户可见 vs 主机日志」。

## 后果

付出的代价：回执里的路径变短了，跨机器复制时不能直接双击打开；失败原因失去"具体哪个文件打不开"的粒度（需要看主机日志）。

买到的：十处用户面泄漏清零，且口径统一——现在所有命令族都说相对位置，用户不会在一处看到相对、另一处看到 `/Users/…`；另有一条共用归一（`writeFailureClause`）让新增命令默认合规。

## 验证

- 十处各带具名用例（见上表对应卡片）；把任一处改回 `(error as Error).message` 或 `${root}` 插值，该文件的用例会红在"文案不应包含 home/.tmp/根路径"这条断言上。
- 真浏览器：`checks/lanes/ui-scene.entry.ts --isolated --seeded` 的种盘世界里把 `records`/`methods`/`kb`/方法层任一置只读后跑对应命令，回执里出现 `/` 开头的绝对路径即回归。
- 边界回归：`governance-export` / `index.ts` 的 `logHost` 插值仍保留原文——若这些被"顺手脱敏"，排障信息就没了。
- 2026-12-15 扩面：`/company-diagnostics` 生产默认后，workspace 只显 basename，host/client 错误回显经 `sanitizeHostPath` 归一；[`client-diagnostics.spec.ts`](../../../tests/host/commands/client-diagnostics.spec.ts) 覆盖“不得出现 `/Users/...`/错误内绝对路径”。
