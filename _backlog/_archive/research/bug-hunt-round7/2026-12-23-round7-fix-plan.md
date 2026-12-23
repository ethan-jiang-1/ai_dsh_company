---
topic: 第七轮 70 张缺陷卡（BUG-1063..1132）的系统性修复计划——按共同根因拆 8 批，逐批红→绿→盲审→提交→归档
intent: 把 BUG-1063..1132（12 P0 + 58 P1）按依赖顺序、共享原语与爆炸半径拆成 8 个可执行批次，写清修法、测试落点、合同预检、独立盲审与停止条件；依据用户 2026-12-23 明确授权推进全部修复
---

# 第七轮缺陷修复计划：70 张卡、8 个批次（2026-12-23）

> 范围 = [活跃缺陷清单](../../../bugs/README.md) 全部 **70 张**（`12 P0 + 58 P1`，`BUG-1063..1132`）。
> 授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决。你来推动所有bug全部解决」。
> 方法 = [_backlog/methods/bug-fix.md](../../../methods/bug-fix.md)；判据 = [policy §P1-B](../../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家) 与 [§P5](../../../../docs/policy.md#p5-自主优先协议)。
> 研究底账 = [第七轮研究计划](2026-12-23-round7-bug-hunt-plan.md)。
> **排除项（防 scope creep）**：不并入无卡重构或 `vendor/dsh/` 升级（`policy §P0` 零字节铁律）；仅收口本计划点名的共享原语与对应回归测试；不主动推远端。

## 1. 仓规执行纪律（每批统一闭环）

1. **先共享原语、后批量修调用点**：同类 ≥2 处收口唯一原语（`docs/testing.md §3 第 7 条`）。
2. **真红 → 修 → 真绿（同一条可执行命令）**：每张卡必须具备可执行 vitest spec / `tests/checks/*.test.ts` 红环，标题带 `BUG-nnn` + `// 负例留证 2026-12-23`（`guard-red-record`）；禁止拿 `node --eval` 冒充修复证据。
3. **独立只读盲审（`policy §P5`）**：**全部 8 批（R7-B1..R7-B8）**提交归档前均拉起无历史上下文的只读独立子代理按 `git diff` + 四项判据盲审，blocker 清零后再归档（汲取第六轮 B8–B11 漏盲审产生回归的教训）。
4. **验证面**：
   - 每批受影响 spec 红→绿 + `pnpm typecheck` + `pnpm lint` + `pnpm dup`（改源码批）；
   - 门禁批必跑 `pnpm test:checks`；
   - Client 批（R7-B4 / R7-B6）收口时重建客户端产物（`node ./node_modules/typescript/bin/tsc -b packages/company-pack && (cd packages/company-pack && ../../node_modules/.bin/tsdown)`），并跑 `client-load.entry.ts` + `ui-scene.entry.ts --isolated --expected`；
   - 每批归档后刷新 `tests/BUG-COVERAGE.generated.md`（`pnpm exec tsx tools/repo/bug-coverage.ts --write`）并跑 `pnpm verify` 绿。
5. **归档顺序**：① 代码+测试 commit 拿 SHA → ② 独立盲审（有 blocker 先补修并复验）→ ③ 回填 `## 修复证据`（改动面 / 红 / 绿 / 提交）、`授权：`、`留痕：`、`审查：` → ④ `git mv` 入 `_backlog/_archive/fixed_bugs/` → ⑤ 更新 `_backlog/bugs/README.md` 与 `_backlog/_archive/fixed_bugs/README.md` → ⑥ 刷新 `BUG-COVERAGE.generated.md` → ⑦ `pnpm verify` 绿 → ⑧ 归档 commit。
6. **三类停止条件（`policy §P1`）**：① 输入源清零（70/70 已修归档或经证伪撤回）→ 收口六行回执；② 预算耗尽 → 自评收口并报剩余卡；③ 真卡住（撞 `vendor/dsh` 限制/机制证伪/验收无法转绿）→ 停报阻塞与证据。

## 2. 批次总表（依赖序 × P0 分布 × 留痕建议）

| 序 | 批 | 卡（数量 / P0） | 共同根因 / 核心交付 | 留痕 | 盲审 |
|---:|---|---|---|---|---:|
| 1 | **R7-B1 · FS/软链/TOCTOU/写闸顺序** | `1063(P0), 1072, 1077(P0), 1080, 1091, 1092, 1096, 1128`（8 / 2 P0） | 统一软链拒检/写闸前置/TOCTOU 回滚安全（`bundle-manifest`、`bootstrap`、`rotating-log`、`resolvePhysicalPath`、`cultivation-storage`、`governance-export`、`signoff-tool`、`team.ts ensureProfilesLink`） | commit | 必做 |
| 2 | **R7-B2 · 权限/守卫与执行器对齐** | `1064(P0), 1088(P0), 1089(P0), 1090, 1094, 1095, 1097, 1099`（8 / 3 P0） | 消除原型绕过、无 owner 写闸清空、`findIndex` 绕过、相对 cwd 分裂、异步强开、瞬时卸守卫、`verdict-hash` 越界与 `duty-*` 漏护 | commit | 必做 |
| 3 | **R7-B3 · `company-node` / `hub` / `startup`** | `1076(P0), 1078, 1079, 1081, 1082, 1084, 1085, 1086, 1087`（9 / 1 P0） | 移除 `claimToken` 读接口泄露 + `timingSafeEqual`；双盘 `blockedPull` / `deleted`；请求取消传播与 `dispose`/监听清理；信封 `ok === true` 校验；嵌套 wiki 监听；长轮询减写与 URL 捕获 | commit | 必做 |
| 4 | **R7-B4 · 原型链 / 安全字典 / 畸形载荷** | `1065, 1093, 1098, 1107, 1108, 1109`（6 / 0 P0） | `presented-domain` 保留/拒绝 `__proto__` + `mergePresented`/`presentedOf` 安全字典与锚点；`tool-output-sanitizer` 键脱敏/环检测；客户端 4 处原型链 + 远程 `[null]` 守卫 + `subagent-chat-title` `?parent=` | commit | 必做 |
| 5 | **R7-B5 · Markdown/YAML/命令解析与代数边界** | `1066, 1067, 1068, 1069, 1073, 1074, 1075, 1102, 1110`（9 / 0 P0） | `prd-check` `#{1,4}`；`pending-sources` 保留 frontmatter；`parseMeta` `yamlScalarOrProblem`；`dutyNeedsOwnerText` 逗号切分；`frontmatterEndOffset` 拒散文；`yaml-scalar` 严格转义；`clip(Infinity)`；`cultivation-actions` `::` 与参数校验；`company-identity` 闭合行锚定 | commit | 必做 |
| 6 | **R7-B6 · Client 投影 / 跨盘竞态 / ABA 锁** | `1070, 1100, 1101, 1103, 1104, 1105, 1106`（7 / 0 P0） | `useCultivationBoard` 单调 `scopeGenRef`；`company-stream` 透出 `hasMore`；`CultivationContextPicker` 切盘清空；`CultivationCompose` & `picker-store` 捕获拒绝；`identityStore`/`viewerSeatsStore` 切换重置；`company-guide` 损坏索引提示 | commit | 必做 |
| 7 | **R7-B7 · 门禁 / 审计元防线（RE-51 Gate 05）** | `1071, 1111(P0), 1112(P0), 1113(P0), 1114(P0), 1115, 1116, 1117, 1118, 1119, 1120, 1121, 1122`（13 / 4 P0） | `tracked-secrets` 统一解码；`repo-closed` fail-closed；`security-scan` 检退出码与清单双射；`company-root-carriers` 去裸正则改 AST；`company-static-audit` 拒未知 flag 与补 R4/R5；`pack-shape` 尾斜杠；`cordis-health` 超时；`preset-row-deps` AST 导入；`replay-scene-liveness` `skip`；`seed-integrity` 规则④；`retired-path` 未跟踪配置；审计损坏 `.zstd` fail-closed 与门禁矛盾 `ok` 清理 | Note（门禁 fail-closed 元不变量） | 必做 |
| 8 | **R7-B8 · S4 备份 / `sessionStoreKey` / `team` / 脱敏 / `converge`** | `1083, 1123(P0), 1124(P0), 1125, 1126, 1127, 1129, 1130, 1131, 1132`（10 / 2 P0） | `backup-local.sh` 排除可重建软链 + `restore-local.sh` 前置 trap/`set +e`；`sessionStoreKey` 直接复用 `vendor/dsh` `projectKey`；`team.ts` 身份/关闭时序/dotenv；统一凭证脱敏原语覆盖 `host-observability`、`dev-instance`、`dev-tab-diag`、`feedback-trace`；`converge.ts` 递归扫描 `notes/implemented/` | Note（`vendor/dsh` `projectKey` 单源与 S4 真实卷往返） | 必做 |

**数量核对**：8 + 8 + 9 + 6 + 9 + 7 + 13 + 10 = **70 张**（`12 P0 + 58 P1`，零遗漏、零重复）。

## 3. 合同预检点（防修 A 坏 B）

1. **R7-B2 · `BUG-1088`**：`lease.ts` 改用独立 `leaseOwner` symbol 后确认 `runtime-guard.spec.ts` `BUG-854` 仍绿。
2. **R7-B3 · `BUG-1076`**：移除 `messageView().claimToken` 前确认 `claimMessage` 仍向认领者返回（或 `hub-duty.ts` 已自行生成并持有 `claimToken`），避免破坏正常 `hub-server.spec.ts` 流程。
3. **R7-B4 · `BUG-1065`**：`presented-domain.ts` 使用 Zod `z.record` 剥离 `__proto__` 时，先查 `auditRelPath` 与 `presented-domain` schema 兼容性（`Object.create(null)` 或显式 entries 列表或拒绝 `__proto__` 段——选最小且 `JSON.stringify` / `Zod` 往返无损方案）。
4. **R7-B5 · `BUG-1074`**：`yaml-scalar.ts` 反转义建议优先复用 `vendor/dsh` 依赖链里的 `js-yaml` 或显式拒绝不支持的转义，保证与现有 `yaml-scalar.spec.ts` 全部兼容。
5. **R7-B7 · `BUG-1113/1117/1118`**：收紧 `company-root-carriers` / `company-static-audit` / `preset-row-deps` 后立刻对全仓实跑 `pnpm verify` 与 `pnpm lint`，确认零既有合法代码误报。
6. **R7-B8 · `BUG-1124`**：`sessionStoreKey` 改调 `vendor/dsh` `projectKey` 前先查 `tools/lib/session/session-store-key.ts` 的 `src-layering`/pack import 规则，同步修正锁死错误值的 `tests/tools/session-store-key.spec.ts`。

## 4. 实跑记录（推进中实时回填）

| 批次 | 卡片 | 代码提交 | 归档提交 | 盲审 | 状态 |
|---|---|---|---|---|---|
| R7-B1 | 1063,1072,1077,1080,1091,1092,1096,1128 | `388215ef` | `51fd069b` | `a0599f2d`（6 blocker 修复后通过） | 已修归档 |
| R7-B2 | 1064,1088,1089,1090,1094,1095,1097,1099 | `76c535eb` | `83d6d60d` | `3a6b8111`（6 blocker 修复后通过） | 已修归档 |
| R7-B3 | 1076,1078,1079,1081,1082,1084,1085,1086,1087 | `5f20993d` | `c9181ef1` | `30f51018`（2 blocker 修复后通过） | 已修归档 |
| R7-B4 | 1065,1093,1098,1107,1108,1109 | `58063273` | `94640e33` | `286fdc72`（3 blocker 修复后通过） | 已修归档 |
| R7-B5 | 1066,1067,1068,1069,1073,1074,1075,1102,1110 | `c3cb03ef` | `67d3b383` | `c331d47e`（4 blocker 修复后通过） | 已修归档 |
| R7-B6 | 1070,1100,1101,1103,1104,1105,1106 | `da1d3d5f` | `1fcd9a7b` | `7d695e73`（6 blocker 修复后通过） | 已修归档 |
| R7-B7 | 1071,1111..1122 | `bba2fcc2` | `ad4e1f31` | `16ba71a7`（7 blocker 修复后通过） | 已修归档 |
| R7-B8 | 1083,1123..1127,1129..1132 | `ab488e9e` | `fa6ef742` | `2682e7f4`（3 blocker 修复后通过） | 已修归档 |

## 5. 收口总账（2026-12-23）

- **完成度**：**70 / 70** 张卡已修并归档（`12 / 12` P0 + `58 / 58` P1），`_backlog/bugs/` 剩余活跃卡 **0**。
- **vendor 零改动**：`git -C vendor/dsh status --short` 为空（`policy §P0` 遵守）。
- **验证面**：`pnpm typecheck` 绿；`pnpm lint`（`company-static-audit: scanned=261 violations=0`）绿；`pnpm dup`（0 clones）绿；`pnpm verify` **ALL PASS**（58/58 门；`dist-freshness` 预期 skip；既有 `WARN backlog-gc-due` L0=267 > 120）；`client-load.entry.ts` **ALL PASS**（245 插件，零异常）；`ui-scene.entry.ts --isolated --expected` **ALL PASS**（2 页签金样一致，错误环零命中）。
- **盲审与收尾补修**：全部 8 批均经独立只读子代理盲审清零 blocker 后归档（合计拦截并修复 37 个 blocker）；收尾全量 `pnpm test` 抓出并修复 `BUG-1075` 具名守卫标题、`round7-gate-hardening.test.ts` `face-boundaries` 与 `session-store-key.spec.ts` `tests-literals`。
- **资产增量**：新增 `tests/checks/round7-gate-hardening.test.ts`、`tests/checks/round7-r8-ops.test.ts`，扩充 `tests/checks/deploy-scripts.test.ts` 与 `tests/tools/session-store-key.spec.ts`（vendor `projectKey` 差分矩阵），并刷新 `tests/BUG-COVERAGE.generated.md`（1386 行）。
