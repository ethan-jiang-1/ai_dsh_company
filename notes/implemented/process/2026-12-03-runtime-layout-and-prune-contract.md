# Agent Note: runtime/ 整树忽略、封闭七槽与分层清扫契约

Status: implemented

> Owns: `docs/contracts/runtime.md`
> Pin: `tests/repo/structure/runtime-layout.spec.ts`
> Supersedes: 部分 notes/archived/process/2026-10-23-prune-runtime.md

## 问题

此前的 `runtime/` 治理同时存在三处结构性漏洞，导致运行态目录越积越乱、清扫脚本失灵、且存在“删运行目录误伤 git”的隐患：

1. **规矩放在被忽略的子目录里**：为了保留 `runtime/` 根下及 `harness-home/` 下的两份 tracked README，`.gitignore` 不得不开出 `!` 白名单洞，多道门禁（`gitignore-shape`、`run-bundle-clean`、`bare-path`、`asset-lanes`）都要为它们单独开特例，而执行整树清理 `rm -rf runtime` 反而会让工作树变脏。
2. **顶层目录无封闭注册表**：代码、tsconfig 与工具脚本随手往 `runtime/` 顶层新建目录（`tsc-cache/`、`coverage-ratchet/`、`eval-reports/`、`feedback-drafts/`、`company-root-process-smoke/`、`install-lifecycle-smoke/`），既未统一登记，也没有任何静态检查阻断继续平铺膨胀。
3. **清扫射程滞后且存在 bucket mtime 缺陷**：[prune-runtime.mjs](../../../tools/repo/prune-runtime.mjs) 的候选根漏掉 `runtime/tmp/`、`runtime/web-logs/`、`runtime/reports/`、`runtime/cache/` 等新落点，且对 `harness-home/sessions/` 只读第一级 `<workspace-slug>` 桶目录的 `mtime`——只要任一会话触及该工作区，整桶老会话就被判为 `fresh` 永远清不掉。

## 决定

1. **`runtime/` 整树完全忽略，合同上收进 [docs/contracts/runtime.md](../../../docs/contracts/runtime.md)**：
   - 撤销 `runtime/` 内部的两份 tracked README（及其 `.gitignore` 白名单、`run-bundle-clean` 特例与历史指针，旧路径纳入 `retired-path` 退役表），`.gitignore` 简化为单一 `runtime/`，确保整删 `runtime/` 零 git 副作用。
   - [docs/contracts/runtime.md](../../../docs/contracts/runtime.md) 成为 `runtime/` 布局、隔离不变量与清扫策略的唯一合同（与 `data-model.md` 管整树忽略的 `company-workspace/` 同构）；[repo-hygiene.md](../../../docs/contracts/repo-hygiene.md) 只负责 git 边界与跨环境规则。
2. **封闭七槽单源注册表与防漂移守卫**：
   - 在 [repository-layout.mjs](../../../tools/lib/core/repository-layout.mjs) 新增唯一闭集 `RUNTIME_SLOTS` / `RUNTIME_TOP_DIRS` 与 fail-closed 构造器 `runtimePath()`，顶层只允许 `harness-home`、`rehearsal-workspace`、`pw-browsers`、`tmp`、`cache`、`web-logs`、`reports`。
   - 所有 smoke 沙盒收口到 `runtime/tmp/`，编译与覆盖率缓存收口到 `runtime/cache/`，评估与反馈草稿收口到 `runtime/reports/`；[runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts) 静态扫描代码、测试、tsconfig 与 CI 工作流，凡出现未登记 `runtime/<slot>` 或 `.gitignore` 恢复 `!runtime/` 例外即红灯；索引层零 tracked 则由 [run-bundle-clean.mjs](../../../checks/gates/run-bundle-clean.mjs) 与 [no-tracked-ignored.mjs](../../../checks/gates/no-tracked-ignored.mjs) 把守。
