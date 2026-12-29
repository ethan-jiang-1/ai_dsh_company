# Agent Note: R3 反 Goodhart 治理重塑与永久内化

Status: implemented

> Owns: `checks/lib/coverage-baseline.ts`
> Pin: `tests/tools/coverage-baseline.spec.ts`
> Supersedes: 无

## 问题

二轮实践暴露出一组激励倒挂：逐文件覆盖率地板逼出为了凑覆盖率而导出私有 helper（如 `error-text.ts`）与补洞提交；28 篇纯拆分/合并/覆盖率施工日志膨胀活跃 `notes/implemented/`；`link-debt.ts` 与 `md-links.ts` 重复扫树；`_dist/安装手册.md` 把易变本地 `.tgz` sha256 与打包日期写进 tracked 头表；`PERSONA_MAX_BYTES` 零余量锁死 CEO 提示词改错。此外，`notes-format.ts` 漏拦新写 Note 的变体测试计数收据（如 `77 绿`、`全绿（N）`、`statements %`）。

## 决定

1. **v2 域加权覆盖率 + 安全关键文件单钉**：`checks/lib/coverage-baseline.ts` 升级为 `version: 2`（`domains` 按命中的语句与分支加权聚合 + `SECURITY_PINNED_FILES` 单钉防辛普森悖论），`checks/lib/coverage-baseline.json` 与 `debt-ceiling.spec.ts` 同 diff 迁移；`pre-push` 增量覆盖对非单钉文件仅守域下限与新文件下限，停止倒逼为覆盖率扩宽公开接口。
2. **归档封存 R2 施工日志并收紧新写收据门**：将 28 篇纯重构/拆分/覆盖率 R2 日志 `git mv` 入 `notes/archived/process/` 并经 `pnpm notes:seal --write` 封存（18 篇真规则/契约/功能决定保留）；`tools/lib/session/notes-audit.ts` 对日期 ≥ `2026-12-29` 的新写 Note 追加拦截中文测试计数与覆盖率百分比收据，避开体积与耗时描述误报。
3. **合并 `link-debt` 并入 `md-links`（门禁上限 58 → 57）**：删除独立 `checks/gates/link-debt.ts`，在 `md-links.ts` 内复用 `checks/gates/lib/link-debt.json` 基线守住 `moved / live`；同步收紧 `MAX_GATES` 与 `docs/policy.md` §P2，**保留** `spec-duplicates.ts`（因 `.jscpd.json` 忽略 `**/tests/**`）。
4. **解耦 `_dist/安装手册.md` 易变头字段**：表头改为指向同目录 `<tarball>.sha256` 旁文件（移除易变 sha256 字面量与打包日期），`dist-manual.ts` 在本地 `.tgz` 在场时仍校验 `.sha256` 与字节一致。
5. **解锁 `PERSONA_MAX_BYTES` 并永久内化规则**：`PERSONA_MAX_BYTES` 从零余量调整为合理余量（`3456B`，总常驻仍由 `ROLE_RESIDENT_MAX_BYTES` 强守）；将禁裸行数/文件数代理 KPI、三档反馈环、先原型后审、纯重构免 Note、宿主 Layer 1 下沉分别固化进 `CODING_STANDARDS.md`、`docs/policy.md`、`docs/guides/dev-loop.md`、`docs/contracts/presets.md`、`.agents/skills/agent-note-definition/SKILL.md` 与 `_backlog/issues/README.md`。

## 备选方案

- **继续维持 414 键逐文件地板**：否决。已实证会逼迫拆分单消费者模块和重复导出私有 helper。
- **纯域地板不钉安全文件**：否决。大域可能因普通文件涨覆盖率而掩盖围栏/守卫文件回退（辛普森悖论）。
- **把 `spec-duplicates.ts` 一并当冗余删除**：否决。`.jscpd.json` 明确忽略 `**/tests/**`，删掉会丢失唯一测试重复检查。
- **对全部存量 Note 追溯启用新收据正则**：否决。会触发对旧决策 Note 的大规模无价值改写，按 `2026-12-29` 前向生效零噪音拦截新增。

## 后果

- **买到的**：消除重构假红与零余量死锁，活跃 `notes/implemented/` 净下降，门禁上限再降一格，安装手册不再随本地打包日期产生无意义 diff，治理经验固化在门禁与合同中。
- **付出的代价**：`coverage-baseline.ts` 同时保留 v1 夹具兼容分支与 v2 逻辑；`debt-ceiling.spec.ts` 与 `coverage-baseline.json` 须按域总额与单钉总额双锚维护。

## 验证

- `tests/tools/coverage-baseline.spec.ts`：域内带测重构零违规、去测域回退转红、安全单钉在域覆盖率上涨时仍转红。
- `tests/repo/budget/debt-ceiling.spec.ts`：覆盖率 v2 域总额与单钉总额下限下调或缺失即红。
- `tests/checks/notes-format.test.ts`：新写 Note 含中文测试计数或覆盖率百分比即红，体积与耗时描述及历史旧 Note 不误报。
- `pnpm verify`：`md-links` 合并后的 `link-debt`、`gate-wiring`、`notes-archive-seal`、`notes-supersession`、`doc-budget`、`handbook-budget` 与 `dist-manual` 任一失配即红。
