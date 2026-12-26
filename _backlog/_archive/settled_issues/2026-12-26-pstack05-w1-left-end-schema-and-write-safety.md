---
status: 已结
opened: 2026-12-26
---

# 推敲：传统软件左头止血与权威 Schema 单源收口（P0 · 边界穿透 / 写入竞态 / 审计补洞 / 构造式建模）

> 立卡：2026-12-26 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — 独立只读子代理（interrogate）对 `70d475a3..4d8a28b5` 终审盲查得 BLOCKER=0
>
> **结论/去向**：note — 已落于 [左头单源 Schema 与写安全 Note](../../../notes/implemented/architecture/2026-12-26-left-end-schema-single-source-and-write-safety.md)（并挂入 [host-and-lib.md](../../../docs/contracts/host-and-lib.md)）
> **来源研究**：[围绕两头 Schema 与验收塑形研究题](../../research/shape-data-and-evals-pstack-05/README.md) · [全仓四切面实证基线](../../research/shape-data-and-evals-pstack-05/2026-12-26-repo-baseline-and-impact-audit.md) · [Owner 自我质询与验证计划](../../research/shape-data-and-evals-pstack-05/2026-12-26-owner-interrogation-and-verification-plan.md)
> **兄弟卡**：[W2 右头 Eval 假证止血与双编辑清理（P0/P1）](../../issues/2026-12-26-pstack05-w2-right-end-eval-integrity-and-double-edit.md) · [W3 智能体内容哈希与零误杀守卫下沉（P1）](../../issues/2026-12-26-pstack05-w3-agent-content-hash-guards-and-skill-diet.md) · [W4 维护脚本杠杆与 Skill 反官僚瘦身（P2）](../../issues/2026-12-26-pstack05-w4-maintenance-levers-and-skill-debloating.md)

**问题与期望结果：** 经全仓 261 个 TS/TSX 文件与 AST 实扫，在 2026-12-23 L1 结构减熵后，传统软件左头仍存在 4 处真实边界解析穿透（`CompanySessionPulseSnapshot` 全可选穿透、`PresentedLedger` 同目录双校验器、`DeliverablesCatalog` Host 侧漏检 7 字段、12 处裸 `JSON.parse(...) as T` 含 JSON `null` 崩溃）、2 处真实写入一致性缺陷（`hub-store.ts` `seqWatermarkPath` 唯一非原子写、`hub-seat-sync.ts` 与 `hub-pulse-sync.ts` 跨 `await` stale RMW 竞态且 `collaboration.json` 缺 `schemaVersion`）、1 处静态审计 Goodhart 绕过（10 文件 18 处 `{ [key: string]: unknown }` 绕过 `srcRecordUnknown` 且 `jsonParseAs` 未阻断）、以及 4 处逼出防御分支/强转的非判别联合类型。期望结果：按 4 个独立小切片止血并收紧棘轮，从数据结构与单一权威 Schema 根治同类缺陷。
**当前情况：** 全仓基线、向后兼容红线（循环依赖、`unsupported` 语义、`as unknown` 排除、Client 零 Zod 边界）与逐切片红→绿测试计划已论证完毕；本卡为 `待落地`（**不是实施授权**），待用户审阅拍板后开工。
**未决问题：** 无技术未决；待用户确认是否优先授权实施本卡（W1）。
**下一步：** 用户审阅本卡范围、兼容红线与测试流程计划后决定是否授权实施。

## 范围与排除项

