---
status: 待落地
opened: 2026-12-29
---

# 推敲：R3 Wave 2 — 深 Seam 收口与真 `Replace, don't layer` 标杆

> 立卡：2026-12-29 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：note — `notes/implemented/architecture/2026-12-29-r3-deep-seams-and-invariant-tests.md`

**问题与期望结果：** 剩余斜杠命令仍靠手工字符串拼拆；`src/lib/` 与 `client/` 零 Zod 边界校验（多份核心 store 靠 `typeof` 猜形状）；`company-hq.tsx` 膨胀至 61 hooks 且 `company-hq.spec*` 家族达 8 文件 / 7,347 LOC（0/7 `SlotTestRuntime`、`bug-graduation.json` 为空）。期望收口命令 codec、核心 `src/lib/` Zod 边界、编译期 `t()` `{param}` 类型加固，并以无头 HQ 状态与零依赖 `mulberry32` 属性不变量首次真用 `bug-graduation.json` 替换疤痕微测。
**当前情况：** EXP-4 已验证 `company-hq-round3.spec.ts` 可从 490L 压至 127L（−74.1%）、`vi.fn` 28→0、`[data-*]` 30→0、`BUG-1214/1215/1218` 首次毕业过 `guard-red-record`、`coverageReport` 126ms 且变异 2ms 真红；AST 实测现行 `t()` 调用 `0/713` 不匹配，故类型化 `t()` 属预防加固。
**未决问题：** 无。
**下一步：** 按 2A–2D 落地命令 codec、核心 `src/lib/` Zod schema、`hq-state.ts` 深化 + `company-hq.spec*` 属性/旅程替换与 `bug-graduation.json` 毕业、编译期 `LocaleParams<K>`。

## 范围与排除项

- 范围：`packages/company-pack/src/lib/commands/`、`src/lib/{company,cultivation,presence,deliverables}/`、`src/host/hub/hub-store.ts`、`src/client/{locales.ts,ux/hq-state.ts,ux/company-hq.tsx}`、`checks/lib/bug-graduation.json`、`tests/lib/commands/`、`tests/client/ux/company-hq*`、生成物 `tests/BUG-COVERAGE.generated.md` 与 `tests/CENSUS.generated.md`。
- 排除：不引入 `fast-check`（沿用仓内零依赖 `mulberry32` 惯例）；不双通道重复登记已被标题守卫覆盖的 `BUG-1212`；不碰 `vendor/dsh/`。

## What 契约

- Current -> Desired：命令手工拼串、`src/lib/` 手写 JSON 猜形状、61-hook 上帝壳 + 7,347L 疤痕微测 + 0 条 `bug-graduation` → 对称 encode↔decode codec、核心 store Zod `safeParse`、更薄 `company-hq.tsx` + `mulberry32` 属性/旅程测试净减测试总 LOC 与 `vi.fn`/`[data-*]`、`bug-graduation.json` 非空（≥15 条）、编译期 `t()` `{param}` 校验。
- 失败路径 User Stories：
  - 命令参数含空格/引号/控制字符时 encode↔decode 往返无损或明确拒绝；
  - store JSON 损坏/字段越界/高 schema 时 `safeParse` 返回 fail-closed 错误态，不崩溃不写脏盘；
  - multi-node 缺 `self` 会话时 `resolveBucketActionTarget` 绝不回落 `primaryId`（`BUG-1214`）；
  - `interface.md` 截断（`eof=false`）仍保留已解析名片元数据并置 `truncated`（`BUG-1218`）；
  - 传入错误 `{param}` 名时 `tsc` 编译期报错。
- Schema / 硬不变量：`src-layering` 零跨域边/零环；`guard-red-record` 零双通道冲突；`bug-coverage` 覆盖数不低于 `1099/1204`；`company-hq.spec*` 家族总 LOC 净下降。
- 预约定公开 Seam（抓什么 / 漏什么 / 耗时）：codec round-trip、`safeParse` 边界、headless HQ 状态机 + `mulberry32` 属性测试 + `bug-graduation.json`（抓状态转移与边界破坏，漏真浏览器像素回归，单测 `<2s`）。
- Out of Scope：不重做整个 UI 视觉样式；不引入新 npm 依赖；不碰 `vendor/dsh/`。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/lib/commands/ tests/client/ux/ tests/repo/budget/bug-coverage.spec.ts` | codec/HQ 属性/旅程全绿，`bug-graduation.json` 非空且覆盖数不退化 | 变异回退/双通道冲突/覆盖下降即红 |
| `pnpm typecheck && pnpm lint && pnpm dup` | 全 tsconfig 面含编译期 `t()` 参数校验通过，零 lint/dup 违规 | 错 `{param}` 或分层违规即红 |
| `pnpm verify --only guard-red-record,src-layering,spec-duplicates --fail-fast` | 全绿 | 无红配方或双登记即红 |

## 落地证据

- 改了哪些系统面（路径）：待实施回填。
- 实跑命令与结果：`pnpm typecheck && pnpm exec vitest run tests/client/ux/ tests/repo/budget/bug-coverage.spec.ts`（待实施回填真实输出与 commit SHA）。

## 关闭条件

全部验收标准实跑全绿、`company-hq.spec*` LOC 与 hook 数显著下降、`bug-graduation.json` ≥15 条、1 篇架构 Note 落地且经并行 `Standards+Spec` 盲审无 blocker 后归档。
