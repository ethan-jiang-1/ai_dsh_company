# Agent Note: W5 第一刀——registerTitle / mainViewSession 从 client/index.ts 抽出

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/wiring/title-wiring.ts#registerTitle`
> Pin: `tests/client/company-client-lifecycle-and-surface.spec.ts`
> Supersedes: 无

## 问题

`client/index.ts` 1063 行：标题/角色色条的 `registerTitle`（~105 行）与 `mainViewSession` 等内联在入口 `apply` 文件里，入口文件等于「什么都装」的上帝文件（W5）。

## 决定

新建 `client/wiring/title-wiring.ts`：`registerTitle`、`mainViewSession` 与 `DEV_TITLE_PREFIX_RE` 等纯 helper 移过去（行为逐字不变，只把 registerTitle 导出）；`client/index.ts` 改为 `import { mainViewSession, registerTitle } from './wiring/title-wiring.ts'`，删掉搬运后不再使用的 import。`client/index.ts` 1063 → 947 行（-116 净）。

## 备选方案

- **只拆成两个文件但复制状态**：不做；同义，只是搬家。
- **先拆 locales.ts**：超大（1743 行）、改动面更大；先从这个自包含、边界清晰的 wiring 开始。
- **一次拆完全 5 个上帝文件**：风险大；W5 按片推进。

## 后果

- **买到**：入口文件 -11%；title 逻辑有独立 home；client 测试 1305 仍全绿、dup 0 clones。
- **付出**：新模块 126 行；index 的 import 清单变小（已清 unused）。
- **未覆盖**：W5 其余（cultivation.ts / company-resources.tsx / locales.ts / company-hq.tsx / 测试瘦身）。

## 验证

- `tests/client/`（含 company-client-lifecycle-and-surface 的 registerTitle 用例）全绿；`pnpm dup` 0 clones；`pnpm typecheck` / `pnpm lint` / `pnpm verify` 全绿。

相关：W5 [motion-resource-text 抽出](2026-12-29-r2-w5-motion-resource-text-extraction.md)。
