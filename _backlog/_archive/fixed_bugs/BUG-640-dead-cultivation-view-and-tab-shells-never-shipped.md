---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-640：培养全页壳 `CultivationView` / `CultivationTab` 已无生产入口却留在源码与基线里——`CultivationView.module.css` 因此永远不进 bundle（28 vs 29）

> 严重级别：P2（维护债 + 可观测口径失真；无用户可见功能）｜发现：2026-12-09｜状态：已修｜审查：agent — 守卫重落 + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `279e1f72`（死培养全页壳退役）

## 症状

1. `src/client/cultivation/CultivationView.tsx` 与 `src/client/tabs/CultivationTab.tsx` **零生产 importer**（只有各自的 spec）；
2. 因此 `CultivationView.module.css` **永远不进 client bundle**——`client-load` 车道统计的 `module=28` 与盘上 29 份 `*.module.css` 长期对不上（历史卡片与审计报告都反复为此对账）；
3. 三份基线 JSON（`coverage-baseline` / `no-unknown-casts-baseline` / `static-audit-baselines`）仍为这两个文件记地板与冻结值，跑棘轮时是幽灵键；
4. `tab-icons.tsx` 里的 `CultivationTabTitle` / `CultivationGuideEntry` / `CultivationGuideIcon` 只被这两个死件消费。

## 运行面

已删除：src/client/cultivation/CultivationView.tsx（含同目录 CultivationView.module.css）、src/client/tabs/CultivationTab.tsx、tests/client/cultivation/cultivation-view.spec.ts、tests/client/tabs/cultivation-tab.spec.ts。仍在：`packages/company-pack/src/client/contract/tab-icons.tsx`、三份 `checks/lib/*baseline*.json`（已去死键）、`packages/company-pack/src/README.md`、`tests/client/cultivation/cultivation-board.spec.ts`（承接 BUG-334/315 守卫）。

## 复现

```sh
rg -n "CultivationView|CultivationTab" packages/company-pack/src --glob '!**/CultivationView.tsx' --glob '!**/CultivationTab.tsx'
```

期望零生产引用（实际只有 `tab-icons` 的别名与 README 描述）。

## 根因与证据

2026-11 的培养入口收归 HQ（`HqCultivationWorkshop` + `CultivationBoard/Inbox/Compose`）后，全页壳 `CultivationView`/`CultivationTab` 的注册被摘掉，但文件与测试留了下来：

- 死件扫描（`from './x'` 相对导入）：两者 `importers = 0`；
- 反证：`CultivationView.module.css` 在 `client-load` 的 `style[data-plugin]` 统计里从不出现（module=28），而盘上有 29 份 `*.module.css`。

## 失败类与同类排查

- 失败类：#6 工具链/仓卫（死件与基线漂移）。
- 同类排查：`contract/session-source.ts` **不是死角**（`company-hq.tsx` 用裸 `import '../contract/session-source.ts'` 做类型增广，死件扫描只认 `from '…'` 会漏掉裸 import——本卡的错误假设已被这一条推翻，保留在案）。

## 修复方案与范围

删除两个死件、`CultivationView.module.css`、两份只测死件的 spec、`tab-icons` 里只服务死件的三个导出；三份基线 JSON 删对应键；`src/README.md` 的 `cultivation/` 行去掉这两个壳。零 `vendor/dsh/` 改动。

## 已修判定

- `rg` 复核零生产引用、三份基线无死键、`client-load` 仍 ALL PASS（`module` 计数按新盘面）；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` / `coverage:ratchet --force` 全绿；
- 培养域其余组件（Board / Inbox / Compose / ContextPicker / use-cultivation-board）与 HQ 工坊行为不变。

## 修复证据

- 改动面：删除 `packages/company-pack/src/client/cultivation/CultivationView.tsx`（含同目录 `CultivationView.module.css`）、`packages/company-pack/src/client/tabs/CultivationTab.tsx` 与两份只测死件的 spec；修改 `packages/company-pack/src/client/contract/tab-icons.tsx`、三份 `checks/lib/*baseline*.json`、`packages/company-pack/src/README.md`、`tests/client/cultivation/cultivation-board.spec.ts`
- 红：`npx vitest run tests/client/cultivation/cultivation-board.spec.ts`
- 绿：`npx vitest run tests/client/cultivation/cultivation-board.spec.ts`
- 提交：commit 279e1f72

红 = 把退役两件放回源码树 ⇒ 「BUG-315：已退役的全页壳不得回归」用例立刻红（`existsSync` 为 true）；同时
`coverage/no-unknown-casts/static-audit` 三份基线因幽灵键与盘面不一致而红。
绿 = 同档 42/42 通过（含重落的 BUG-334 en 损坏历史告警用例）；`pnpm test` 340 文件 3554 用例、`verify` 72/72、
真浏览器 `--isolated --seeded` 与 `client-load`（module 计数按新盘面）全绿。
