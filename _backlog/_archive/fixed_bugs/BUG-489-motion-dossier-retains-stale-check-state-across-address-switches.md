---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-489：`MotionDossierTab`（`keepMounted: true`）切换动议 `address` 不重置检查状态且缺卸载/代数竞态保护

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit a6ce9253

## 症状

在右栏「动议卷宗（`MotionDossierTab`，采用 `keepMounted: true` 复用组件实例）」中查看动议 A 并点击运行 `/prd` / `/req` / `/delivery` 检查后，在同一页签打开动议 B（或在检查尚在进行中切换）：
1. 动议 B 的页面下方仍保留动议 A 上次运行完的 `checkState` 结论文本与标签，张冠李戴；
2. 当动议 A 的检查请求尚在飞行时切换为动议 B，动议 B 的全部检查按钮被错误置灰禁用，随后动议 A 请求完成直接覆盖写入动议 B 的结果框。

## 运行面

`client`（`packages/company-pack/src/client/ux/company-resources.tsx`）。

## 复现

```sh
git grep -n -C 10 "triggerCheck\|runningCheck" packages/company-pack/src/client/ux/company-resources.tsx
```

1. 核对 `packages/company-pack/src/client/ux/company-resources.tsx:202-238, 763`：`MotionDossierTab` 内部定义了组件状态 `runningCheck` 与 `checkState`，并在第 763 行启用 `keepMounted: true`，但既未以 `address` 为内部视图传递 React `key`，也没有任何监听 `address` 变化重置态或比对 `activeAddressRef` / 卸载守卫的 `useEffect`。

## 根因与证据

复用了带本地状态的 `MotionDossierTab` 作为常驻挂载资源视图（`keepMounted: true`），却没有按资源地址 `address` 隔离/重置检查状态并守卫异步回填。

## 失败类与同类排查

- 失败类：**`keepMounted` 组件实例跨资源地址复用状态泄漏 + 无代数异步竞争守卫**。
- 同类排查：同文件 `RoleProfileTab` 为纯展示无本地异步检查状态，无此泄漏；`MotionDossierTab` 是唯一带运行命令本地状态者。

## 修复方案与范围

- 将 `MotionDossierBody` 按 `address`（或 `data.slug`）设置 React `key`，或显式加 `useEffect([address])` 清空 `checkState`/`runningCheck` 并在 `.then`/`.catch`/`.finally` 比对当前活跃地址与挂载态。
- 零改 `vendor/dsh/`。

## 已修判定

- 在 `MotionDossierTab` 运行动议 A 检查后切到动议 B，动议 B 不继承动议 A 的 `checkState` 或按钮禁用状态，即使异步检查中途切走也不会把 A 的结果回填到 B。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`
- 红：`MotionDossierTab`（`keepMounted: true`）切 `address` 不重置 `checkState`/`runningCheck` 且旧请求延迟回填；运行 `npx vitest run tests/client/ux/company-resources.spec.ts` 中 `BUG-489` 相关断言红
- 绿：监听 `address` 重置状态并加入 `runSeqRef`/`mountedRef` 代数竞争守卫；同一命令 `npx vitest run tests/client/ux/company-resources.spec.ts` 全绿
- 提交：commit a6ce9253
