---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-444：多工作区下非启动工作区缺 `kb/deliverables-index.json`，HQ「台账与成品」误报红字「成品目录暂不可读」

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：commit 1e335683

## 症状

在同一 DSH Web 实例中注册了多个已初始化的公司工作区（例如启动工作区为 `company-workspace`，同时侧栏挂接了已初始化 `.dsh-company/` 的 `rehearsal-workspace`）时，切换到非启动工作区的会话并打开 HQ「台账与成品」或右栏「档案室」，下方「台账」正常显示空态，上方「成品」却报红字错误：`成品目录暂不可读（请确认当前工作区已初始化公司盘）`。

真机观察窗实证（`rehearsal-workspace` 已含 `.dsh-company/deliverables/`、`.dsh-company/kb/motion-ledger.md` 与 `startup-options.json`）：打开 HQ → `台账与成品` 即见上述红字报错。

## 运行面

`host`（`packages/company-pack/src/index.ts`）与 `client`（`packages/company-pack/src/client/tabs/DeliverablesTab.tsx`）。

## 复现

```sh
ls -la company-workspace/.dsh-company/kb/deliverables-index.json runtime/rehearsal-workspace/.dsh-company/kb/deliverables-index.json
```

启动 `pnpm window`（`workspace = company-workspace`）后，仅 `company-workspace` 生成了 `deliverables-index.json`，`rehearsal-workspace` 缺失该索引文件；选中 `rehearsal-workspace` 会话打开 HQ「台账与成品」即复现红字错误。

## 根因与证据

1. `packages/company-pack/src/index.ts:396-414` 的 `initializeCatalog()` 仅在插件启动时对单一配置工作区调用一次 `regenerateCatalog(workspace, ...)`，不会为 DSH 内已登记或后续打开会话的其他已初始化公司工作区补建 `kb/deliverables-index.json`。
2. `packages/company-pack/src/client/tabs/DeliverablesTab.tsx:373-381` 对 `readCatalog` 的 ENOENT（`status: 'unreadable'`）未区分「文件尚未生成（零成品）」与「未初始化公司盘 / 读取故障」，直接报红字 `deliverables.unreadable`。

## 失败类与同类排查

- 失败类：**多工作区冷启动索引缺失 + ENOENT 误报红错**。
- 同类排查：右栏 `档案室` 与 `MotionDossierTab`（`company-resources.tsx:620`）共享同一 `readCatalog` 路径，受同源影响。

## 修复方案与范围

- Host 侧在会话打开/创建于已含 `.dsh-company/` 的其他工作区时按需补建 `kb/deliverables-index.json`（幂等且受 `existsSync(companyHome)` 守卫），或由客户端区分缺失索引与权限/解析故障；
- 补充多工作区初始化与空索引读取单测。
- 零改 `vendor/dsh/`。

## 已修判定

- 在多工作区环境下切换到第二个已初始化但尚无交付物的公司工作区，HQ「台账与成品」与右栏「档案室」展示「尚无正式交付件」空态而非红字错误。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/catalog.ts`
- 红：若 `api-session/added` 与 `workspaceRegistry` 启动扫盘不调用 `ensureSecondaryWorkspaceCatalog`，运行 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 中 `BUG-444` 用例红（次工作区缺 `deliverables-index.json`）
- 绿：通过 `dataBlocked` fail-closed 守卫后自动为次工作区补建 `kb/deliverables-index.json` 并保持非公司盘零写入，同一命令 `npx vitest run tests/host/index/host-loader-composition.spec.ts` 全绿
- 提交：commit 1e335683
