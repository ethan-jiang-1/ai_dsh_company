---
status: 调查中
severity: P0
opened: 2026-12-23
---

# BUG-1089：prd-gate.ts 用 findIndex 定位 .dsh-company，祖先目录同名时完全绕过 present 质量门禁

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
当工作区位于任何名为 `.dsh-company` 的祖先目录下（如 `/Users/alice/.dsh-company/proj/.dsh-company/deliverables/red-motion/final.md`），`prd-gate.ts` 的 `findIndex` 锚定到外层目录，将内层路径判为 `non-deliverable`，完全跳过 PRD/REQ/交付校验并放行 `present`。

## 运行面
host（commands / prd-gate）

## 复现
```sh
node --import tsx/esm -e "
import { gateToolCall } from './packages/company-pack/src/host/commands/prd-gate.ts';
console.log(await gateToolCall({ name: 'present', arguments: { files: [{ path: '/Users/alice/.dsh-company/proj/.dsh-company/deliverables/red-motion/final.md' }] } }, { cwd: '/Users/alice/.dsh-company/proj', readFile: () => { throw new Error('SHOULD_BE_CALLED'); } } as any));"
# 实测输出：undefined（readFile 根本未被调用，门禁被完全绕过）
```

## 根因与证据
`packages/company-pack/src/host/commands/prd-gate.ts`（行 99,119,165-171,196-209） 使用 `findIndex` 而非 `lastIndexOf`（同类 `presented-ledger.ts:293`、`cultivation-storage.ts:98` 已改为 `lastIndexOf`）。

## 失败类与同类排查
守卫解析分裂 / 质量门禁绕过（RE-31 Ch.02 `ParseGap`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
改用 `lastIndexOf('.dsh-company')`（或复用统一路径切分原语）。

## 已修判定
上述复现路径触发 `readFile` 与完整 PRD/REQ/delivery 校验。
