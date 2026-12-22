---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-985：SignoffToolView 与 6 处角色白名单用 in 查普通对象，原型链键绕过守卫

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（e5e58abf）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全套 B2 spec 与 typecheck 绿
>
> **留痕**：commit e5e58abf

## 症状
决策或 preset 为 `"toString"` / `"constructor"` / `"hasOwnProperty"` 时，`key in obj` 返回 `true`，绕过白名单检查；`company-hq.tsx` 更会把 `Object` 构造函数直接作为 React 子节点渲染导致崩溃。

## 运行面
client（`signoff-card.tsx:151-153`；`company-hq.tsx:2197`；`company-turn-tail.tsx:224`；`contextual-actions.tsx:135`；`company-tabs.tsx:181-185`；`session-chrome.tsx:38`；`ambient-chrome.tsx:113`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch9.ts
# 输出：F2 prototype in ROLE_COPY / ROLE_MARK: true true true
```

## 根因与证据
`DECISION_TAG`、`ROLE_MARK`、`ROLE_COPY` 均为普通字面量对象且未用 `Object.hasOwn` / `isRoleId`。第四轮候选（`SignoffToolView`）复核确认并扩面至 6 处。

## 失败类与同类排查
原型链混淆 / 非公司会话泄漏。

## 修复方案与范围
全部改用 `Object.hasOwn` 或 `isRoleId`（或将字典改为 `Object.create(null)`）。

## 已修判定
输入 `"toString"` / `"constructor"` 全部按未知值回退，不命中原型链。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/signoff-card.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/company-turn-tail.tsx`、`packages/company-pack/src/client/ux/contextual-actions.tsx`、`packages/company-pack/src/client/tabs/company-tabs.tsx`、`packages/company-pack/src/client/ux/session-chrome.tsx`、`packages/company-pack/src/client/ux/ambient-chrome.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/ux/signoff-card.spec.ts` BUG-985 命中原型链键 toString
- 绿：7 处改为 Object.hasOwn 后 `pnpm exec vitest run tests/client/ux/signoff-card.spec.ts` 绿（12 passed）
- 提交：commit e5e58abf
