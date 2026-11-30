---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-422：仓内事后审计脚本（`authorship-audit` / `deliverables-check` / `journal-audit`）脱离 v3 布局、全盘扫描卡死且存在 0 命中假绿

> 严重级别：P1（质量审计失效与假绿风险：真实运行结束后跑仓内三大审计脚本，`authorship-audit` 盲于 v3 `.dsh-company/` 且同步解压全 `$DSH_HOME` 数千会话直接卡死、且漏记 `bash` 写文件；`deliverables-check --only <带日期目录名>` 命中 0 份却退出 0 报 `ALL PASS`；`journal-audit` 硬编码仅审 `company-workspace` 静默跳过其他工作区）｜发现：2026-11-28｜状态：已修（`5ba430dd`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **`checks/audit/authorship-audit.mjs` 三重失效（v3 盲区 + 卡死 + 漏 `bash` 改写）**：
   - 硬编码旧平铺路径 `join(WS, 'deliverables')` 与 `rel.startsWith('deliverables')`（对照 `deliverables-check.mjs` 已在 BUG-286、`journal-audit.mjs` 已在 BUG-353 升级为 `.dsh-company/` 双根解析），对全部 v3 工作区永远读不到成品与过程稿；
   - 未提供 `--sessions` / `--only` / bucket 过滤，无条件遍历 `$DSH_HOME/sessions/` 下全部目录并同步 `execFileSync('zstd', ['-dc', ...])`；在积累 3,254+ 历史会话的 dev home 上直接挂死数分钟不可用；
   - 仅统计 `name === 'write' || name === 'edit'` 两类工具调用，完全漏记通过 `bash`（如 `python3` 脚本、`cat >>`、重定向——本次真实跑测中 CEO/CMO/VP-Eng 均大量使用 `bash` 编辑文档）对成品/过程稿的写入，导致「归属表」失真。
2. **`checks/audit/deliverables-check.mjs` 的 `--only` 在 0 命中时静默假绿**：
   - 传入常见目录名 `--only 2026-11-28-smart-power-monitoring`（与 `/prd check`、`/req check` 接受的目录名形态一致，而脚本实际按去日期的裸 slug `smart-power-monitoring` 匹配）时，脚本输出 `成品 0 份 / 过程稿 0 份 / 违规 0 条 —— ALL PASS` 且 **exit code = 0**；
   - 调用方若未逐行核对计数，极易误判「审计通过」。
3. **`checks/audit/journal-audit.mjs` 硬编码工作区目录名并静默吞掉未知参数**：
   - 遍历会话时写死 `if (!workspace.endsWith('company-workspace')) continue`，导致显式传入 `--cwd runtime/rehearsal-workspace` 或任意非 `company-workspace` 命名的真实用户盘时静默跳过全部会话；
   - 未校验未知 CLI 参数（如传入与 `deliverables-check.mjs` 同名的 `--workspace <dir>` 时静默忽略并回退默认值）；
   - 先按 bucket 逐个解压最多 400 份历史会话再过滤工作区，同样在多历史会话 home 下极慢。

## 运行面

