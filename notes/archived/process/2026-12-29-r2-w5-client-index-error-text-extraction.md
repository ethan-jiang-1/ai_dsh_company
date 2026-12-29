# Agent Note: W5 第十八刀——client errorText helper 抽到 wiring/error-text.ts（收尾 coverage-ratchet）

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/wiring/error-text.ts#errorText`
> Pin: `tests/client/company-client-lifecycle-and-surface.spec.ts`
> Supersedes: 无

## 问题

`coverage-ratchet` 余 4 项里 2 项在 `client/index.ts`（86/87.23 stmt、66.86/69.26 br）：其私有 `errorText`（134–148）在测试里从未被任何 catch 触发（statements 138–146 全裸）。同时 `pack-exports.spec` 只允许 client 入口导出 `apply`/`inject`——直接 `export errorText` 会红（实测）。

## 决定

把 `errorText` 搬到新模块 `client/wiring/error-text.ts`（export），`client/index.ts` import 使用；`tests/client/company-client-lifecycle-and-surface.spec.ts` 加 1 个用例覆盖 Error / string / `{message}` / 普通对象 / 循环对象 / toJSON 抛非 Error 六条分支。`client/index.ts` coverage → 87.46/71.33（过线）。顺带 `src/README.md` wiring 清单补 `error-text`。

## 备选方案

- **从 client/index export 供测试**：pack-exports 只许 apply/inject → 红；改搬模块。
- **不覆盖**：留着 4 项 ratchet 红；不行。

## 后果

- **买到**：coverage-ratchet 仅剩 `company-hq.tsx` 1 个文件（2 指标）；errorText 有直接单测。
- **付出**：新 13 行模块 + import 改动。
- **未覆盖**：`company-hq.tsx`（92.55/83.79 vs 92.92/84.3）本轮未动。

## 验证

- `pnpm verify` / lint / typecheck 全绿；full `pnpm test` 全绿；coverage-ratchet 复跑只剩 company-hq。
