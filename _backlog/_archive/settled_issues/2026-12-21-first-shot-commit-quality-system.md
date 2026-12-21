---
status: 已结
opened: 2026-12-21
---

# 推敲：首次提交高质量（First-Shot Commit Quality）四层防漏体系系统补齐

> 立卡：2026-12-21 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审）— 两轮无上下文只读盲审清零全部 6 项 blocker，0 残余阻断
>
> **结论/去向**：note — [2026-12-21-first-shot-commit-quality-system.md](../../../notes/implemented/process/2026-12-21-first-shot-commit-quality-system.md)（并附负知识护栏 [2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md](../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)）

**问题与期望结果：** 三轮全仓找 bug 共 81 张（24 → 28 → 29）显示：98% 覆盖率、4430 条单测与 58/58 门禁仍拦不住新代码首次提交时的遗漏型缺陷与跨边界漂移。用户 2026-12-21 授权「系统补齐嘛，肯定是这样嘛，长期做对的这个做法 思考清楚后, 形成issue后, 按照我们这个REPO的流程落地, 静默自主推进, 遇到困难自行克服」。期望结果：建立不新增 gate、不拖慢 `pre-push`、在首次提交阶段即阻断遗漏与漂移的四层防漏体系并全量机械验证通过。
**当前情况：** 复核研究 [commit-time-quality](../research/commit-time-quality/README.md) 已完成第三轮 29 张真卡逐张归因（86% 可机械拦截、14% 可切片盲审拦截），确定四层落地方案。
**未决问题：** 无；用户已明确授权系统补齐并按本仓流程静默自主落地。
**下一步：** 按 5 个机械切片依次落地（编译期穷尽 → R1/R5 能力墙 → 首写不变量套 → escape-rate 指标校准 → 合同与 Note 收口），经独立只读子代理盲审清零 blocker 后归档本卡与研究题。

## 范围与排除项

- **纳入**：
  1. **编译期穷尽示例与硬防线**：`hub-server.ts` 终态分发改 `Record<HubMessageState, boolean>`；`collaboration-inbox.ts` 驱逐桶改 `Record<keyof CollaborationInboxSnapshot, 'meta' | 'evictable'>` 派生，新增状态/字段未处理直接编译失败。
  2. **既有 `checks/lib/company-static-audit.ts` 升级（0 新增 gate）**：R1 `must-use-boundary` 纳管 `hasMore` 历史帧/快照边界；新增 R5 `no-raw-credentials-parse` 全仓封杀唯一 owner（`tools/lib/dev/rotate-seats.ts`）之外直接读取并解析 `.credentials.yaml`；补齐正负例单测。
  3. **四类高危面首写不变量 / 差分测试套**：新增 `tests/lib/company/first-shot-invariants.spec.ts`，覆盖文档解析三方对拍、协作收件箱全字段驱逐与四桶守恒、Hub 终态与多 Hub 隔离、workspace/duty-path 安全不变量，并实跑红→绿反证。
  4. **`escape-rate-audit` 指标校准**：在 `tools/lib/repo/escape-ledger.ts` 与 `checks/audit/escape-rate-audit.ts` 中新增跨日多波次复发计数（`distinctDates`）与可执行的 **Top 10 结构债清单（`structuralDebtTop`）**，明确标注窗口发现率语义（非注入率），兼容既有 CLI 与单测。
  5. **合同、Note 与负知识护栏**：精简更新 `docs/policy.md` §P5（Feature 切片合入前 6 项遗漏只读盲审）、`docs/guides/dev-loop.md` §3（四类高危面首写不变量 + 编译期穷尽）、`docs/testing.md` §5 挂链；写 `notes/implemented/process/2026-12-21-first-shot-commit-quality-system.md` 与 `notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md`（均挂活 `docs/` 合同，严守 `doc-budget` 5% headroom）。
- **排除**：
  - 不新增 `checks/gates/` 文件（严守 58/58 封顶）。
  - 不把 diff-mutation 塞进 `pre-push`，不加归档回退自动脚本。
  - 不修改 `vendor/dsh/` 任何受控字节，不上调任何债务天花板基线。
  - 不在本卡中重写 31 个 `hostDirectFsAllowlist` 历史文件或做全仓重构（由 Top 10 结构债清单驱动后续逐文件拆深）。

## 已知与未决

- 历史 ADR 与否决边界核对（所属域合同挂链 + `pnpm notes:for checks/lib/company-static-audit.ts` + `pnpm notes:for docs/testing.md` + `notes/rejected/` 目录树）：
  - `notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md`（BUG-406/407：`pre-push` 保持秒级免重型步骤）→ 支持否决 `pre-push` diff-mutation；
  - `notes/implemented/testing/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md`（R3/R4/R5 适应度函数住 `company-static-audit.ts`）→ 本卡沿同一载体扩 R1/R5，不另建门禁；
  - `notes/rejected/` 现有 5 篇（账号层、Redis 锁、自改技能、worker profile、平行 ADR 索引）均不与本方案冲突；
  - `docs/policy.md` / `docs/guides/dev-loop.md` / `docs/testing.md` 均紧贴 5% headroom，更新时采用精炼直链策略不触 `doc-budget`。

## 方案与取舍

详见 [commit-time-quality 研究材料](../research/commit-time-quality/2026-12-21-commit-time-quality.md)：
- **为什么不选「pre-push diff 变异 + 归档回退必红」**：回测第三轮 29 卡首次提交拦截率 < 4%（27–28/29 为遗漏型缺陷/跨边界漂移），且破坏秒级 `pre-push` 预算；写进 `notes/rejected/` 防止后续重提。
- **为什么不选「新增门禁文件 + 13 大类二次复发强索 generator」**：58 门禁已封顶；13 大类过粗且只在修 bug 归档触发，对首次开发零防护。改用既有 `company-static-audit.ts`（`pnpm lint`）+ 四类高危面首写不变量 + 切片合入前 6 项遗漏盲审。