3. **四档分层清扫与叶子会话判定**：
   - [prune-runtime.mjs](../../../tools/repo/prune-runtime.mjs) 与 [tools/lib/core/prune-runtime.mjs](../../../tools/lib/core/prune-runtime.mjs) 改为四档策略：永久保留核心身份/配置、`--tmp-days 1` 清 `tmp/` 与易逝诊断/日志、`--days 7` 按**叶子 `<slug>/<session-id>` 目录**的 `mtime` 清会话并连带清理空桶、孤儿 `session_projcache`、`web-logs/` 与 `reports/`（仍受 tracked Markdown 引用与 git tracked 保护），以及显式 `--include-cache` / `--include-browsers` / `--reset-rehearsal` / `--prune-unregistered` 与未登记顶层项审计告警。

## 备选方案

1. **继续保留 `runtime/` 下的 tracked README，只补清单**：被否。只要 `runtime/` 内部还有 tracked 文件，`.gitignore` 白名单漏洞和各门禁特例就消不掉，维护者仍无法把 `runtime/` 当成可随时整删的一次性运行态目录。
2. **将 `runtime/` 规则直接并入 `docs/contracts/repo-hygiene.md`**：被否。`repo-hygiene.md` 关注 git 边界与跨 OS 可移植性且已接近字节预算上限，把内部七槽、四档 TTL 与 `harness-home` 结构硬塞进去会混杂职责并迫使反复裁减跨平台规则；独立合同 `docs/contracts/runtime.md` 与 `data-model.md`、`release.md` 对齐，长期更稳定。
3. **把 `pw-browsers/` 也嵌套进 `runtime/cache/pw-browsers/`**：被否。CI 工作流（`ci.yml` / `fresh-clone.yml`）与本机已普遍将 `PLAYWRIGHT_BROWSERS_PATH` 指向 `runtime/pw-browsers`，保留它作为封闭七槽之一即可获益且免除无谓的缓存重下与 CI 改动；而其余分散的缓存、报告与 smoke 落点则一并归槽。
4. **仅靠 `prune-runtime.mjs` 事后清理，不加静态防漂移测试**：被否。历史证明只要缺写入侧约束，新脚本就会继续随手在 `runtime/` 顶层造新目录。

## 后果

- **买到**：`runtime/` 达到与 `company-workspace/` 同等的“整树可抛”卫生度；写入端受单源封闭槽位与静态扫描约束，不会再随性平铺；`prune-runtime.mjs` 真正能按叶子会话、孤儿投影缓存与分层 TTL 回收空间并抓出未登记目录。
- **付出**：新增一份受 `doc-budget` 约束的合同文件 [docs/contracts/runtime.md](../../../docs/contracts/runtime.md)；若未来确实需要第 8 个 `runtime/` 顶层槽位，必须同步修改 `RUNTIME_SLOTS`、合同文档与防漂移测试（有意提高新增顶层目录的门槛）。

## 验证

- 封闭七槽、`.gitignore` 零例外与防漂移守卫：[runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts)（向代码或测试写入未登记 `runtime/<slot>`、或在 `.gitignore` 恢复 `!runtime/` 白名单均红）。
- 索引零 tracked 守卫：`checks/gates/run-bundle-clean.mjs` 与 `checks/gates/no-tracked-ignored.mjs`（`git add -f` 任一 `runtime/` 文件即红）。
- 清扫策略纯逻辑与未登记项识别：[prune-policy.spec.ts](../../../tests/repo/structure/prune-policy.spec.ts)（条目级 TTL 退化或漏报未登记项即红）。
- 槽位路径校验：[repository-layout.spec.ts](../../../tests/tools/repository-layout.spec.ts)（传入未登记槽位不抛错即红）。
- 全仓门禁与 Note 约束：`pnpm verify`（`gitignore-shape`、`run-bundle-clean`、`doc-budget`、`retired-path`、`notes-format`、`notes-supersession`、`md-links`）与 `pnpm notes:audit`。
