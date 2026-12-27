---
topic: 平面 A 一手源码审计：坏注释分类、BUG-NNN 外键、R4 静态审计与 58 道门禁体检
intent: 实测本仓生产源码、近 30 提交增量、company-static-audit 与 checks/gates 的真实卫生基线与确定性缺陷
---

# 平面 A 一手源码审计：坏注释分类、`BUG-NNN` 外键、R4 静态审计与 58 道门禁体检

> 性质：研究原料（100% 只读实测，零源码改动）。对照方法源自 `ai_dsh_assitant` 仓研究材料，所有数值与行号均来自本仓 `HEAD`（`21a79521`）一手源码与命令实跑，并已合入独立红队 A 勘误。

## 一、宏观基线：死代码注释与懒惰抑制指令已清零

| 观测维度 | 实测结果 | 证据与判断 |
|---|---|---|
| `packages/company-pack/src/` 规模 | **265 文件 / 69,839 行 / 7,938 注释行（11.4%）** | 含 `//`、JSDoc 与非 JSDoc 块注释 |
| 注释掉的死代码块（`src/` + `checks/` + `tools/` + `probes/` 共 548 文件） | **0 块** | 基于 TS AST + token 级注释区间提取运行三轮互补扫描（严格语句 / 宽启发式 / 含中文语句），命中的候选全部为说明性散文 |
| `src/` 中 `@ts-ignore` / `@ts-expect-error` / `@ts-nocheck` | **0 条** | 零懒惰类型压制 |
| `src/` 中带规则名且理由 ≥10 字的抑制指令 | **11 条** | 7 条 `oxlint-disable-next-line`（其中 **6 条为完全相同的 IME `keyCode === 229` 检查** + 1 条 `src/index.ts:369` Cordis `ctx.parallel`）+ 4 条 `eslint-disable-next-line react-hooks/exhaustive-deps`（`AttentionTab.tsx:284`、`board-decision-card.tsx:323`、`company-hq.tsx:431,1006`） |
| `tests/` 中真实活跃抑制指令 | **8 条** | **7 条 `@ts-expect-error` 全部为编译期负测正例**（`bootstrap.spec.ts:46,49,52,54,56`、`company-slot-register.spec.ts:75`、`attention-tab.spec.ts:660`）+ 1 条 `signoff-card.spec.ts:258`（测 IME 229） |
| `tools/lib/company/` 中 `jscpd:ignore-start` | **4 处** | 全部为 keyless seam 孪生解析器（由 parity spec 钉死） |

6 处重复的 IME `keyCode === 229` 抑制位置（均采用相同 React `KeyboardEvent` 判断 `nativeEvent.isComposing || keyCode === 229`）：
- `packages/company-pack/src/client/cultivation/CultivationInbox.tsx:309`
- `packages/company-pack/src/client/startup/StrategyPanel.tsx:155`
- `packages/company-pack/src/client/ux/board-decision-card.tsx:756`
- `packages/company-pack/src/client/ux/company-hq.tsx:2154`
- `packages/company-pack/src/client/ux/inline-coaching-overlay.tsx:433`
- `packages/company-pack/src/client/ux/signoff-card.tsx:328`

收口为单一 `isImeComposing(event)` helper（须放在 `packages/company-pack/src/client/contract/`，遵守 `checks/lib/src-layering.ts:180-217` 禁止兄弟域互导的约束）即可将 `src/` `oxlint-disable-next-line` 从 7 条压到 1 条，并让 `SUPPRESSION_CEILINGS['oxlint-disable-next-line']` 从 `8` 降至 `3`。

## 二、`BUG-NNN` 注释实证、运行态字符串泄漏与 L0/L1/L2 关系

### 2.1 精确计数（含红队 A 勘误）

- `packages/company-pack/src/**/*.{ts,tsx}` 中 `BUG-NNN` 命中 **1,153 行**：
  - **1,142 行真实 TS/TSX 注释行**（**672 个独立 `BUG-NNN` ID**，全部含 `.css`/`.md` 计为 1,162 行 / 679 个 ID）；
  - **9 处运行态代码字符串字面量**：
    - 4 处内部 Cordis `ctx.effect` 调试标签：`packages/company-pack/src/client/index.ts`（L184, 188, 204, 358，`BUG-569/570/572/573`）；
    - **5 处用户 / Agent 可见报错串泄漏内部缺陷号**（`tests/` 与 `snapshots/` 零断言这些号）：
      - `packages/company-pack/src/host/fs/workspace-fence-rules.ts`（L402, 405，`(BUG-802)`）
      - `packages/company-pack/src/lib/docs/prd-check.ts:532-533`（`（BUG-169）` / `(BUG-169)`）
      - `packages/company-pack/src/lib/docs/requirements-check.ts:637`（`；BUG-169）`）

### 2.2 分层抽样分类（45 条：host / client / lib 各 15）

