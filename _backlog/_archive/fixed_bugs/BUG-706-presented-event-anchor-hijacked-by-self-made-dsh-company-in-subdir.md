---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-706：子目录会话里自造 `.dsh-company` 会劫持 `deliverables/presented` 事件锚点：真盘静默丢事件，宿主把派生索引写进自造目录

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

会话 cwd 在公司盘子目录 `<ws>/sub`，且该子目录存在一份 `.dsh-company/kb`（`/company-settings`/`/deliverables audit` 在子目录会话里会造，模型 `write` 也能造）：

- 用真盘路径 `present` 一个 `<ws>/.dsh-company/deliverables/<slug>/final.md`，真盘 catalog 永远 `presented: null`（事件被记到自造盘）；
- 宿主把 `deliverables-index.json`/ledger 写进该自造 `.dsh-company`（判别项 `trap_catalog_written_for_file_inside_trap=true`）；
- 无任何告警。

## 运行面

host/index（`resolveEventWorkspace` 的 `session/event`）+ host/ledger。

## 复现

```sh
pnpm exec vitest run --config runtime/tmp/e2e-2026-12-14/anchor-hunt/vitest.probe.config.ts --reporter=verbose
```

关键输出（[A]）：

```text
control_root_anchor_d1=true
control_plain_subdir_d2=true
experiment_trap_subdir_d3=null
trap_catalog_written_for_file_inside_trap=true
trap_catalog_presented_f1=true
```

## 根因与证据

1. `index.ts:331-340` 的 `resolveEventWorkspace` 用 `findCompanyWorkspaceRoot(rawCwd,false)` 取“最近祖先含 `.dsh-company`”；子目录自造盘抢在真盘前。
2. 判据 `paths.ts:54-63` 只要求 `.dsh-company` 目录 + kb/deliverables，不校验是否 boot 公司盘/已初始化次盘。
3. 同类入口：`verdict-hash-tool.ts:57-58`、`workspace-fence.ts:141`、`prd-gate.ts:187`、`compliance-guards.ts:433`。

## 失败类与同类排查

- **失败类**：#10 工作区锚点；#1 审计事件丢失。
- **同类排查**：BUG-685（命令/启动策略同锚点）、BUG-689（fence 锚点）、BUG-699（编制守卫）。

## 修复方案与范围

- **改动面**：`index.ts`/`paths.ts`：事件锚点优先 boot 公司盘或已初始化次盘（bundle/identity），不因子目录自造 `.dsh-company` 改锚；无 bundle 的自造盘不得作为事件目标。
- **不改面**：合法次盘事件；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 审计权威可被静默劫持。

## 已修判定

- 子目录会话 present 真盘 final 后，真盘 catalog 记 presented=true；自造盘不接收派生写入；普通子目录仍上溯真盘。

## 修复证据

- 改动面：`packages/company-pack/src/index.ts`、`packages/company-pack/src/host/workspace/session-company-root.ts`
- 红：让事件锚点退回 findCompanyWorkspaceRoot(rawCwd) → 子目录自造盘抢锚断言红 → `pnpm test tests/host/workspace/session-company-root.spec.ts tests/host/index/host-loader-composition.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/workspace/session-company-root.spec.ts tests/host/index/host-loader-composition.spec.ts` 全绿
- 提交：commit b42f133e
