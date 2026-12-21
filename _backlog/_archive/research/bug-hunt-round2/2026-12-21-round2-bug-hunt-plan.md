---
topic: 第二轮全仓找 bug 战役计划——RE-31 五武器 × RE-51 契约/投影落到本轮新增与改动面
intent: 消化两套经典测试手册后，针对 2026-12-20 首轮审计之后新落地的多节点/部署/门禁改动面，排出可实跑的 W1–W12 探针矩阵并记实跑结论；目标 ≥20 张 P0/P1 独立根因缺陷卡，只报不修
---

# 第二轮找 bug 计划：五武器 × 契约/投影 × ≥20 P0/P1（2026-12-21）

> 状态：第二轮计划 + 实跑记录。上一轮（`BUG-797..867`）已全部修复并归档；本轮只看**修复之后**的代码现状（HEAD `303a0d9f`）与首轮之后新落地的面：S4 部署/席位轮换/备份恢复、Hub 存储与 HTTP、hub-docs 桥、值班/咨询/签核/脉搏、围栏与写闸、client 多节点 HQ、门禁与发布工具。
>
> 方法来源（仓外）：`20-deliverables-classics-dynamic/re-31-dynamic-verification-weapons`（变异 / 差分蜕变 / PBT / Fuzzing / 特征测试 + 分诊工厂 + 反博弈）与 `20-deliverables-classics-craft/re-51-tests-as-data-and-constrained-dsls`（契约数据、双投影、三域保护、Runner 元验证、多 Runner）。本仓政策唯一家仍是 [docs/testing.md](../../../../docs/testing.md)。

## 0. 读后判断：两套手册给本轮补什么

- **RE-31 的第一杠杆是「先有独立 Oracle 的输入搜索」，不是再堆例证单测。** 本仓上一轮已证明：守门谓词（`fenceVerdict` / `compliance-guards` / `write-gate`）与真实执行器（`writeTextInside` / `writeFileSync` / `openSync`）的**跨解释层分裂**是最高产 bug 源（`ParseGap` 的仓内投影）；本轮继续拿同一条输入喂「判官」与「执行器」对拍。
- **RE-31 的 PBT 与 Fuzzing 只做输入发生器**：对路径、slug、seat、notice payload、HTTP body、文件名做结构化生成与畸形变异；断言代数不变量（幂等、守恒、cap、往返）。隐式逻辑洞不指望 Fuzz Oracle，改走 Agentic review + 规格 PBT。
- **RE-31 的变异是「考测试的考试」**：拿本轮新守卫做靶向手改，看 keyless spec 是否真红；存活 = 盲区，回到源码找真 bug。变异只当探针，不单独计卡。
- **RE-31 的分诊：先 PoC 后立卡。** 一张卡 = 一条可复跑红命令 + 真输出 + 根因行号 + 同类排查；无运行态证据的不入卡；同根因多症状合并一卡，不拆卡凑数。
- **RE-51 的双投影**：同一状态须同时喂 host 路由 / 纯派生 / UTF-8 投影 / UI 静态渲染 / Hub SQLite 五层对拍（计数、桶、版本、seat 表）。**三域保护**提醒「守卫本身也是被测面」：门禁、审计、负例留证都要拿反常探针自检（故意改错 expected → 必须红）。
- **RE-51 的边界**：不造私有 DSL/表格；不把 LLM-as-Judge 用在逻辑判定；真模型/真浏览器只作发现雷达，不进本轮主战场（keyless 优先；Docker 真容器按成本后置）。
- **本仓不能照搬的**：外部 DSL 与审批快照对本仓 TS 协议层是负资产；行为评估（真模型）不是本轮找 bug 的判据；`vendor/dsh/` 零字节只读。

## 1. 本轮目标与硬规矩

1. **只找不修**：确认缺陷按 `_backlog/bugs/` 模板立卡（`status: 调查中`），不翻 `修复就绪`、不改生产代码。
2. **≥20 张 P0/P1 独立根因卡**：每张有可复跑红复现（围栏/行内 code）、真实输出、根因代码行、同类排查、失败类。P2 只记录不凑数。
3. **一根因一卡**：同根因多症状写进「同类排查」，不拆卡。
4. **先可复现再谈根因**：根因必须有代码引用/对照实验/真运行时读数；未确认的留作假设。
5. **不重复上轮**：先查 `_backlog/_archive/fixed_bugs/` 的 `BUG-797..867`（以及更早的卡），同一根因不得重复入账。
6. **收尾**跑 `pnpm verify`，确保 `backlog-liveness`、Next BUG ID 水位、md-links 全绿。

