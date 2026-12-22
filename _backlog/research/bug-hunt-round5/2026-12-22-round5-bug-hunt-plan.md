---
topic: 第五轮全仓找 bug 计划与实跑记录——RE-51 / RE-31 消化 × 培养与协作深水区
intent: 提炼 RE-51 与 RE-31 七类高杀伤测试透镜，组织 7 路只读侦察横扫培养、协作、委派守卫、Client UX 与 Host 围栏/门禁，实跑复现并向 _backlog/bugs/ 立卡 52 张（只报不修）
---

# 第五轮找 bug 计划与实跑记录（2026-12-22）

> 基线 HEAD：`3c3d0a0f`（第四轮 21 张 BUG-926..946 已收口；`Next BUG ID = 947`）。
> 约束：**只报不修**，本轮不改任何 `src/`、`tests/`、`checks/`、`tools/` 或 `docs/` 生产代码。

## 1. 消化 RE-51 与 RE-31 提炼的七类找 Bug 武器

源自仓外手册 `ai_dev_harness_testing/20-deliverables-classics-craft/re-51-tests-as-data-and-constrained-dsls` 与 `20-deliverables-classics-dynamic/re-31-dynamic-verification-weapons`：

1. **双解析器分裂（`ParseGap` / Tool-Call Smuggling — RE-31 Ch.02 & Ch.07）**：守门解析器 vs 真实执行器、Client 命令拼接器 vs Host 解析器、多段路径/转义/大小写/重复键/空白回退差异。
2. **有损投影与 Printer↔Parser 往返不对称（RE-51 Ch.03）**：Client 构建器放行而 Host 拒收、Host 落盘后读端判损坏、UI 投影丢关键字段、截断劈裂 UTF-16 代理对、主键前缀截断碰撞。
3. **副作用漏洞与非幂等（RE-31 Ch.05 & Ch.07）**：空操作/只读路径建目录、副作用先于幂等状态落盘、异常回滚缺 CAS 校验、基线写失败吞返回值并锁死内存状态、租约无 fencing 误杀活 worker。
4. **跨边界与权限撤除（`RES-REM` — RE-31 Ch.07）**：省略参数绕过子会话归属校验、`vp-eng` 别名防冒充绕过、原型链键 `in` 绕过白名单、`DSH_HOME` 权威子目录遗漏、symlink 绕过读取围栏。
5. **代数与边界不变量（RE-31 Ch.03）**：`NaN`/`Infinity`/负 `attempts`/`turn: -1`/JSON `"null"`、满额 cap 静默驱逐活项、水位损坏折 `0`、比较器不反对称。
6. **有状态序列、并发竞态与取消传播（RE-31 Ch.03 & Ch.05）**：唤醒瞬间 abort 死锁、排队 `threadTails` 不响应 abort、abort catch 误调可变 `plan()`、并发双根丢更新、时钟偏移复活墓碑、组件切作用域未重置与 disposer 泄漏。
7. **门禁与验证器元漏洞（RE-51 Ch.05 & RE-31 Ch.01/07）**：聚合器把子门禁 `exit 1` 放行成 `PASS`、不可信 manifest 覆盖可信 register、空集合 truthy 导致真空 `PASS`、`node --eval` 绕过证据门禁、裸 `JSON.parse` 崩溃。

## 2. 七路侦察范围与分工

| 路 | 覆盖域 | 重点武器 |
|---|---|---|
| Scout A | 培养 Host & Lib（`host/cultivation/*`、`lib/cultivation/*`） | `EACCES` 吞错、恢复日志、上下文权限与 symlink、写读往返 |
| Scout B | 培养 Client & 动作面（`client/cultivation/*`、`cultivation-actions.ts`、`inline-coaching-overlay.tsx`） | Printer↔Parser 往返、Unicode 代理对、异常冻结、跨作用域泄漏 |
| Scout C | 协作 Hub & 同步（`hub-server/store`、`hub-docs`、`hub-duty`、`outbox`、`pulse/seat-sync`、`collaboration-inbox`） | 墓碑/时钟偏移/双根并发、租约 fencing、退避与驱逐不变量 |
| Scout D | 协作 Duty / 会诊 / 路由（`duty-*`、`consult-http`、`notice-router`、`owner-answer-relay`、`provider`） | abort/死锁/超时、先写后去重、错路由、协议 `ok:false` 漏检 |
| Scout E | 委派 / 守卫 / 脉冲 / 工作流（`host/delegation/*`、`lib/delegation/*`） | `RES-REM`、花名册解析、pulse 状态机、disposer 泄漏 |
| Scout F | Client UX / 决策双闸 / 页签 / 接线（`client/ux/*`、`client/tabs/*`、`client/wiring/*`、`client/contract/*`） | 原型链 `in`/下标查找、URI 穿越、null 边界、刷新遮蔽 |
| Scout G | Host 围栏 / 账本 / 工具 / 门禁（`bootstrap`、`safe-file`、`presented-ledger`、`tools/lib/dev/*`、`ci-security-gates/*`、`fix-evidence`、`release-ready`） | 权威子目录、门禁 fail-open/真空假绿、双 schema 回归、大小写分裂 |

