# Agent Note: 首次提交高质量（First-Shot Commit Quality）四层防漏体系

Status: implemented

> Owns: `checks/lib/company-static-audit.ts#findRawCredentialsParseViolations`
> Pin: `tests/tools/company-static-audit.spec.ts`
> Supersedes: 无

## 问题

三轮全仓找 bug 共产生八十余张缺陷卡，而仓库同期已具备高覆盖率、数千条单测与满编结构门禁。逐张回溯第三轮缺陷首次引入提交后发现：绝大多数逃逸缺陷属于**遗漏型缺陷（Faults of Omission）与跨边界漂移**——例如漏分类状态枚举、漏纳入预算驱逐字段、漏调写闸或绕过唯一凭据解析原语、流式适配器丢弃 `hasMore`、双投影文档解析器口径漂移。由于 AI 开发代理在同一上下文里同时编写实现与单测，实现时漏掉的分支在自写单测里必然同步缺失，单靠覆盖率或事后归档检查无法在首次提交时拦截。

## 决定

建立不新增 `checks/gates/` 文件（严守门禁封顶）、不拖慢秒级 `pre-push`、专治首次提交遗漏的四层机械防漏体系：

1. **编译期穷尽与单一源**：状态枚举与结构体字段分发采用 `Record<Union, ...>` / `satisfies Record<keyof T, ...>`（落点示范 = `packages/company-pack/src/host/hub/hub-server.ts` 的 `HUB_MESSAGE_TERMINAL_STATE` 与 `packages/company-pack/src/lib/company/collaboration-inbox.ts` 的 `INBOX_FIELD_EVICTION_POLICY`），新增枚举或字段未分类直接编译失败；派生清单禁止手抄。
2. **既有 `company-static-audit.ts` 的 R1 / R5 能力墙升级（`pnpm lint` 执行）**：
   - **R1 `must-use-boundary`** 纳管 `PaginatedHistory`（含 `hasMore` 的调用返回值与 `for` / `for await` 循环项），阻断消费 `records` / `events` 却丢弃 `hasMore` 的适配器漂移；
   - **R5 `no-raw-credentials-parse`** 全仓扫描 `packages/`、`tools/`、`checks/`、`probes/`，禁止除唯一凭据 owner（`tools/lib/dev/rotate-seats.ts`）之外的任何模块直接读取并裸解析 `.credentials.yaml`，并同批收口 `probes/lib/orient.ts` 的手写凭据键解析至 `credentialKeyNamesFromCredentialsText`。
3. **四类高危面首写不变量契约**：写入 `docs/guides/dev-loop.md` §3。凡首次编写或修改以下四类高危面，同 diff 必交付一条对应不变量或差分测试（落点 = `tests/lib/company/first-shot-invariants.spec.ts` 与 `tests/client/contract/workspace-text.spec.ts`）：
   - ① 状态机 / 账本 / 生命周期（穷尽分类、互斥态、早退清理）；
   - ② 双投影 / 适配器 / 解析器（同输入跨层对拍、投影合并单调性）；
   - ③ 写闸 / 路径围栏 / 权限边界（双向重叠对称性、`..`/duty-path 拒绝）；
   - ④ 多端 / 多 Hub / 并发去重（双实体隔离、跨 Hub 不吞并）。
4. **Feature 切片合入前只读对抗盲审 + 度量校准**：
   - `docs/policy.md` §P5 盲审范围扩至新 feature 切片与高危四面合入前，由无历史上下文的只读子代理对照 **6 项遗漏清单**产出具体反例输入（不打分）：① 遗漏分支与半态；② 早退与取消清理；③ 兄弟调用点绕过原语；④ 边界丢字段；⑤ 多实体串扰；⑥ 同态假强测；
   - `tools/lib/repo/escape-ledger.ts` 与 `checks/audit/escape-rate-audit.ts` 明确标注窗口发现率语义（按开卡日期计，不等同注入率），新增跨日多波次复发筛选与 **Top 10 结构债清单（`structuralDebtTop`）**，替代单日批量噪音热点墙。

## 备选方案

- **将 AST diff-mutation 放入 `pre-push` 并把「归档回退必红」作为第一抓手**：已否决，详见 [rejected Note](../../rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)。回测第三轮首次引入提交拦截率极低（无法变异未写出的分支），且破坏 `pre-push` 秒级预算。
- **按 13 大失败类对第二次复发强索 generator 资产并新增结构门禁**：13 类粒度过粗且只在缺陷卡归档触发，新功能开发全程不命中，同时触碰门禁总量封顶；改由既有 `company-static-audit.ts` 与四类高危面首写不变量承担。
- **将全部 171 个原始热点文件一律加收非 example 测试税**：覆盖全仓绝大多数源码文件，只会诱发大量形式化 waiver；改用跨日多波次 `structuralDebtTop` 聚焦 Top 10 真结构债。

## 后果

- **买到**：新增状态/字段遗漏在 `tsc` 编译期即红；适配器丢 `hasMore` 与全仓第 N 处裸解析 `.credentials.yaml` 在 `pnpm lint` 秒级即红（首跑即发现并收口 `probes/lib/orient.ts` 的凭据解析与 `bootstrap.ts` 权威目录落入方向缺口）；高危四面首次开发即落可执行不变量；feature 切片合入前用小步只读盲审替代事后百提交大扫荡；`escape-rate-audit` 仪表盘可分辨多波次结构债。
- **付出**：写高危四面与 feature 切片时需前置声明穷尽表、一条不变量测试与一次短只读盲审；历史存量 31 个 `hostDirectFsAllowlist` 文件与旧热区模块未在本轮一并重写，留待 `structuralDebtTop` 驱动后续逐模块拆深（未覆盖缺口：跨进程并发写锁与真浏览器渲染仍由既有 `company-root-process.e2e` 与 `ui-scene` 承担）。

## 验证

- 编译期穷尽：`pnpm typecheck`（删掉 `HUB_MESSAGE_TERMINAL_STATE` 任一状态键或 `INBOX_FIELD_EVICTION_POLICY` 任一快照字段即报 TS 缺失属性错）。
- R1/R5 能力墙：`pnpm test tests/tools/company-static-audit.spec.ts` 与 `pnpm lint`（虚拟程序消费 `FollowFrame.records` 忽略 `hasMore` 报 `FAIL [R1:must-use-boundary]`；非 owner 文件裸读 `.credentials.yaml` 报 `FAIL [R5:no-raw-credentials-parse]`）。
- 四类高危面不变量：`pnpm test tests/lib/company/first-shot-invariants.spec.ts` 与 `pnpm test tests/client/contract/workspace-text.spec.ts`（破坏终态分类、四桶守恒、引号对拍、跨 Hub 去重或权威目录落入拦截即红）。
- 度量校准：`pnpm test tests/tools/escape-ledger.spec.ts` 与 `pnpm exec tsx checks/audit/escape-rate-audit.ts --self-test`（单日批量卡混入 `structuralDebtTop` 或多波次排序错误即红）。