| 类别 | Host (15) | Client (15) | Lib (15) | 合计 (45) | 占比 |
|---|---:|---:|---:|---:|---:|
| **(A) 高价值负空间 / 安全 / 边界 / 时序不变量** | 14 | 11 | 12 | **37** | **82.2%** |
| **(B) 上游 DSH / Cordis / 浏览器 / UTF-16 怪癖** | 1 | 4 | 3 | **8** | **17.8%** |
| **(C) 纯历史波次 / 拆出考古外壳** | 0 | 0 | 0 | **0** | **0.0%** |

全量注释补充核查（7,938 行）：
- 1,142 行 `BUG-NNN` 注释中 **0 条**是孤立裸 `// BUG-NNN` 护身符；仅 2 条为纯拆分/波次标记。
- 非 BUG 注释中仅有约 **44 行**历史痕迹（`Round-N`: 0；`第X轮`: 6 条纯评审壳 + 1 条业务词；`Wave`: 17；`R3-*/R4-*`: 12；`自/从 X 拆出`: 9）以及 **12 处** `盲审` 过程前缀（大多仍包裹真实不变量）。不值得为此做全仓重刷 PR。

### 2.3 L0/L1/L2 冷库外键核验（红队 A 纠正保留理由）

- L0 热池 `fixed_bugs/`（软水位 120，当前 **185** 张）、L1 `_backlog/_archive/ledger.json`（当前 6 个 epoch，`maxPrunedBugId = 1072`）、L2 Git commit 树按 `pnpm backlog:history -- BUG-NNN` O(1) 精确回溯。
- `src/` 中 671/671（原基线统计口径）均可在 L0（116）或 L1→L2（555）精确解析，0 悬空。
- **重要勘误**：没有任何工具或门禁扫描 `src/` 里的 `BUG-NNN`——`checks/gates/guard-red-record.ts:38` 经 `tools/lib/repo/bug-coverage.ts:212-260` **仅扫描 `tests/`**。仍然严禁剥除 `src/` 中 `BUG-NNN` 的真实理由是：**它是人类与 Fresh Coding Agent 在 `git blame` 断链后 O(1) 调 `pnpm backlog:history -- BUG-NNN` 还原攻击载荷与根因的唯一锚点，且剥号会制造百文件级无意义 diff 噪声**。

## 三、近 30 个 `src/` 提交增量探针（`6a7964f1..27dee162`）

| 增量指标（`packages/company-pack/src/` 的 `+` 行） | 数值 |
|---|---:|
| 新增总行 / 代码行 / 注释行 / 空行 | **+3,039 / +2,655 / +288 (9.8%) / +96** |
| 新增 lint/TS/`jscpd` 抑制指令 | **0** |
| 新增注释掉死代码 | **0** |
| 新增 `Round-N` / `第X轮` / `Wave` / `自…拆出` | **0** |
| 新增 `盲审` 过程前缀（均包裹真实不变量） | **10** |
| 新增高信号 `BUG-NNN` 注释行 | **125** |
| 新增 R4 绕过嫌疑 | **2**（`picker-store.ts:155` `void error` + `company-resources.tsx:1412` Promise `.catch`） |

结论：本仓**不存在**“AI 废话注释泛滥 / 死代码注释陷阱 / 抑制胶布失控”，代码注释面不需要全仓大扫荡，也绝不应新增第 59 道正则门禁。

## 四、R4 静态审计与 `checkExportJsdoc`（R6b）实锤缺陷

1. **`checkExportJsdoc`（R6b，`checks/lib/company-static-audit.ts:3020-3246`）近乎空转但符合上游语义**：
   - 在 `pnpm lint`（`checks/audit/oxlint-check.ts` L140, 159）中默认启用，但 `packages/company-pack/package.json` 的 `exports` 经 R6a 限制只导出协议字段 + `HostConfig`，跳过 `JSDOC_PROTOCOL_EXPORTS` 后**实际仅校验 1 个类型别名（`HostConfig`）**；
   - 全仓 265 个 `src/` 文件 2,061 个导出声明的真实 JSDoc 覆盖率为 **1,305 / 2,061（63.3%）**（host 59.3%、client 63.6%、lib 67.4%）。属上游 npm public API 口径，不动。
2. **`failOpenUndefined`（`checks/lib/company-static-audit.ts:1221-1231`，当前 52/52）实测 92.3%–96.2% 假阳性**：
   - 全量 52/52 AST 核查结果：**43/52（82.7%）是显式 fail-closed 守卫**（如 `if (x === undefined || !isValid(x)) return { ok: false }` / `throw` / `errors.push`），**5/52（9.6%）是纯 UI/格式化判断**，仅 **4/52（7.7%）**在 `undefined` 时取真（`sidebar-right-guard.ts:42`、`company-hq.tsx:500`、`workflow-runs.ts:108`、`startup-settings.ts:294`，其中 2 处为有意可选回退）。
   - 该规则当前对新文件属于纯语法摩擦噪声，应退役或重构为仅匹配非早退的放行判定。