## 事实与读者

- 事实（新增/修改）：编译期穷尽表（`hub-server.ts` / `collaboration-inbox.ts`）、静态审计 R1 `hasMore` 边界与 R5 `no-raw-credentials-parse`、首写不变量测试套、`escape-ledger` 跨日多波次结构债 Top 10、`policy`/`dev-loop`/`testing` 合同条款与两篇 Agent Note。
- 唯一入口：静态规则 = `checks/lib/company-static-audit.ts`；指标 = `tools/lib/repo/escape-ledger.ts`；流程合同 = `docs/policy.md` §P5 & `docs/guides/dev-loop.md` §3。
- 读载体 / 写载体：只读源码/日志/卡池，无新增持久化盘面文件。
- 环境坏法：内容（新增枚举/字段/凭据裸解析/边界丢字段）与流程（同上下文盲区）；无路径/跨 home 环境依赖。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm typecheck` | `hub-server.ts` 与 `collaboration-inbox.ts` 穷尽表编译零错；全套 tsconfig 通过 | 任一联合状态或快照字段未在映射表声明即报 TS 缺失属性错误 |
| `pnpm test tests/tools/company-static-audit.spec.ts && pnpm lint` | R1 `hasMore` 边界与 R5 `no-raw-credentials-parse` 正负例全绿；全仓 `violations=0` | 虚拟程序读 `records`/`events` 丢 `hasMore` 或在非 owner 模块裸解析 `.credentials.yaml` 报 `FAIL [R1:must-use-boundary]` / `FAIL [R5:no-raw-credentials-parse]` |
| `pnpm test tests/lib/company/first-shot-invariants.spec.ts` | 四类高危面不变量与三方文档解析差分全绿 | 破坏终态分类、四桶去重、解析引号口径或 duty path 拦截任一不变量即变红 |
| `pnpm test tests/tools/escape-ledger.spec.ts && pnpm exec tsx checks/audit/escape-rate-audit.ts --self-test` | 跨日多波次复发计数与 Top 10 结构债清单输出准确，`--self-test` PASS | 单日批量卡误充多波次复发或 Top N 排序错误即失败 |
| `pnpm verify && pnpm test:checks && pnpm test && pnpm dup && pnpm notes:audit --strict` | 58 门禁（不增数）、`doc-budget`、`notes-format`、`notes-supersession`、`backlog-liveness` 与全量单测全绿，`vendor/dsh` 零改动 | 任一门禁红、新增第 59 道 gate、预算超 5% headroom、Note 缺三边/入链或单测失败 |

## 关闭条件

- 上述 5 项验收标准实跑全绿，回填 `## 落地证据`；
- 两篇 Note（`implemented/` 与 `rejected/`）落盘并挂回活 `docs/` 合同页，`pnpm notes:audit --strict` 硬项为 0；
- 独立只读子代理（`research`）完成盲审且 blocker = 0，状态行记 `审查：agent（独立盲审）— …`；
- `git mv` 归档本卡至 `_backlog/_archive/settled_issues/` 并随迁研究题 `commit-time-quality` 至 `_backlog/_archive/research/`，同步索引后 `pnpm verify` 全绿。

## 落地证据

- 改了哪些系统面（路径）：
  - `packages/company-pack/src/host/hub/hub-server.ts`（`HUB_MESSAGE_TERMINAL_STATE` 穷尽表）
  - `packages/company-pack/src/lib/company/collaboration-inbox.ts`（`INBOX_FIELD_EVICTION_POLICY` 与派生驱逐桶）
  - `packages/company-pack/src/host/run-bundle/bootstrap.ts`（`validateCompanyHome` 权威目录双向落入对称拦截与 `..foo` 边界）
  - `packages/company-pack/src/client/contract/attention-history.ts`（空探针消费 `probe.value.hasMore`）
  - `packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/host/hub/hub-store.ts`（收口存量 `pnpm dup` 克隆至 0）
  - `checks/lib/company-static-audit.ts`（R1 `PaginatedHistory` 调用/`for-of`/`{ ok, value }` 边界 + R5 `no-raw-credentials-parse` 词法作用域数据流检查）
  - `tools/lib/dev/rotate-seats.ts` 与 `probes/lib/orient.ts`（凭据键名解析收口至唯一 owner）
  - `tools/lib/repo/escape-ledger.ts` 与 `checks/audit/escape-rate-audit.ts`（跨日多波次 `structuralDebtTop` 与发现率语义标注）
  - `tests/lib/company/first-shot-invariants.spec.ts`、`tests/client/contract/workspace-text.spec.ts`、`tests/client/contract/attention-history.spec.ts`、`tests/tools/company-static-audit.spec.ts`、`tests/tools/escape-ledger.spec.ts`、`tests/session/orient.spec.ts`
  - `docs/policy.md`、`docs/guides/dev-loop.md`、`docs/testing.md`
  - `notes/implemented/process/2026-12-21-first-shot-commit-quality-system.md`、`notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md`
- 实跑命令与结果：
  - `pnpm typecheck`（6 套 tsconfig 全通过）
  - `pnpm test tests/tools/company-static-audit.spec.ts tests/lib/company/first-shot-invariants.spec.ts tests/client/contract/workspace-text.spec.ts tests/tools/escape-ledger.spec.ts`（全绿）
  - `pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm verify && pnpm notes:audit --strict`（全绿）
  - `pnpm exec tsx checks/audit/escape-rate-audit.ts --self-test`（PASS）