## 3. 本轮实跑结论

- **立卡总数**：52 张独立根因缺陷卡（`BUG-947` .. `BUG-998`），`status: 调查中`，零生产代码改动。
- **验证方式**：使用 `runtime/tmp/round5/verify-batch{1..10}.ts` 与 `verify-hub-docs.ts` 对核心纯函数、SQLite `HubStore`、临时目录 `hub-docs` bridge、`cultivation` 存储/恢复/上下文与 `ci-security-gates` 子脚本逐批实跑红证（具体输出回填在各卡 `## 复现` 节）。
- **最高产发现面**：
  - 培养（16 张：`BUG-947..962`）：`EACCES` 吞错击穿 BUG-090、`recoverPendingRevoke` 误删日志、省略 `parentSessionId` 绕过子会话校验、`catalog.json` symlink 任意读、UTF-16 代理对 `URIError`、`--context=` 参数走私、表单异常永久冻结。
  - 协作（15 张：`BUG-963..977`）：`hub-docs` 6 类同步/墓碑/并发/时钟偏移/丢更新缺陷、`recoverClaimed` 误杀活 worker 并用 HTTP 200 吞掉真答复、负 `attempts` 零退避风暴、`isSettledInboxEntry` 驱逐活 `needs-owner`、`ownerTextFallbackOrigin` 错路由、`duty-shell` 死锁与排队 abort 挂起、`notice-router` 先写后去重与空白 `consultId` 丢答复、`provider` 忽略 `acked` 失败。
  - 安全门禁与权威边界（P0 集中：`BUG-991..993`）：`validateCompanyHome` 漏封 `profiles`/`skills`/`attachments`/`duty-workspace`、`ci-security-gates/run-gates.ts` 对子门禁 `exit 1` 放行 `PASS`、`g-b1-artifact` 允许不可信 `manifest.net` 覆盖 `register.jsonl`。

## 4. 根因聚类（供后续修复排期，不代表已授权）

| 组 | 卡 | 共同根因 | 建议优先级 |
|---|---|---|---:|
| A · 培养 Host / Storage / Context | 947–955 | fail-open 吞错、恢复缺保守策略、上下文权限与往返校验断裂 | 1 |
| B · 培养 Client ↔ Host 往返 | 956–962 | Printer↔Parser 规则漂移、异常未入 `finally`、单槽状态与硬编码 `reachable` | 1 |
| C · 协作 `hub-docs` 同步 | 963–968 | 基线写入/删除顺序错乱、双根缺冲突检测、跨机时钟直比 | 1 |
| D · 协作 Hub / Outbox / Inbox / Duty | 969–977 | 租约缺 fencing、边界值与驱逐不变量失守、abort 传播与 `ok:false` 漏检 | 1 |
| E · 委派 / 守卫 / 脉冲 / 工作流 | 978–984 | 守卫归一化分叉、枚举扩展漏同步、工作流前后台混同、disposer 泄漏 | 2 |
| F · Client UX / 原型链 / URI / 接线 | 985–990 | 普通对象 `in`/下标查找、URI 仅拒 `/`、`null`/截断边界崩溃 | 2 |
| G · Host 围栏 / 账本 / 门禁 / 解析 | 991–998 | 权威子目录缺项、门禁非 fail-closed/真空假绿、双 schema 回归 | 1 |

## 5. 未入卡候补（供下轮继续复验或合并修复时顺手排查）

