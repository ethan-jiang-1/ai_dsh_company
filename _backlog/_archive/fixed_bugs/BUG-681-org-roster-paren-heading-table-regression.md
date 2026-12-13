---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-681：`org.md` 编制解析器在处理列表括号空缺标注、标题派生语境及多列数值表时回归（`BUG-675` 后续）

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：Note [2026-12-14-compliance-guard-tool-call-coverage.md](../../../notes/implemented/architecture/2026-12-14-compliance-guard-tool-call-coverage.md)

## 症状

在 `.dsh-company/kb/org.md` 中使用以下三类真实 Markdown 编制写法时，`parseOrgRosterDirectReports` 与 `evaluateCompanyComplianceGuard` 均错误地将空缺/未设/已撤席位判定为「在编（active）」，放行 CEO 调用对应 `vp_cmo` / `coo` / `cfo` / `vp_sales` 委派工具（直接违背 `compliance-guards.ts:252` 自带注释示例 `- CFO (vacant)` 与 BUG-675 修复契约）：

1. **列表项括号标注空缺或零编制**：`- CFO (vacant)`、`- COO (removed)`、`- CMO（空缺）`、`- VP-Sales (0)` 被全部激活，CEO 委派全部 `ALLOWED`；
2. **标题文本提到未设角色**：`## Planned Hiring: CMO` 或 `## Unstaffed Roles (CFO)` 激活 `cmo` / `cfo`；
3. **三列以上含数值列的表格（如职级/人数与状态列并存）**：`| CFO | 10 | vacant |`、`| CMO | 10 | 已撤 |`、`| COO | 10 | (0人) |` 激活全部空缺席位。

**补充矩阵（同一根因，2026-12-14 实测）**：`status` 列位于数值列之后（`| CFO | 1 | vacant |`）、`Count` 写 `0 FTE`/`0.0`/`zero`、列表 `- CFO — headcount 0` / `- CFO: zero` / `- CFO: not on the roster`、空缺词 `open`/`unstaffed`/`hiring`、以及 `## Vacancies`/`## Removed seats` 节下的裸角色列表，均被 `parseOrgRosterDirectReports` 判为在编；完整 18 行矩阵见 `runtime/tmp/e2e-2026-12-14/evidence/e-681-org2.log`，真实 ToolRuntime 的 `ceo -> cfo` 复现见 `runtime/tmp/e2e-2026-12-14/guard-hunt/hunt-a-identity.ts`（D 段）。根因同属 `ORG_VACANCY_RE`/`ORG_ZERO_COUNT_RE` 词表与表格/节上下文判据不完整。

## 运行面

host / delegation compliance guard（`packages/company-pack/src/host/delegation/compliance-guards.ts` 中 `recordOrgLineRoles`、`orgLeadRoles`、`parseOrgRosterDirectReports` 与 `evaluateCompanyComplianceGuard`）。

## 复现