## 2. 方法 → 探针（本轮优先顺序）

| 武器 | 本仓落地 | 直接产出 |
|---|---|---|
| **差分 / 蜕变（最高优先）** | ① 判官 vs 执行器：`fenceVerdict` / `compliance-guards` / `write-gate` / `sharedDocOwner` 对同一路径的裁决与真 `writeTextInside` / `writeFileSync` 结果对拍；② host 计数 ↔ UI 派生 ↔ Hub SQLite 计数；③ `encode↔decode`、`listDocs↔sharedDocOwner`、`hub-seat-sync↔collaboration.json` 往返；④ 单机 vs 多节点两态对拍。 | 越层/往返不一致的根因 |
| **PBT / 生成器** | 随机生成路径（`../`、`\`、NUL、大小写、软链、空段、Unicode）、seat/role、slug、notice payload、`HubMessage` 状态机转移、collaboration.json 形状；断言 cap、幂等、守恒、无逃逸。 | 边界/注入/上限缺口 |
| **Fuzzing（HTTP / JSON 边界）** | 畸形 HTTP body、重复键、错误类型、超大 body、`If-Match` 边界、`/messages/:id` 畸形 id、`/docs` 路径、query 参数（负数、NaN、极大值）、long-poll 并发。 | 解析分裂/DoS/静默丢数据 |
| **变异 / 测试自检** | 对最近修过的守卫（`assertSeatStillValid`、`sharedDocOwner`、`hub-docs` 冲突裁决、`provider` ack、`hub-duty` claim、`signoff` 守卫、`rotate-seats`、`backup/restore` 校验）做靶向手改，看现有 spec 是否真红；存活 = 盲区 → 回源码找真 bug。 | 弱断言/未覆盖分支清单（找 bug 用，不单独立卡） |
| **特征 / 回归（三臂）** | 上轮修过的行为在 HEAD 是否还成立；本轮新改的每个守卫都要有「原红→修绿」；对新增守卫做回滚臂（改回旧行为必须红）。 | 回归与二义性 |
| **分诊工厂** | 每条入卡先要最小 PoC + 真实输出；按根因去重、按「用户可见损失 > 越权 > 噪音」定级；满 20 张后按根因聚类给批次建议（不修）。 | P0/P1 缺陷卡 + 批次表 |

## 3. 本轮 W1–W12 探针矩阵（`待跑` → 实跑回填）

| 波 | 被测面 | 探针示例（不是全部） | 红判据 / 产出 |
|---|---|---|---|
| **W1** | S4 部署 / 席位轮换 / 备份恢复（`tools/deploy/*`、`tools/lib/dev/rotate-seats.ts`、`hub-backup.ts`、`team.ts`、`team-migration.ts`、`docker-verify.ts`、`verify-sandbox.ts`） | token 轮换后 epoch/凭据/重启路径；`--revoke-browser` 两把 key；env 更新保留注释与权限；backup/restore 的归档校验与回滚；team launcher 的 --base 归属与 PID；team.json 迁移；docker 分档验收。 | 轮换后旧 token 仍有效/新 token 不可用；恢复丢数/越权；PID 误杀；迁移丢记录 |
| **W2** | Hub 存储 / HTTP（`hub-store.ts`、`hub-server.ts`） | seat epoch 回归、token 哈希碰撞、消息状态机（claim/renew/result/ack/cancel/recover）、seq/cursor 边界、`since` 负数/极大、`wait` 上限、并发 claim、dedupKey、分页 1000 条、`/docs` If-Match 边界。 | 状态机错转/越权读/丢消息/DoS/序号回退 |
| **W3** | Hub docs 桥（`hub-docs.ts` + `sharedDocOwner`） | tombstone 复活、冲突裁决、双根 mtime、owner 并发编辑、本地删除、路径白名单、大小写/软链、doc 版本回退、pull/push 竞态。 | 数据破坏/复活/覆写/越权写 |
| **W4** | 值班 / 咨询 / 通知 / 签核 / 脉搏（`hub-duty.ts`、`provider.ts`、`consult-http.ts`、`notice-router.ts`、`duty-*`、`owner-answer-relay.ts`、`hub-pulse-sync.ts`、`hub-seat-sync.ts`、`hub-notice-outbox.ts`、`signoff-tool.ts`） | 租约到期与 recover、claimToken 围栏、超时/取消/ack 丢失、通知去重与重放、跨席伪造、签核请求生命周期、脉搏 opt-in 状态机、seat sync 丢字段。 | 丢答/重放/错线程/伪造/默认开 |
| **W5** | 宿主围栏与写闸（`workspace-fence-rules.ts`、`workspace-fence.ts`、`compliance-guards.ts`、`safe-file.ts`、`write-gate.ts`、`runtime-guard.ts`、`bundle-manifest-check.ts`、`dangerous-roots.ts`、`session-company-root.ts`、`company-disk-independence.ts`、`cultivation-storage.ts`、`revoke-journal.ts`） | 路径大小写/软链/`..`/UNC/绝对路径/尾斜杠/空段；写闸时序；bundle manifest 损坏；危险根；席位盘嵌套；只读模式。 | 越界写/停写闸绕过/权威文件被改 |
| **W6** | Client 多节点 HQ（`company-hq.tsx`、`viewer-seats.ts`、`workspace-text.ts`、`startup-handlers.ts`、`tabs/*`、`session-chrome.tsx`、`contextual-actions.tsx`、`preset-picker`） | 四桶派生与 Hub 计数对拍；seat 存储跨工作区；状态刷新竞态；空/坏数据；`seenDuty` 去重；`request-signoff` 注入；locale 成对。 | 该显示不显示/角标错/越权显示/表单注入 |
| **W7** | 门禁 / 仓级工具（`checks/gates/*`、`checks/lib/*`、`tools/lib/repo/*`、`tools/lib/eval/*`、`tools/lib/release/*`、`tools/lib/session/motion-trajectory-oracle.ts`） | 门禁的 fail-open：空列表、缺失输入、未知类型、路径大小写/后缀、正则锚、`--live` 退 0、校准判决；release/vendor-artifacts/shipped-shape；motion oracle。 | 门禁放行坏输入/假绿/发布形状错 |
| **W8** | 发布 / 升级 / pin 事务（`pin-transaction.ts`、`readiness.ts`、`shipped-shape.ts`、`vendor-artifacts.ts`、`release.ts`） | pin 事务回滚、shipped-shape 改写运行时 JS、release 预检、`--check` 假绿。 | 发布产物错/回滚失败 |
| **W9** | 跨面差分收口 | host 写入 ↔ fence 裁决 ↔ Hub docs ↔ 客户端显示，五层计数/哈希对拍；同一份数据多 Runner 的结论必须一致。 | 对拍不一致的根因 |
| **W10** | 变异（守卫自检） | 对最近修的守卫手改看 spec 是否红；存活变异体 → 源码找真 bug。 | 盲区清单 → 真 bug |
| **W11** | 真入口 / 真容器（按成本后置） | Docker 镜像 `verify-docker --quick`；真 `HubStore` + 真 HTTP server；真 command handler；真文件。 | 只做 keyless 可复跑的；真 Docker 按预算 |
| **W12** | 收口 | 去重 → 聚类 → `pnpm verify` → 写研究记录 → 交报告（不修）。 | 批次表 + 最终报告 |

## 4. 执行顺序与预算

1. 先 W2/W3/W4/W5（纯逻辑 + 真存储 + 真文件，秒级）——上一轮最高产的是「守卫 × 执行器」和「跨文件状态机」。
2. 再 W1/W7/W8（工具面，常要临时目录与子进程）。
3. 再 W6（client 纯函数/静态渲染）与 W9 对拍。
4. W10 变异按需；W11 真入口视预算；W12 收口。
5. 每 1–2 波 `pnpm verify`；入卡前查重（`_backlog/_archive/fixed_bugs/` 与 `_backlog/bugs/`）。

## 5. 定级口径（本轮）

- **P0**：安全围栏/写闸/权威文件被绕过；凭据或私有数据泄漏；测试环境不可信；发布产物/发布门禁假绿导致坏包。
- **P1**：用户可见的数据丢失/错投、越权读、隐私泄漏、真实工作流走不通、状态不可恢复、默认开/静默失效。
- **P2**：有替代路径、影响范围小的边界/文案/显示问题。**只有 P0/P1 计入 20+ 目标。**
- 所有实跑确认的卡写进 `_backlog/bugs/`（Next BUG ID 从 868 起），最终按根因聚类给出批次表。

## 6. 本轮实跑记录（2026-12-21）

**结果：入账 28 张 P0/P1 独立根因缺陷卡（BUG-868..896；2 P0 + 26 P1，全部 `status: 调查中`、未修）**；`pnpm verify` 全绿；每张卡的 `## 复现` 命令都实跑过并回填了真实输出。

- 已跑：6 域并行侦察（deploy / hub / duty / fence / client / gates）+ 第二波 6 域纵深；真 `HubStore` + 真 HTTP server + 真文件 + 真 git 临时仓；纯函数 PBT/差分/Fuzz 探针；门禁的负例 fixture。所有候选都先实跑、再入卡。
- 未跑（本轮不宣称）：真 Docker 容器构建 / 真浏览器交互 / 真模型认证档（按预算后置）；S4-cloud（仍 blocked）。
- 没打穿：`hub-store` 随机状态机 PBT（40 seed × 400 操作）无异常；HTTP 路径/数字/body fuzz 未再找到洞；`safe-file`/`fenceVerdict` 的 2.8 万条路径 fuzz 只剩两张围栏卡；`parseCollaborationInbox` 往返无丢字段。
- 待后续：本轮只报不修；下一步由用户授权后按下面的根因聚类分批。

### 根因聚类（建议批次，不修）

| 组 | 卡 | 共同根因 | 建议顺序 |
|---|---|---|---|
| A · 路径解析 vs 内核语义 | BUG-868、BUG-884 | `resolvePhysicalPath` / `splitParts` 分段（反斜杠、软链 `..`）与内核语义不一致，围栏放行 | 1 |
| B · Hub 恢复 / 纪元 / 租约 | BUG-871、BUG-894、BUG-883 | 纪元身份随库回退；epoch 切换不 recover；续约失败后重跑 | 2 |
| C · hub-docs 同步状态机 | BUG-869、BUG-870 | 双根 `hasLocal` / 落后 baseline 未进 push 决策 | 3 |
| D · 收件箱 cap 与读回 | BUG-872、BUG-888、BUG-882、BUG-887 | cap 口径写读不一致（全局 vs 按席、`slice(-0)`、读回 cap、audit 反向点亮） | 4 |
| E · duty / 通知 / 签核语义 | BUG-893、BUG-886、BUG-892 | 失败回复当已答；journal id 文法不一致；跨工作区 self 会话 | 5 |
| F · 门禁与扫描盲区 | BUG-873、BUG-874、BUG-878、BUG-879、BUG-880、BUG-881、BUG-890、BUG-891、BUG-895、BUG-896 | 各 gate 的 fail-open（内联命令、块标量、窗口、unversioned、`\|\|`、YAML 错误泄露、Volatile 过滤、`--only`、多行守卫、CJK `\b`） | 6 |
| G · dev / deploy 启动回归 | BUG-876、BUG-877 | BUG-866/865 修复的回归（异步建文件后 chmod、ps 正则漏空格） | 7 |
| H · client 席位投影 | BUG-889 | 无 url 的 remote 在 client 被当 local | 8 |
| I · root 锚点 | BUG-885 | `blockedCodes` 不全，外层 corrupt bundle 被 inner v3 抢锚 | 9 |

> 备注：每张卡各自有独立 `## 复现`（可复跑）与 `## 根因与证据`；这里只是聚类建议，不代表已授权修复。

### 未入卡的 P2 候选（备查，不凑数）

- `boundCollaborationInbox` 的字节预算 `bucketKeys` 不含 `seenNoticeIds` / `outboundConsults`（可造 8MB inbox 令客户端读回截断）。
- `projectContextSessions` 只查直接 `parentId` 是否归档，孙代子代理仍进培养背景候选。
- `useLeadCompanySessionPulse` 在 live 投影对象存在但缺 `companySessionPulse` 时不 merge summary。
- hub-docs 无基线时 tombstone 重建用本机 mtime 比 `hub.updatedAt + 5s`（跨机时钟差 / 5s 内重建会误删合法重建）。
- `persistSyncedBaselines` 忽略 `writeTextInside` 的 false 仍推进 `lastSerialized`（写闸期间基线静默丢失）。
- `withCredentialsLockSync` 不接管死 PID 的 stale lock 且只等 5s（DSH 写者最长持锁 30s）。
- `shipped-shape.scrubDevPaths` 仍 fail-open：未闭合 `/*` 与另一处 `*/` 之间的运行时字符串被静默改写。
- `spec-duplicates` / `tests-literals` 只扫 `.spec.ts(x)`，`.test.ts` 与 `.spec.tsx` 复制不红（空集不 fail-closed）。
- `unblockCompanyWrites(owner)` 能清掉无主（lease-loss）停写锁；`restoreRecordFile` 缺 `assertCompanyWritesAllowed`。
- `kb/<role>/interface.md`（派生公开名片）不在 host-owned 写围栏，模型可伪造（设计口径待定）。
- `deriveFourBuckets` 同 `dutySessionId` ≥2 条 needs-owner 时 attention 与 inbox 行同时出现、`actionableCount` 多算。
- `DutyShell.consult` 排队期间的 abort 不被尊重：取消后仍会 `ensure`（打开/恢复值班会话）。
- `classifyDockerImpact` / docker-smoke path filter 漏掉容器入口的直接依赖（team.ts、repository-layout.ts、verify-sandbox.ts、prepare-env.ts）。
- `blank` mainView 被候选过滤 → 身份锚点跨工作区回落（`pickCompanySessionTarget`，BUG-844 修复的边角）。
- `StartupOptionsWatch.sync` 在 workspace 不可同步时不 forget 已布 watcher（dispose 前泄漏）；`hub-server.isTerminal` 不含 `sent`；`hub-notice-outbox` 同 dedupKey 换 hubUrl 不更新；`hub-seat-sync` 读-await-写无锁。

## 7. 修复结果（2026-12-21，用户授权「bug都得修啊……静默自主执行」）

**28 张 P0/P1 全部修复并归档**（`_backlog/_archive/fixed_bugs/`，status 已修）；每张有独立红→绿回归（`BUG-nnn` 标题 + `// 负例留证 2026-12-21`）与 `## 修复证据`（改动面 / 红 / 绿 / 提交）。`pnpm verify` ALL PASS；`pnpm test` 4404/4404 通过；`pnpm typecheck` 通过。