- **面 = tooling**：
  - [authorship-audit.mjs](../../../checks/audit/authorship-audit.mjs#L56-L70)
  - [authorship-audit.mjs](../../../checks/audit/authorship-audit.mjs#L110-L152)
  - [deliverables-check.mjs](../../../checks/audit/deliverables-check.mjs#L130-L155)
  - [deliverables-check.mjs](../../../checks/audit/deliverables-check.mjs#L232-L238)
  - [journal-audit.mjs](../../../checks/audit/journal-audit.mjs#L100-L115)

## 复现

```sh
source run/env.sh
node checks/audit/deliverables-check.mjs --workspace runtime/rehearsal-workspace --only 2026-11-28-smart-power-monitoring
```

1. 上述命令对真实存在 `2026-11-28-smart-power-monitoring` 的 `rehearsal-workspace` 输出 `成品 0 份 / 过程稿 0 份 / 违规 0 条 —— ALL PASS`（exit 0）；换用 `--only smart-power-monitoring` 才真实审出 `成品 1 份 / 过程稿 6 份`。
2. 对同一 `rehearsal-workspace` 查看 [authorship-audit.mjs](../../../checks/audit/authorship-audit.mjs#L113-L145)：硬编码 `join(WS, 'deliverables')` 且全量扫 `sessions/` 下全部 bucket。
3. 对同一 `rehearsal-workspace` 查看 [journal-audit.mjs](../../../checks/audit/journal-audit.mjs#L105)：硬编码 `!workspace.endsWith('company-workspace')` 直接跳过目标盘。

## 根因与证据

1. [authorship-audit.mjs](../../../checks/audit/authorship-audit.mjs#L113,L123,L145)：未接入 `resolveCompanyRoots`（`.dsh-company/` 双根），未按目标工作区 bucket 定位会话目录，也未在工具事件中标记 `bash` 写盘嫌疑。
2. [deliverables-check.mjs](../../../checks/audit/deliverables-check.mjs#L232-L238)：`--only` 既不兼容带日期前缀的目录名，也不在 `ONLY_SLUG !== undefined && finals.length === 0 && drafts.length === 0` 时失败退出（违反 fail-loud 原则）。
3. [journal-audit.mjs](../../../checks/audit/journal-audit.mjs#L105)：过滤条件把目标工作区名写死为常量 `company-workspace` 而非对比解析后的 `--cwd` 真实路径，且未对未知 flag 报错。

## 失败类与同类排查

- **失败类**：审计脚本在布局演进（v3 `.dsh-company/`）后遗留旧路径硬编码；全量遍历无界目录致运行态卡死；过滤参数 0 命中静默返回 exit 0 假绿。
- **同类排查**：本轮同步排查了 `checks/audit/` 下全部三支会话/交付审计脚本（`authorship-audit.mjs`、`deliverables-check.mjs`、`journal-audit.mjs`），发现问题已全部收口到本卡。

## 已修判定

- `authorship-audit.mjs` 接入 v3 `.dsh-company/` 双根解析、按目标 workspace bucket 定位会话（并支持 `--sessions` / `--only` / 未知 flag 报错），同时显式报告通过 `bash` 触及 deliverables 路径的写入嫌疑；
- `deliverables-check.mjs` 支持 `--only` 同时接受裸 slug 与 `YYYY-MM-DD-<slug>` 目录名，且指定 `--only` 却命中 0 份成品且 0 份过程稿时以非零退出码明确报错（绝不输出 `ALL PASS`）；
- `journal-audit.mjs` 按解析后的目标 `--cwd`（兼容 `--workspace` 或对未知参数报错）精准定位对应 bucket，移除 `company-workspace` 名字硬编码；
- `tests/tools/` 为三支审计脚本补齐 v3 双根、`--only` 0 命中红灯、自定义 workspace 路径与参数校验的先红后绿单测。

## 修复证据

- 改动面：`checks/lib/deliverables-audit.mjs` · `checks/lib/authorship.mjs` · `checks/audit/deliverables-check.mjs` · `checks/audit/authorship-audit.mjs` · `checks/audit/journal-audit.mjs` · `tests/tools/deliverables-audit.spec.ts` · `tests/tools/authorship.spec.ts` · `tests/checks/audit-scripts.test.mjs`
- 红：`pnpm -s exec vitest run tests/tools/ tests/session/session-diagnose.spec.ts tests/repo/structure/layering.spec.ts && pnpm test:checks` 失败（`deliverables-check --only` 0 命中误报 `ALL PASS`、`authorship-audit` 盲于 v3 `.dsh-company/` 且漏报 `bash` 改写、`journal-audit` 跳过非 `company-workspace` 盘、三支脚本均静默吞未知参数）。
- 绿：`pnpm -s exec vitest run tests/tools/ tests/session/session-diagnose.spec.ts tests/repo/structure/layering.spec.ts && pnpm test:checks` 全数通过（Vitest 34 份 spec 438/438 通过，`test:checks` 12 PASS / 0 FAIL 含 `audit-scripts.test.mjs`），`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 5ba430dd