创建临时公司盘 `.dsh-company/kb/org.md` 并直接通过 `evaluateCompanyComplianceGuard('ceo', ...)` 与 `parseOrgRosterDirectReports` 执行：

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
npx tsx -e "
import { parseOrgRosterDirectReports, evaluateCompanyComplianceGuard } from './packages/company-pack/src/host/delegation/compliance-guards.ts'
console.log('bullets:', [...parseOrgRosterDirectReports('- VP-Eng: staffed\n- CFO (vacant)\n- COO (removed)\n- CMO（空缺）\n- VP-Sales (0)')].sort())
console.log('heading:', [...parseOrgRosterDirectReports('## Planned Hiring: CMO\n- VP-Eng: Alice')].sort())
console.log('table3:', [...parseOrgRosterDirectReports('| Role | Band | Status |\n|---|---|---|\n| VP-Eng | 12 | Active |\n| CFO | 10 | vacant |\n| CMO | 10 | 已撤 |\n| COO | 10 | (0人) |')].sort())
"
```

实测关键输出：

```text
bullets parsed roster: [ 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales' ]
guard bullet delegation ceo -> vp_eng: ALLOWED
guard bullet delegation ceo -> cfo: ALLOWED
guard bullet delegation ceo -> coo: ALLOWED
guard bullet delegation ceo -> vp_cmo: ALLOWED
guard bullet delegation ceo -> vp_sales: ALLOWED
heading parsed roster: [ 'cmo', 'vp-eng' ]
3-col table parsed roster: [ 'cfo', 'cmo', 'coo', 'vp-eng' ]
```

真模型端到端复现（`tools/drivers/sdk-eval-driver.ts` + DeepSeek `ceo`）：在仅含 `- VP-Eng: staffed (Alice)` 与 `- CFO (vacant)` 的隔离工作区执行 CEO 任务，模型读取 `org.md` 后调用 `cfo` 工具，**守卫直接放行并在 `toolCalls: 1, ok: true` 下实际派生出 `preset: "cfo"` 子会话完成 7 次工具调用**（直到回传才由 CEO 在总结里补注 `"CFO (vacant)"`）。

## 根因与证据

1. **列表项先剥除所有括号注释再判空缺（直接导致 `- CFO (vacant)` 自相矛盾）**：`packages/company-pack/src/host/delegation/compliance-guards.ts:288` 在 `recordOrgLineRoles` 中执行 `const statusText = leadOnly ? rest.replace(ORG_PAREN_NOTE_RE, ' ') : rest`，紧接着才对 `statusText` 检测 `ORG_VACANCY_RE`（`:290`）与 `ORG_ZERO_COUNT_RE`（`:291`）。这导致一切写在圆括号（全角/半角）内的空缺词或零人计数（如 `:252` 注释自举的 `CFO (vacant)`、`CMO（空缺）`、`VP-Sales (0)`）在检测前就被清空，`statusText` 只剩 `CFO`，从而落入 `active`。
2. **标题行未走主语判据**：`packages/company-pack/src/host/delegation/compliance-guards.ts:327` 调用 `recordOrgLineRoles(heading[2] ?? '', false, active, inactive)`（`leadOnly` 缺省为 `false`），整行扫描任意出现的角色 token 且未将 `Planned Hiring:` / `Unstaffed` 等语境隔离，导致介绍性/规划性标题错误激活角色。
3. **表格仅保留数值列之前的单元格作为状态片段**：`packages/company-pack/src/host/delegation/compliance-guards.ts:346-355` 扫描第一处满足 `ORG_BOLD_INT_RE` 的单元格记为 `count`（未区分表头语义是否是 Count/Headcount 或仅带 `Band`、`Level` 等非零整数列），并令 `statusSlice = count === undefined ? cells.slice(1) : cells.slice(1, countIdx)`。当非空缺数值列（如职级 `10`）位于状态列（`vacant` / `已撤` / `(0人)`）之前时，`countIdx = 1` 使 `cells.slice(1, 1)` 为空数组，完全丢弃第 3 列及之后的空缺状态标记。

## 失败类与同类排查

- **失败类**：#10 / #6 策略解析与工具守卫误放行（`parseOrgRosterDirectReports` 守卫结构性回归）。
- **同类排查**：本仓库 `org.md` 编制解析仅此一处（`compliance-guards.ts`）；已核对同文件 `matchNormalizedDeliverable` 大小写及 `extractApplyPatchPaths`，未见同类括号剥离缺陷。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/delegation/compliance-guards.ts`（及 `tests/host/delegation/compliance-guards.spec.ts`）。
  - 区分「角色后缀括号就是 `(vacant)/(removed)/(0)`」与「已有非零状态后的职责补充括号」，先在原始尾部或括号段判断是否含 `ORG_VACANCY_RE` / `ORG_ZERO_COUNT_RE`，再清理辅助说明（而非在判空缺前无条件抹掉所有括号）。
  - 标题行或采用 `leadOnly = true` 语义，或在扫描前识别规划/空缺标题语境，不把非编制声明标题激活为在编直接下属。
  - 表格解析应结合表头列语义（如 `Count`/`Headcount`/`Status`/`人数`/`状态`），不能因非状态数字列截断后续 `Status` 列。
- **不改面**：`vendor/dsh/` 零字节不碰。
- **材料性判断**：属于修复合规守卫误放行回归，非产品架构变更（等待分诊置入 `修复就绪` 后实施）。

## 已修判定

- 上述三类输入（`- CFO (vacant)` / `- CMO（空缺）` / `- VP-Sales (0)`、`## Planned Hiring: CMO`、`| CFO | 10 | vacant |`）均仅激活实际在编的 `vp-eng`，`evaluateCompanyComplianceGuard('ceo', ...)` 拦截对空缺角色的委派。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：恢复「判空缺前剥括号/标题整行扫角色/计数列截断状态」→ 三类编制断言红 → `pnpm test tests/host/delegation/compliance-guards.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/delegation/compliance-guards.spec.ts` 全绿
- 提交：commit 48eed69e