- `tools/lib/dev/team-migration.ts:74-162`：`planTeamMigration` 跟随 symlinked `recordsDir`/`methodsDir`，`applyTeamMigration` 漏检父目录/嵌套 symlink 且无回滚。
- `host/run-bundle/lease.ts:206,272-286` 与 `tools/lib/dev/rotate-seats.ts:75-100`：`wx` 锁零字节竞态误删活锁、空锁 30s 永久死锁、`finally` 无所有权校验删锁。
- `host/workspace/workspace-doors.ts:135,156`：冷会话 hydrate 竞态复活已删门。
- `host/startup/startup-watch.ts:135-146`：父目录与目标同时不存在时漏监听。
- `host/ledger/governance-export.ts:123-145`：读取/复制 `exports/ledger.json` 与 `methods` 缺 symlink 校验。
- `host/ledger/catalog-state.ts:55-68`：接受空白 `final.md` 且未校验路径形貌。
- `host/cultivation/cultivation-storage.ts:190-225`：`migrateLegacyMethodLayers` 漏检 `<profile.name>` symlink。
- `host/cultivation/cultivation.ts:1227,1253-1257,1360-1370`：`emitSuggestionReceipt` 在 commit 后无 `try/catch`；`reasonLine` 放行 `\0` 致未捕获异常。
- `host/delegation/no-progress-gate.ts:68-84,190-193,270-277`：`canonicalJson` 撞 `BigInt`/循环引用与 `Date`/`Map`/`Set` 碰撞；`hardStopPending` 遇错误未清。
- `host/delegation/subagent-retry.ts:83-89,287,354-365,399-407`：丢 `last.diagnostic`、深度解析与 `seat.ts` 漂移。
- `host/delegation/company-team-mode.ts:92-130`：`agent/created` 抢跑绕过显式 opt-out。
- `host/company-node/duty-tools.ts:47`：悬空 symlink 绕过 draft-tier 写围栏。
- `host/company-node/consult-http.ts:26` 与 `duty-host.ts:105,329`：直连模式不透传 `AbortSignal` 占满槽位、`await agentPresets.list()` 后缺 `disposed` 守卫。
- `client/ux/board-decision-card.tsx:435-440`（waterfall dismiss 误清草稿）、`client/ux/company-resources.tsx:396,965`（手动刷新永久遮蔽 `baseSnap`）、`client/wiring/session-archive-fallback.ts:219-227`（`mainBefore` 恒等于 `mainNow`）、`client/preset-picker/picker-store.ts:333-348`（重载失败同步旧默认）、`client/cultivation/CultivationContextPicker.tsx:66-91`（报错保留旧成品）、`client/ux/cultivation-selection-action.tsx:59-65`（只查 `anchorNode`）。
- `lib/company/collaboration-inbox.ts:496-536,1052-1056,333-342`：排序器不反对称、`clipInboxStrings` 截断 ID 与劈裂代理对、`applySuggestionReceipt` 残留 `methodSlug`。
- `host/company-node/hub-seat-sync.ts:47-73` 与 `hub-pulse-sync.ts:182-189,215-228`：异步拉取后不重读 `collaboration.json` 覆写并发改动。

## 6. 建议下一步（RE-51 / RE-31 落地到本仓测试策略）

1. **给培养命令建 Printer↔Parser 往返属性测试**（`fast-check`）：随机生成含 emoji、`\r`、`\n`、`--flag`、超长标题、空白与控制字符的 `(role, expectation, body, scene, context)`，断言 `encode → parse` 往返不丢语义、不抛 `URIError`、不走私参数。
2. **给 `hub-docs` / `HubStore` / `duty-shell` 建小型状态机 PBT**：随机交错 `put / delete / symlink / clockSkew / recoverClaimed / abort / tick` 事件，断言三条守恒律——无静默丢更新、无墓碑复活、无死锁/挂起。
3. **给安全门禁配元探针（RE-51 Gate 05）**：为 `ci-security-gates/run-gates.ts`、`g-b1-artifact`、`g-a2-secret-scan`、`fix-evidence` 强制加“子进程 exit 1 / 空清单 / manifest 越权 / `--eval` 注入”负例探针，防门禁 fail-open。
4. **共享原语防原型链回归**：新增静态规则拦截普通字典的 `in` / 动态下标访问，统一收敛至 `Object.hasOwn` / `Map` / `Object.create(null)`。
