# Agent Note: 左头边界单一 Schema、跨写者串行原子写、静态审计补洞与判别联合收口

Status: implemented

> Owns: `packages/company-pack/src/host/ledger/presented-schema.ts#parsePresentedLedgerRecord`
> Pin: `tests/tools/company-static-audit.spec.ts`
> Supersedes: 无

## 问题

在 L1 结构减熵之后，传统软件左头仍留有四类边界失真：
- `CompanySessionPulseSnapshot` 在 Host 与 Client 各自维护形状，Client 读口按全可选宽松对象穿透；`PresentedLedger` 在 `presented-ledger.ts` 与 `presented-domain.ts` 内并存两份校验器且带强转；`catalog-state.ts` 仅校验极少字段而跳过 `deliverables-catalog.ts` 的权威解析；Host 侧残留多处裸 `JSON.parse(...) as T`，遇到 JSON `null` 或非对象载荷会抛未捕获 `TypeError` 或把坏结构透传进内部逻辑。
- `hub-store.ts` 的 `seqWatermarkPath` 是 Host 仅剩的非原子文本写入；`hub-seat-sync.ts` 与 `hub-pulse-sync.ts` 并发读改写 `.dsh-company/collaboration.json` 时无共享写锁，且 `hub-seat-sync.ts` 跨网络 `await` 复用旧文件快照，容易互相覆盖；`collaboration.json` 也缺少面向未来演进的 `schemaVersion` 字段。
- `checks/lib/company-static-audit.ts` 的 `srcRecordUnknown` 只拦 `Record<string, unknown>`，允许 `{ [key: string]: unknown }` 与单索引签名 `interface` 绕过；同时 `JSON.parse(...) as T` 未纳入零容忍阻断。
- `BundleManifestValidation`、`DutyConsultReply`/`DutyOwnerAnswer`、`CuratedPresetSettingsState`、`CultivationRecord` 仍使用平铺可选字段，迫使消费方写冗余空值兜底或在 `error` 状态漏拦并发保存。

## 决定

坚持「Host 复用既有 `zod`、Client 与 `src/lib/` 保持零外部运行依赖、不新增第 59 道门禁、不改动 `vendor/dsh/`」边界，一次落齐四项结构收敛：

1. **边界单一权威 Schema 与零裸 `JSON.parse as T`**：
   - 在 `packages/company-pack/src/lib/company/session-pulse.ts` 建立零依赖共享类型与 `parseCompanySessionPulse`（全字段 `Object.hasOwn` + 整数/枚举窄化），供 Host 投影与 Client `workspace-text.ts` 共同消费。
   - 在 `packages/company-pack/src/host/ledger/presented-schema.ts` 抽出无环叶模块（仅依赖 `zod` 与 `guards.ts`），先判 `schema > 1 → status: 'unsupported'` 再走共享 `presentedLedgerReadSchema.safeParse` 与 `cloneOwnBoolMap`（保留 `'__proto__'` 自有键并输出带字段路径的诊断错误），由 `presented-ledger.ts` 与 `presented-domain.ts` 共同消费。
   - `catalog-state.ts` 复用 `deliverables-catalog.ts#parseCatalog` 校验全部条目字段；Host 全部裸 `JSON.parse(...) as T` 统一改为 `unknown` 后经 `zod`（如 `req-command.ts` 的 `productTypeRulesSchema`）或 `isRecord` 窄化。
2. **写入一致性与 `collaboration.json` 版本化**：
   - 新增 `packages/company-pack/src/host/company-node/collaboration-write-lock.ts` 按 `canonicalOf(workspace)` 串行化同进程写者；`hub-seat-sync.ts` 在 `fetch` 之后入锁重读合并写入，`hub-pulse-sync.ts` 共用同一锁。
   - `HubStore.writeSeqWatermark` 改走 `writeHostAtomic`，仅容忍预期文件系统 errno，非预期异常原样上抛；`HubStore.resultFor` 将非对象 JSON 结果 body 统一折为 `malformed result body`。
   - `collaboration-seats.ts` 增加读宽写严的可选 `schemaVersion?: 1`（缺省与 `1` 放行，其余类型或高版本 fail-closed）。
3. **静态审计 Goodhart 补洞与基础降债**：
   - `checks/lib/company-static-audit.ts` 将单索引签名类型字面量与无继承单索引签名 `interface` 纳入 `srcRecordUnknown`，并新增零容忍规则 `R3:no-json-parse-as`（剥离多层括号并放行 `as unknown` / `as (unknown)`）。
   - 提取 `packages/company-pack/src/lib/shared/error-message.ts`、`guards.ts#asRecord` 与 `packages/company-pack/src/host/shared/cordis-introspect.ts`，消除散落强转并同步收紧基线与 `tests/repo/budget/debt-ceiling.spec.ts` 天花板。