| 批 | 卡 | 修复提交 | 一句话 |
|---|---|---|---|
| A | 868, 884 | 01c44e9f | `splitPathSegments` 按平台分派分隔符；fenceVerdict 对物理/词法两个 target 双查 |
| B | 871, 894, 883 | 61974941 | HubStore seq 水位识别备份回拷换 instanceId；epoch 切换重 recover；续约 4xx → abort + settle failed |
| C | 869, 870 | 4ca94105 | hub-docs 只按 owner 根判本地删除、tombstone 后清各根投影；本地==baseline 且 hub 前进 → 留给 pull |
| D | 872, 888, 882, 887 | f18a9c7a | signoff 读回按席 cap；`room===0` 空集；outboundConsults cap 500；archive 审计只写精确 path |
| E | 893, 886, 892 | eae089d9 | 新增 failed 状态（needsOwner 优先）+ UI/locale；revoke journal 复用 isSafeRecordId；`pickSelfSeatSession` 同 cwd |
| F | 873, 874, 878, 879, 880, 881, 890, 891, 895, 896 | 8701c927 | 10 个门禁/扫描修复（见各卡）；MANIFEST 抬指纹 + divergence ⑨ |
| G/H | 876, 877, 885, 889 | e3c3eeca | `openCompanyLogStream`（不 chmod 异步未建文件）；`teamNodeCommandMatches` 共享；blockedCodes 统一判据 + expectedPack；viewerSeats remote 按 mode |

- 每批随后一个 `docs(backlog)` 归档提交（3527151f、e8abc285、c30644f0、32a54664、004985dc、c4e6d0f1、18fb17c6），归档时同步 `tests/BUG-COVERAGE.generated.md` 与两处索引。
- 顺手修了 `bugGuards` 首参提取（不扫整段调用体）——初版扫整段会因注释里的引号配平失败而漏掉 BUG-282 等旧守卫，已改用 `firstArgumentTitle` 并补 BUG-895 回归。
- 既有（非本轮引入）失败：`tests/checks/dev-instance-and-probe.test.ts` 的「dshPid 收 SIGTERM」断言在 `303a0d9f` 上已同样失败（已在 base worktree 复现，非本轮改动）；本轮未修。
- 未覆盖：P2 候选（见 §6 末尾）本轮未修。