- **范围内（4 个严格顺序、独立提交、独立验收的切片）**：
  1. **Slice W1-S1 · 4 处边界解析穿透止血**：
     - 在 `packages/company-pack/src/lib/` 下建立零依赖单一 `CompanySessionPulseSnapshot` 纯校验器与共享类型，消除 [workspace-text.ts](../../../packages/company-pack/src/client/contract/workspace-text.ts#L37-L47) 的全可选穿透与 Host/Client 双定义漂移（`src/lib/` 与 `src/client/` **严禁引入 `zod`**）；
     - 在 `packages/company-pack/src/host/ledger/` 下抽无环叶模块 `presented-schema.ts`（仅依赖 `zod` 与 null-prototype 克隆，**先判 `schema > 1 → status: 'unsupported'` 再走共享 `ledgerReadSchema.safeParse`**），由 [presented-ledger.ts](../../../packages/company-pack/src/host/ledger/presented-ledger.ts#L65-L95) 与 [presented-domain.ts](../../../packages/company-pack/src/host/ledger/presented-domain.ts#L54-L73) 共同消费，消除双校验器与 `raw as unknown as PresentedLedger`；
     - [catalog-state.ts](../../../packages/company-pack/src/host/ledger/catalog-state.ts#L44-L70) 复用 [deliverables-catalog.ts](../../../packages/company-pack/src/lib/deliverables/deliverables-catalog.ts#L285-L330) 的 `parseCatalog()`，补齐 `generatedAt`/`dir`/`kickoff`/`type`/`result`/`summary`/`metaProblem` 校验并消掉 `as unknown as DeliverablesCatalog`；
     - 修掉全部 12 处裸 `JSON.parse(...) as T`（重点用 Host 已有 `zod` 校验 [req-command.ts](../../../packages/company-pack/src/host/commands/req-command.ts#L182) 的 `ProductTypeRules`，并修复 [bootstrap.ts](../../../packages/company-pack/src/host/run-bundle/bootstrap.ts#L314-L318)、[bundle-manifest.ts](../../../packages/company-pack/src/host/run-bundle/bundle-manifest.ts#L122-L132)、[hub-store.ts](../../../packages/company-pack/src/host/hub/hub-store.ts#L186)、[governance-export.ts](../../../packages/company-pack/src/host/ledger/governance-export.ts#L217) 等遇 JSON `null` 抛未捕获 `TypeError` 的漏洞）。
  2. **Slice W1-S2 · 2 处真实写入竞态修复与 `collaboration.json` 版本化**：
     - [hub-store.ts](../../../packages/company-pack/src/host/hub/hub-store.ts#L208-L212) `seqWatermarkPath` 从非原子 `writeHostLocalText` 切换为 `writeHostAtomic`（包 `try/catch (error)` 维持 best-effort 语义并显式引用/判别 `error` 满足 R4）；
     - 抽按 `canonicalOf(workspace)` 键控的 `collaboration.json` 串行写队列，供 [hub-pulse-sync.ts](../../../packages/company-pack/src/host/company-node/hub-pulse-sync.ts#L56-L69) 与 [hub-seat-sync.ts](../../../packages/company-pack/src/host/company-node/hub-seat-sync.ts#L47-L77) 共用；`syncHubSeatSnapshot` 改为在 `await fetchImpl('/seats')` **之后**入锁重读再 merge-write（绝不持锁跨 3s 网络请求，也不阻塞只写 `collaboration-pulse.json` 的 `refreshCompanyPulseIfEnabled`）；
     - [collaboration-seats.ts](../../../packages/company-pack/src/lib/company/collaboration-seats.ts#L85-L180) 增**读宽写严**的可选 `schemaVersion`（缺省视为合法旧盘 v1、`schemaVersion: 1` 放行、其余类型/高版本 fail-closed）。
  3. **Slice W1-S3 · 静态审计 Goodhart 补洞 + 低风险降债**：
     - [company-static-audit.ts](../../../checks/lib/company-static-audit.ts#L998-L1025)：将 `{ [key: string]: unknown }` / `{ readonly [key: string]: unknown }` 纳入 `srcRecordUnknown`；将 `jsonParseAs` 排除 4 处合法 `JSON.parse(...) as unknown` 后升为棘轮；
     - 清除 14 处重复本地 `isRecord`/`asRecord`/`JsonRecord` 克隆（统一消费 [guards.ts](../../../packages/company-pack/src/lib/shared/guards.ts)）；
     - 在 `src/lib/shared/` 抽 `errorMessage(error: unknown): string` 清掉 ~74 处 `(error as Error).message`；
     - 在 `src/host/` 抽内部 `cordis-introspect.ts` 收拢 ~20 处分散的 `(ctx as unknown as ...)`，同步下调 [no-unknown-casts-baseline.json](../../../checks/lib/no-unknown-casts-baseline.json)、[static-audit-baselines.json](../../../checks/lib/static-audit-baselines.json) 与 [debt-ceiling.spec.ts](../../../tests/repo/budget/debt-ceiling.spec.ts)。
  4. **Slice W1-S4 · 4 处构造式建模收口**：
     - 将 `BundleManifestValidation`（[bundle-manifest-check.ts](../../../packages/company-pack/src/host/run-bundle/bundle-manifest-check.ts#L37-L47)）、`DutyConsultReply`/`DutyOwnerAnswer`（[duty-shell.ts](../../../packages/company-pack/src/host/company-node/duty-shell.ts#L31-L52)）、`CuratedPresetSettingsState`（[preset-picker/types.ts](../../../packages/company-pack/src/client/preset-picker/types.ts#L114-L138)）、`CultivationRecord`（[cultivation-record.ts](../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts#L39-L89) 拆出 `decision` 判别联合以消灭 line 255 `as unknown as`）收口为判别联合；顺手清理 [cultivation.ts](../../../packages/company-pack/src/host/cultivation/cultivation.ts#L535) 唯一残留 `@deprecated` 函数。
- **排除项**：
  - 不在 `src/lib/` 或 `src/client/` 引入 `zod`（守浏览器零外部依赖与包体边界）；
  - 不强行收紧必须保持全函数容错的流式/异构读模型（`tool-card.ts`、`session-events.ts`、`attention-history.ts`、`startup-settings.ts`）；
  - 不新增第 59 道结构门禁（守 `MAX_GATES = 58`），不改 `vendor/dsh/` 一字节（§P0）。

## 已知与未决

- **历史 ADR 与否决边界核对**：已核对 [host-and-lib.md](../../../docs/contracts/host-and-lib.md)、[client-ui.md](../../../docs/contracts/client-ui.md)、[data-model.md](../../../docs/contracts/data-model.md)、[2026-12-23 L1 结构减熵 Note](../../../notes/implemented/architecture/2026-12-23-l1-structural-subtraction-and-legacy-deletion.md)、[2026-12-24 盲校与棘轮 Note](../../../notes/implemented/testing/2026-12-24-blind-verifier-calibration-and-ratchet-hardening.md) 与 `notes/rejected/` 全部 6 份护栏（尤其不引入 Redis 锁、不把 diff-mutation 塞进 `pre-push`）。
- **已查实的 4 颗必避兼容雷**：① `presented-ledger.ts` 不可反向 import `presented-domain.ts`（防 ESM 循环与 TDZ，且须保留 `schema > 1 → unsupported`）；② `jsonParseAs` 必排除 4 处合法 `as unknown`；③ `hub-store.ts` 换 `writeHostAtomic` 必在 `catch (error)` 显式引用 `error` 防 R4 红；④ `collaboration.json` 加可选 `schemaVersion` 已核对 `deploy-sim.ts` 与 `inspect.ts` 100% 兼容。

## 方案与取舍

- **为什么 Host 用 `zod`、Client/Lib 用零依赖纯校验？** `zod` 已在 `company-pack` Host 侧 4 处使用，收口 Host 边界零新增依赖；而 Client 经 `tsdown` 打包且 `dsh.client.inject` 不提供 `zod`，强引会把 Zod v4 完整打进 `lib/client.js`。
- **为什么只重构 4 个类型而不全面“品牌化/类型体操”？** 遵循“最简全函数刹车”——只收紧当前逼出防御分支、`as unknown as` 或非法组合的类型，避免为了形式美学增加阅读税。

## 事实与读者

- 事实（新增/修改）：`CompanySessionPulseSnapshot` 共享纯校验、`presented-schema.ts` 单源解析、`collaboration.json` 跨写者串行锁与 `schemaVersion`、`srcRecordUnknown`/`jsonParseAs` 棘轮收紧、4 处判别联合。
- 唯一入口：`packages/company-pack/src/lib/shared/guards.ts`、`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`packages/company-pack/src/host/fs/safe-file.ts`、`checks/lib/company-static-audit.ts`。
- 读载体 / 写载体：Host/Client 运行时、Hub 存储、`company-static-audit`、`debt-ceiling.spec.ts`。
- 环境坏法：畸形/截断 JSON、JSON `null`、`__proto__` 键注入、并发异步 fetch 写竞争、高版本 schema 前向读取、进程崩溃半写入。

## 动筋骨执行流程与分层测试计划

1. **开工前基线冻结（0 改动先跑）**：
   - 运行 `pnpm exec tsx checks/audit/company-static-audit.ts --strict --strict-surplus && pnpm typecheck && pnpm lint && pnpm test -- tests/repo/budget/debt-ceiling.spec.ts`，记录基线数字（`srcAsUnknownAs=44`、`srcRecordUnknown=53`、`jsonParseAs=16(真实12)`、`baselineSurplus=0`）。
2. **逐切片红→绿施工律（每切片独立 commit，禁大爆炸单提交）**：
   - **W1-S1（边界穿透）**：先补 4 组必红负例（`readCompanyPulse([])` 与错误字段、`presented-ledger` 传 `{ schema: 2 }` 与 `__proto__`、`catalog-state` 传非字符串 `kickoff`/`dir`、`req-command`/`bootstrap` 传 JSON `null`），确认红在预期位置后再改代码至绿；跑 `pnpm test -- tests/client/contract/ tests/host/ledger/ tests/host/commands/ tests/host/run-bundle/ && pnpm typecheck`。
   - **W1-S2（写入竞态）**：先写并发竞态红测（延迟 50ms 的 `syncHubSeatSnapshot` 与 `setCompanyPulseOptIn(true)` 交错执行，确认旧代码丢失 `pulseOptIn` 必红）与 `schemaVersion: 2` 拒收红测、`seqWatermark` 原子写单测；修复至绿后跑 `pnpm test -- tests/host/hub/hub-store.spec.ts tests/host/company-node/ tests/lib/company/collaboration-seats.spec.ts tests/tools/deploy-sim.spec.ts`。
   - **W1-S3（审计补洞与降债）**：先在 `company-static-audit.spec.ts` 补 `{ [key: string]: unknown }` 拦截、`JSON.parse(s) as Foo` 拦截与 `JSON.parse(s) as unknown` 放行负例（红→绿），再清 14 处克隆、`as Error` 与 `cordis-introspect` 并收紧 `static-audit-baselines.json`/`no-unknown-casts-baseline.json`/`debt-ceiling.spec.ts`；跑 `pnpm test -- tests/tools/company-static-audit.spec.ts tests/repo/budget/debt-ceiling.spec.ts && pnpm lint`。
   - **W1-S4（4 处构造式建模）**：先为 4 组类型补编译期非法组合反例或边界单测，再改判别联合与全部消费方；跑 `pnpm typecheck && pnpm test`。
3. **收口真入口与验收权分立（§P5 不可跳过）**：
   - 重建双产物（`tools/dev/build-client.ts` + `tsc -b`）并全跑 `pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet`；
   - 跑真入口：`source tools/dev/env.sh && pnpm smoke:surface && pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --expected`（验证 Client 零打包体积退化、零 `pageerror` 与金样一致）；
   - 派**无历史上下文只读独立子代理**执行 `interrogate` 实跑破壁盲审，针对 `git diff` 实测边界与回归，blocker 未清零绝不归档。
4. **Stop-the-Line 拉停与回滚条件**：
   - 任一切片出现 `src-layering` 跨域边/环、Client 包体误拉入 `zod`、`coverage:ratchet` 低于基线、或连续两轮盲审同类回咬 → 立即停止推进下一切片，整片 revert 或退回重切边界。

## 验收标准

| 面 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| 4 处边界解析穿透止血 | `pnpm test -- tests/client/contract/ tests/host/ledger/ tests/host/commands/ tests/host/run-bundle/` | `readCompanyPulse` 拒收数组/错类型；`presented-ledger` 与 `presented-domain` 共享无环 schema 且保留 `schema > 1 → unsupported` 与 `__proto__` 防护；`catalog-state` 校验全部字段；`req-command`/`bootstrap` 遇 JSON `null` 不抛未捕获异常 | 任一畸形载荷穿透、循环依赖或 `unsupported` 退化为 `corrupt` → 红 |
| 2 处写入竞态与版本化 | `pnpm test -- tests/host/hub/hub-store.spec.ts tests/host/company-node/ tests/lib/company/collaboration-seats.spec.ts tests/tools/deploy-sim.spec.ts` | `syncHubSeatSnapshot` 与 `setCompanyPulseOptIn` 并发后双方更新均保留；`seqWatermarkPath` 走 `writeHostAtomic`；`collaboration.json` 缺 `schemaVersion` 或为 `1` 放行、其他 fail-closed | 并发丢写、非原子写回退或高版本被静默接受 → 红 |
| 审计补洞与基线收紧 | `pnpm exec tsx checks/audit/company-static-audit.ts --strict --strict-surplus && pnpm test -- tests/tools/company-static-audit.spec.ts tests/repo/budget/debt-ceiling.spec.ts` | `{ [key: string]: unknown }` 纳入 `srcRecordUnknown`；`jsonParseAs`（排除 `as unknown`）清零/入棘轮；`srcAsUnknownAs` 较基线 44 显著下降且 `baselineSurplus = 0`；`as Error` 收口 | 索引签名绕过、`as unknown` 误报或基线冗余 → 红 |
| 构造式建模与真入口全绿 | `pnpm typecheck && pnpm lint && pnpm dup && pnpm verify && pnpm test && pnpm coverage:ratchet && source tools/dev/env.sh && pnpm smoke:surface` | 4 处目标类型改判别联合且零 `as unknown as` 残留；58/58 门与全量单测、覆盖率棘轮、真入口烟测全绿；`lib/client.js` 零 `zod` 打包残留 | 任意类型错、门禁/单测/覆盖率红或 Client 误打包 `zod` → 红 |

## 落地证据

- **改了哪些系统面（路径）**：
  - W1-S1（`4b6eb723`）：`packages/company-pack/src/lib/company/session-pulse.ts`、`packages/company-pack/src/host/ledger/presented-schema.ts`、`packages/company-pack/src/host/ledger/presented-ledger.ts`、`packages/company-pack/src/host/ledger/presented-domain.ts`、`packages/company-pack/src/host/ledger/catalog-state.ts`、`packages/company-pack/src/client/contract/workspace-text.ts`、`packages/company-pack/src/host/commands/req-command.ts` 等 8 处裸 `JSON.parse as T` 清理；
  - W1-S2（`5ebd2c99`）：`packages/company-pack/src/host/company-node/collaboration-write-lock.ts`、`packages/company-pack/src/host/company-node/hub-seat-sync.ts`、`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`、`packages/company-pack/src/host/hub/hub-store.ts`、`packages/company-pack/src/lib/company/collaboration-seats.ts`；
  - W1-S3（`6a7964f1`）：`checks/lib/company-static-audit.ts`、`packages/company-pack/src/lib/shared/error-message.ts`、`packages/company-pack/src/lib/shared/guards.ts`、`packages/company-pack/src/host/shared/cordis-introspect.ts`、`checks/lib/static-audit-baselines.json`、`checks/lib/no-unknown-casts-baseline.json`、`tests/repo/budget/debt-ceiling.spec.ts`；
  - W1-S4 + 盲审修复（`5737b4b0`、`4d8a28b5`）：`packages/company-pack/src/host/run-bundle/bundle-manifest-check.ts`、`packages/company-pack/src/host/company-node/duty-shell.ts`、`packages/company-pack/src/client/preset-picker/types.ts`、`packages/company-pack/src/client/preset-picker/picker-store.ts`、`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`，及新增 `tests/host/shared/cordis-introspect.spec.ts`、`tests/lib/shared/error-message.spec.ts` 与全套红→绿单测；
- **实跑命令与结果**：
  - `pnpm exec tsx tools/dev/build-client.ts`：PASS（`lib/client.js` 零 `zod` 运行时代码）；
  - `pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm coverage:ratchet && pnpm verify`：ALL PASS（458 测试文件全量覆盖率过地板，58/58 结构门全绿，`asUnknownAs=24` / `recordUnknown=51` / `jsonParseAs=0` / `unknownCastTotal=183` / `baselineSurplus=0`）；
  - `source tools/dev/env.sh && pnpm smoke:surface`（`client-load` + `preset` ALL PASS）+ `pnpm exec tsx checks/lanes/replay.e2e.ts --all`（5/5 ALL PASS）+ `pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --expected`（ALL PASS，2 页签金样一致）；
  - 独立只读子代理（`interrogate`）对 `70d475a3..4d8a28b5` 二轮终审盲查：`BLOCKER = 0`。

## 关闭条件

Slice W1-S1 至 W1-S4 全部独立提交、经无历史上下文只读独立子代理 `interrogate` 盲审至 `BLOCKER = 0`，上表命令实跑全绿并在 `notes/implemented/architecture/` 落成带 `Owns`/`Pin` 的决定 Note 后，翻 `可关闭：是` 同变更归档进 `_archive/settled_issues/`。