4. **判别联合收口**：
   - 将 `BundleManifestValidation`、`DutyConsultReply`/`DutyOwnerAnswer`、`CuratedPresetSettingsState`（含 `CuratedPresetSettingsController` 的 `savingInFlight` 互斥与 `status='error'` 重试保护）、`CultivationRecord`（按 `status` 拆出 `Open`/`Adopted`/`Rejected` 三变体并在 `parseRecord` 剥离跨状态脏字段、同步窄化 `RecordInbox`）全部收口为判别联合；删除 `cultivation.ts` 中已废弃的 `@deprecated cultivationWriteErrnoText`。

## 备选方案

### 为什么不在 `src/lib/` 和 `src/client/` 直接引入 `zod`

Client 经 `tsdown` 打包成浏览器单文件，且上游 `dsh.client.inject` 不提供 `zod` 共享外部模块；若在 `src/lib/` 引入 `zod`，会把整个运行时校验库打进浏览器包。保留 Host 侧复用 `zod`、共享 `src/lib/` 与 Client 侧用零依赖纯守卫函数，既保证单源边界又守住 Client 零外部运行依赖。

### 为什么抽独立叶模块 `presented-schema.ts` 而不让 `presented-ledger.ts` 反向引用 `presented-domain.ts`

`presented-domain.ts` 已正向依赖 `presented-ledger.ts` 的合并与读取导出；反向引用会形成 ESM 循环依赖并把 Cordis/storage-domain 拖入纯文件账本模块。无环叶模块让两条读取链路共享同一份 Zod schema 与 null-prototype 字典防护且不引入循环边。

### 为什么用进程内 `Map` 队列串行化 `collaboration.json` 而不引入外部锁服务

已落地的 `notes/rejected/` 护栏明确不引入 Redis 等重型外部锁；当前竞态发生在同一 Host 进程内两个并发异步同步器之间，按规范化工作区路径键控的进程内 Promise 链即可彻底消除丢失更新且零外部依赖。

## 后果

- **买到**：Host/Client 边界畸形载荷与 JSON `null` 在入口即被拦住；`presented` 账本双链路语义与错误口径完全一致；`collaboration.json` 并发写与 Hub seq 水位落盘不再出现静默丢写或半截文件；`{ [key: string]: unknown }` 与裸 `JSON.parse(...) as T` 被静态审计永久封死；四组核心状态类型在编译期阻断非法字段组合。
- **付出**：新增 4 个聚焦叶模块（`session-pulse.ts`、`presented-schema.ts`、`collaboration-write-lock.ts`、`cordis-introspect.ts`）与 `error-message.ts`；`tests/host/contract/file-shape-agreement.spec.ts` 中 `presented-ledger` 的坏形状错误断言同步对齐为带字段路径的英文口径（`paths: expected boolean map`），以便新叶模块保持零 CJK 棘轮债务。
- **残余边界**：`hub-pulse-sync.ts` 在 `fetch` 完成后重读 `collaboration.json` 已防座位覆写，但若外部在途将其切为 `enabled: false` 仍会继续落回 `pulseOptIn`（读取侧在 `enabled: false` 时忽略该字段，无功能危害）。

## 验证

- **边界单源与坏形状**：`tests/client/contract/workspace-text.spec.ts`、`tests/host/ledger/presented-domain.spec.ts`、`tests/host/contract/file-shape-agreement.spec.ts`、`tests/host/ledger/catalog.spec.ts`、`tests/host/commands/req-command.spec.ts`、`tests/host/run-bundle/bootstrap.spec.ts`（红形态：数组/`null`/错类型穿透、高版本 `schema > 1` 退化为 `corrupt` 或 `__proto__` 键丢失）。
- **写入一致性与版本化**：`tests/host/company-node/hub-seat-sync.spec.ts`、`tests/lib/company/collaboration-seats.spec.ts`、`tests/host/hub/hub-store.spec.ts`（红形态：并发同步丢失 `pulseOptIn`、高版本 `schemaVersion` 被静默接受、watermark 遗留 `.tmp` 或非对象 result body 被放行为 `ok: true`）。
- **静态审计补洞与天花板**：`tests/tools/company-static-audit.spec.ts`、`tests/repo/budget/debt-ceiling.spec.ts`、`tests/host/shared/cordis-introspect.spec.ts`、`tests/lib/shared/error-message.spec.ts`（红形态：索引签名绕过 `srcRecordUnknown`、裸 `JSON.parse(...) as T` 未报 `R3:no-json-parse-as`、基线冗余或天花板回升）。
- **判别联合与真入口**：`tests/host/run-bundle/bundle-manifest.spec.ts`、`tests/host/company-node/duty-shell.spec.ts`、`tests/client/preset-picker/picker-store-edge-paths.spec.ts`、`tests/lib/cultivation/cultivation.spec.ts`，以及 `pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm coverage:ratchet`、`pnpm smoke:surface` 与 `checks/lanes/ui-scene.entry.ts --isolated --expected`。
