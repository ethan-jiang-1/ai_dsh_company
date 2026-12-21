---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-839：`sharedDocOwner` 漏白名单 `mrd.md`、`prd.md`、`strs.md`，多节点模式下 VP-Eng 永被阻断无法写 PRD

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`compliance-guards.ts` 的 `DRAFT_OWNER_BY_FILE` 将 `drafts/mrd.md` 与 `drafts/strs.md` 归属 `cmo`、`drafts/prd.md` 归属 `vp-eng`，且硬门禁要求写 `drafts/prd.md` 前同目录下必须已存在 `drafts/mrd.md`。然而多节点共享投影白名单 `sharedDocOwner` 对 `deliverables/<slug>/drafts/*.md` 只认 `<role>.md`（`isRoleId(role)`），对 `mrd.md`、`prd.md`、`strs.md` 一律返回 `undefined`——导致 `hub-docs.ts` 永不同步这三个核心交付物草稿，多节点模式下 `vp-eng` 节点始终看不到 `cmo` 写的 `drafts/mrd.md`，被合规守卫永久拦截无法撰写 PRD。

## 运行面
`lib` + `host`（`packages/company-pack/src/lib/company/shared-doc-paths.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`、`hub-docs.ts`）。

## 复现
直测 `sharedDocOwner`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { sharedDocOwner } from './packages/company-pack/src/lib/company/shared-doc-paths.ts'
console.log({
  mrd: sharedDocOwner('.dsh-company/deliverables/d1/drafts/mrd.md'),
  prd: sharedDocOwner('.dsh-company/deliverables/d1/drafts/prd.md'),
  strs: sharedDocOwner('.dsh-company/deliverables/d1/drafts/strs.md'),
  cfo: sharedDocOwner('.dsh-company/deliverables/d1/drafts/cfo.md'),
})
EOF
```
实跑结果：`{ mrd: undefined, prd: undefined, strs: undefined, cfo: 'cfo' }`。

## 根因与证据
- `packages/company-pack/src/lib/company/shared-doc-paths.ts`（L15-24,38-42）：第 21 行 `if (parts.length === 5 && parts[3] === 'drafts') return roleOwner(parts[4])`，而 `roleOwner` 仅判断 `isRoleId(role)`（未接入 `mrd.md`/`strs.md` → `cmo`、`prd.md` → `vp-eng` 映射，亦未覆盖 `<role>-review.md`）。
- `packages/company-pack/src/host/delegation/compliance-guards.ts`（L44-54,610-617）：`DRAFT_OWNER_BY_FILE` 声明 `'mrd.md': 'cmo'`、`'strs.md': 'cmo'`、`'prd.md': 'vp-eng'`；第 613-616 行在 `drafts/mrd.md` 不存在时硬性拦截 `vp-eng` 写 `drafts/prd.md`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑 / 跨模块映射漂移）与 `#13`（多角色合规门禁协同）。
- 同类排查：`compliance-guards.ts:62` 同时允许 `<role>-review.md`，但 `shared-doc-paths.ts` 也未纳入该命名；两处各自维护一份 draft owner 表，违反单一事实源。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：将草稿文件名到负责角色的映射抽为 `lib/` 唯一事实源（涵盖 `mrd.md`、`strs.md`、`prd.md`、`<role>.md` 与按需确认 `<role>-review.md`），由 `sharedDocOwner` 与 `compliance-guards.ts` 共同消费；并补多节点 `cmo` → `vp-eng` 跨节点 PRD 门禁集成测试。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（多节点研发协作核心链路 MRD→PRD 永久阻断）。

## 已修判定
- `sharedDocOwner` 对 `drafts/mrd.md`、`drafts/strs.md` 返回 `'cmo'`，对 `drafts/prd.md` 返回 `'vp-eng'`，且与 `compliance-guards.ts` 共用同一映射；
- 多节点模式下 `cmo` 写 `mrd.md` 同步至 Hub 后，`vp-eng` 节点可正常通过 `prd-gate` 撰写 `prd.md`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/shared-doc-paths.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/lib/company/shared-doc-paths.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/lib/company/shared-doc-paths.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
