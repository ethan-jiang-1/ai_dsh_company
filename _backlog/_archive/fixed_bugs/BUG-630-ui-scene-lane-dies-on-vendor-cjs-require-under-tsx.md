---
status: 已修
severity: P0
opened: 2026-12-08
---

# BUG-630：`ui-scene` 真浏览器车道在导入期崩溃——`createRequire` 载入的 vendor 构建产物被 tsx 按 `tsconfig` paths 换成 vendor TS 源并以 CJS 编译

> 严重级别：P0（阻断）｜发现：2026-12-08｜状态：已修｜审查：agent — 回归守卫 + 车道实跑
>
> **场景**：TS 对齐第 3 阶段把 `tools/` 全量迁 `.ts` 后，车道的跑法从 `node checks/lanes/*.entry.mjs` 变成 `pnpm exec tsx checks/lanes/*.entry.ts`。

> **留痕**：commit `d76e6c2f`（TS 对齐后探索工具链与 CSS 迁移缺陷批）

## 症状

`pnpm exec tsx checks/lanes/ui-scene.entry.ts`（任何参数，含 `--help`）**在导入期**即抛：

```text
vendor/dsh/packages/util/time/src/rrule.ts:15
const { Weekday, rrulestr } = rrulePackage
TypeError: Cannot destructure property 'Weekday' of 'import_rrule.default' as it is undefined.
    at Object.<anonymous> (.../vendor/dsh/packages/util/time/src/index.ts:49:23)
```

⇒ `ui-scene` 全档（`--isolated` / `--seeded` / `--expected` / `--lang en` / `--audit-layout`）不可用，`BUG-609/611/613/614/615/616/617` 这批真浏览器守卫**全部失守**；`keyless-lane` 把 `ui-scene` 归入"真浏览器档（`--browser` 才跑）"，所以每周 CI 也不会发现。

## 运行面

`tools/drivers/seed-session.ts`（`ui-scene` 唯一消费者）、根 `tsconfig.json` 的 vendor `base` paths、`vendor/dsh/packages/util/time/`。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --help
```

最小等价复现（5 行）：

```ts
import { createRequire } from 'node:module'
const requireVendor = createRequire(import.meta.url)
requireVendor('vendor/dsh/packages/session/session-persistence-jsonl/lib/index.js') // ← TypeError
```

## 根因与证据

根 `tsconfig.json` extends `vendor/dsh/tsconfig.base.json`，其 `paths` 把 `@deepseek-ai/*` 指向 `vendor/dsh/packages/<pkg>/src/`（注释写明：让 tsx/tsc 解析到源码而非构建产物）。tsx **尊重该映射**。

`seed-session.ts` 原先用 `createRequire` 载入 `.../lib/index.js`（CJS 构建产物）；该产物内部 `require('@deepseek-ai/dsh-util-time')` 被 tsx 改写成 **vendor TS 源**并按 **CJS** 编译（`Module._compile`）。vendor 源码是 ESM 写法（`import rrulePackage from 'rrule'`），在无 `esModuleInterop` 的 CJS 输出下取 `import_rrule.default` = `undefined` ⇒ 顶层解构抛错。

对照实验：把同一路径换成 `await import('../../vendor/dsh/packages/session/session-persistence-jsonl/lib/index.js')` 走 ESM 链（`vendor/dsh/package.json` 为 `"type": "module"`）⇒ 正常返回。

## 失败类与同类排查

- 失败类：#6 工具链/加载器（迁移后加载语义漂移）。
- 同类排查：`createRequire` 载入 vendor 构建产物的点共 2 处——`tools/drivers/seed-session.ts`（本卡，断）与 `tools/drivers/sdk-eval-driver.ts`（载入 `packages/sdk/client/lib/index.js`，该包依赖链不含 `util/time`，`behavior-eval --mock` 实测仍 PASS，登记为同族风险不修）；其余 `createRequire` 均为 `js-yaml`/`tsdown` 等 npm 包，不受 paths 影响。

## 修复方案与范围

`tools/drivers/seed-session.ts`：把模块顶层的 `requireVendor(...)` 改成**惰性动态 ESM `import()`**（`new URL(..., import.meta.url).href`，进程内缓存、失败不缓存），`persistSeedSessions` 内 `await` 取 `{ Context, jsonlPersistence }`。零 `vendor/dsh/` 改动。

## 已修判定

- `pnpm exec tsx checks/lanes/ui-scene.entry.ts --help` 输出用法且 exit 0；
- `pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded` 与 `--lang en` 恢复 ALL PASS；
- `behavior-eval --mock` 仍 ALL PASS（确认没有把另一条 vendor 载入路径改坏）。

## 修复证据

- 改动面：`tools/drivers/seed-session.ts`
- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --help`
- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --help`
- 提交：commit d76e6c2f

红 = 导入期 `TypeError: Cannot destructure property 'Weekday' …`（exit 1，连 `--help` 都起不来）；绿 = 打印用法并 exit 0（同一命令，修前修后各跑一次）。'
