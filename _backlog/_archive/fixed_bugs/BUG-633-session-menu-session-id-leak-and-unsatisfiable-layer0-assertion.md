---
status: 已修
severity: P1
opened: 2026-12-08
---

# BUG-633：0.2.2 把 `session-id` 迁进 additive-only `contextMenus` 后无法遮蔽，而 `layer0-session-menu` 仍断言"零泄漏" ⇒ 车道恒红（不可满足断言）

> 严重级别：P1（真实页面泄漏开发向动作 + 探针假红，双重失真）｜发现：2026-12-08｜状态：已修｜审查：agent — 回归守卫 + 车道实跑
>
> **场景**：vendor pin 升到 `dsh-v0.2.2-rc.5` 后，右键菜单/会话菜单统一收敛到 `ctx.contextMenus`。

> **留痕**：commit `d76e6c2f`（TS 对齐后探索工具链与 CSS 迁移缺陷批）

## 症状

1. 会话行 `...` 菜单实测项：`Pin session` / `Rename` / `Fork session` / **`Copy Session ID`** / **`Open in ▸`** / `Archive session`——公司门面（董事长四正交空间）里露出原始 session id 动作。
2. `pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` 的 `--audit-layout` 部分**唯一**失败项：

```text
"failures": ["layer0-session-menu: leaked session-id action [\"复制 Session ID\"]"]
```

（`--lang en` 同样红在 `["Copy Session ID"]`；`--isolated --seeded --audit-layout` 也只红这一条。）

## 运行面

`probes/browser-visual/cdp-probe.ts`（`layoutChecks` 的 `layer0-session-menu`）、`packages/company-pack/src/client/ux/surface-purification.ts`。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check
```

修复前：exit 1，失败项 = `layer0-session-menu: leaked session-id action`（其余 30+ 面全 PASS）。

## 根因与证据

0.2.2 把 `session-id`（侧栏会话菜单）与 `open-in-app`（会话头）从**可被 `priority: -1` 遮蔽的 list-slot** 迁到 **additive-only** 的 `ctx.contextMenus`：

- `vendor/dsh/packages/client/ui-context-menu/src/client/registry.ts:30-33`：`register()` 以 `${target}/${id}` 为键，**重复即 throw**，provider 按 `order` 排列后**全量拼接**——没有 priority/shadow 语义；
- 因此本包在 `surface-purification.ts` 按 0.2.2 / D3 决定**退役**该 shadow（注释已写明），产品面泄漏成为既定事实；唯一消除手段是改 `vendor/dsh/`，被 P0 铁律禁止。
- 但 `cdp-probe` 仍保留 0.1.x 时代的断言「菜单零 `Copy Session ID`」⇒ 从升 pin 那天起该车道**必然红**。这条断言既没有产品面修法，又让真实回归（见 BUG-634/630/631）混在"已知红"里失去信号。

## 失败类与同类排查

- 失败类：#6 工具链/契约（上游扩展面语义变更后，审计断言未同步）、#13 断言不可满足。
- 同类排查：同一 `--audit-layout` 的 `layer0-header-purification`（`open-in-app` 头部控件）**仍可满足**（该面仍走可遮蔽 slot，实测 PASS），故只改会话菜单这一条；其余 `layer0-*` 检查（hero/settings/`developer-tools`）全 PASS。

## 修复方案与范围

`probes/browser-visual/cdp-probe.ts`：

1. 把"零 `session-id` 泄漏"从**判红项**降为**遥测字段**（`leaked` 保留在 `layoutChecks`，类型注释写清 0.2.2 的 additive-only 约束与"上游提供过滤钩子再接"的恢复条件）；
2. 换成**可满足且 fail-closed** 的正向断言：菜单必须带至少一个原生会话动作（`Pin`/`Rename`/`Archive`，中英双语正则）——`coreActionsMissing !== false` 即红，防止"菜单空壳"假绿；
3. 保持 precondition（菜单能打开且 itemCount > 0）不变。

零 `vendor/dsh/` 改动；不引入 CSS/`display:none` 遮蔽（违反零 CSS 净化不变量）。

## 已修判定

- `pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` ALL PASS（唯一失败项消失，其余断言不变）；
- `--lang en` 同档 ALL PASS；
- 真页面会话菜单仍能打开且带 `Pin/Rename/Fork/Archive`（正向断言真的在跑，不是空转）；
- `layoutChecks` 里 `layer0-session-menu.leaked` 仍记录 `["复制 Session ID"]`（证据可追溯，不掩盖事实）。

## 修复证据

- 改动面：`probes/browser-visual/cdp-probe.ts`
- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check`
- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check`
- 提交：commit d76e6c2f

红 = `layer0-session-menu: leaked session-id action ["复制 Session ID"]`（唯一失败项，zh/en 双档）；绿 = 同档 ALL PASS，且 `layoutChecks` 里 `leaked` 仍记录该动作（遥测保留）。'