3. **`unfilteredFallbackCatch`（105/105）与 `void <err>` 绕过**：
   - `catchBindingReferencedInBlock` 定义在 `checks/lib/company-static-audit.ts:1092-1106`、调用在 `:1212`，仅判定捕获变量标识符是否出现，未校验是否真正窄化或上报；
   - 全仓 3 处 `void <err>` 命中性质截然不同：
     - `packages/company-pack/src/client/preset-picker/picker-store.ts:155`：**真静默吞错**（RPC 读取失败未进日志/error-ring），应改为可观测上报；
     - `packages/company-pack/src/host/fs/safe-file.ts`（L549, 560）：**合法非掩盖清理兜底**（`onCleanupError` 回调抛错或不可写 `cleanupError` 赋值失败绝不能掩盖外层主写/rename 异常，物理上不存在 errno 谓词）。
   - 另树内已现变相 Goodhart 样本：`packages/company-pack/src/host/shared/cordis-introspect.ts:19-22`（`if (error instanceof Error) return undefined; throw error`）。此外 Promise `.catch(() => /* intentional-fallback: ... */ null)`（23 处）完全不在 `unfilteredFallbackCatch` 计费内。故**不能一刀切禁 `void`**，须按“错误码窄化 或 可观测上报 或 命名非掩盖清理辅助”重新划界。
4. **报表漏字段**：`formatStaticAuditReport`（`checks/lib/company-static-audit.ts:2551`）漏打印 `silentCatchReturn`。

## 五、68 单位未收紧棘轮盈余（全部经实跑验证精确）

`pnpm exec tsx checks/audit/company-static-audit.ts --strict-surplus` 当前报 `violations=0, baselineSurplus=0`（`static-audit-baselines.json` 逐文件表本身已收紧），但在另外 3 层存在 **68 单位**未收紧盈余：

| 所在层与文件 | 指标 | 当前上限 | 实测值 | 盈余 |
|---|---|---:|---:|---:|
| `tests/repo/budget/debt-ceiling.spec.ts:31-42` | `srcAsUnknownAs` | 24 | 23 | **+1** |
| `tests/repo/budget/debt-ceiling.spec.ts:31-42` | `srcRecordUnknown` | 51 | 48 | **+3** |
| `tests/repo/budget/debt-ceiling.spec.ts:31-42` | `srcSilentCatchReturn` | 51 | 49 | **+2** |
| `tests/repo/budget/debt-ceiling.spec.ts:31-42` | `testAsNever` | 400 | 382 | **+18** |
| `tests/repo/budget/debt-ceiling.spec.ts:48` | `UNKNOWN_CAST_CEILING` | 183 | 182 | **+1** |
| `checks/lib/company-static-audit.ts:201` | `R4_RATCHET_CAPS.silentCatchReturn` | 51 | 49 | **+2** |
| `checks/lib/company-static-audit.ts:215-234` | `LIB_CJK_RATCHET`（4 文件，含已归零僵死项 `doors.ts: 1`） | 346 | 340 | **+6** |
| `checks/lib/company-static-audit.ts:294-354` | `HOST_CJK_RATCHET`（9 文件，如 `src/index.ts` 88→76、`presented-ledger.ts` 31→22） | 1,037 | 1,002 | **+35** |
| **合计** | | | | **+68** |

注：把 `LIB_CJK_RATCHET` / `HOST_CJK_RATCHET` 接入 `--strict-surplus` 前，必须以 `fullRepoMode`（`options.programs === undefined && options.tsconfigs === undefined`）守卫，防止炸毁虚拟程序单测；且 `--prune-baselines` 只改 JSON 不改 TS `Map`，须迁移进 `static-audit-baselines.json` 或给出独立提示。

## 六、58 道门禁健康度与摩擦点

- 精确对账：`checks/gates/*.ts` = **58** = `GATE_MODULES` = `MAX_GATES = 58` = `docs/policy.md §P2` 封顶。
- 实跑 `pnpm verify`：**58/58 全部发声通过，0 FAIL**，存在 1 条实报警：`WARN backlog-gc-due`（`_backlog/_archive/fixed_bugs/` L0 = **185** > 软水位 120）。
- **低成本去重复与提速机会**：
  1. `checks/gates/company-skeleton.ts:36-39` 重复了 `checks/gates/pack-shape.ts`（L320, 331-333）的 4 条 `package.json` `files`/`bin` 断言——仅删这 4 行重复，**保留 `company-skeleton.ts` 本体**（被 `roster-consistency.ts:20`、3 份测试及 `2026-11-01` Note `Pin` 钉住）。
  2. `checks/gates/security-scan.ts` 每次 `pnpm verify` 都 spawn 44 次 fixture 自测（实际 `packages/company-pack/content` 扫出 `a1:3,a2:0,b1:3,b2:3,b3:3`，仅 `a2` 真正有输入面）。`tools/lib/core/asset-lanes.ts:657-662` 与 `.github/workflows/ci.yml` 已把 `checks/**` 非 `.md` 改动路由到 `pnpm test:checks`，把 44 个自测迁入 `tests/checks/`（保留 `MANIFEST.json` SHA-1 与真扫在门禁，并同步更新 `tests/tools/cpu-budget.spec.ts:228-230`）可显著瘦身热路径。
  3. `--no-cache` / `GateContext.noCache` 虽已是内部 no-op，但被 4 个 `tests/checks/*.test.ts` 与 `2026-12-13` Note 钉作 CLI 兼容旗标，建议保留不动以免低 ROI 返工。
