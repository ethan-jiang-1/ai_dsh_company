---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-863：客户端 `side`/fork 误投父会话、支援子代理丢 Guide/@/快捷键且 `live-matter-desk` 饿死日期草稿

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
客户端会话家族判定与工作台投影存在三组同类漂移：
1. **`side`/fork 混淆（`BUG-621`/`BUG-684` 遗漏点）**：`contextual-actions.tsx:135` 永真式 `origin === 'subagent' || parentId !== undefined` 把独立 `side`/fork 会话的 `parentId` 传给 `register-s1-ux.ts:439`，导致内联培养错误提交到父会话 `root-A`（甚至不同角色/已归档会话）；`cultivation-context-data.ts:242` 在父会话归档时隐藏活着的 `side`/fork 会话且 `rowCwdOf` 只走一跳丢深度-2 子代理；`session-chrome.tsx:62` 把独立 `side`/fork 并入父会话悬浮角标计数；
2. **支援子代理双投影漂移**：`register-s2-ux.ts:75-133` 直接对子代理调 `readPresetOf` 未解析 `rootId`，遇到 `worker`/`worker-research` 等支援 preset 即让 Today's Desk `select()` 返回 `null`（覆盖 `company-guide.tsx:138-153` 的根继承语义），同时禁用 `@` 角色提及与 `Alt+Shift+1/2/3` 快捷键；
3. **日期草稿被字典序饿死**：`live-matter-desk.tsx:86-93` 对 `.dsh-company/deliverables/` 目录名做 `b.localeCompare(a)` 并仅取前 `MAX_DRAFT_MOTION_DIRS = 3` 个，任何字母序高于 `'2'` 的 3 个无日期目录（如 `alpha`、`beta`、`gamma`，即便空目录）即可永久隐藏全部 `2026-*` 活跃日期动议草稿。

## 运行面
`client`（`contextual-actions.tsx`、`register-s1-ux.ts`、`cultivation-context-data.ts`、`session-chrome.tsx`、`register-s2-ux.ts`、`live-matter-desk.tsx`）。

## 复现
对照上述 6 个源码点可用 Slot/单测确定性复现：
```sh
node --import tsx/esm --input-type=module <<'EOF'
// 1. side/fork 误投：byId 含 fork-B (origin:'side', parentId:'root-A', preset:'cfo') 与 root-A (preset:'ceo')
//    点击 AssistantCultivateAction -> register-s1-ux.ts:439 targetSession 变为 'root-A'
// 2. 支援子代理丢 Desk：lead-1 (ceo) 下子代理 sub-1 (origin:'subagent', preset:'worker-research')
//    register-s2-ux.ts:130-131 readPresetOf 返回 'worker-research' -> select() 返回 null
// 3. 日期草稿饿死：['alpha', 'beta', 'gamma', '2026-12-20-active'].sort((a,b)=>b.localeCompare(a)).slice(0,3)
//    -> ['gamma', 'beta', 'alpha']，活跃日期目录被截断
EOF
```
实跑核验：`['alpha', 'beta', 'gamma', '2026-12-20-active'].sort((a, b) => b.localeCompare(a)).slice(0, 3)` 恒排除 `'2026-12-20-active'`。

## 根因与证据
- `packages/company-pack/src/client/ux/contextual-actions.tsx:133-156` 与 `packages/company-pack/src/client/ux/register-s1-ux.ts:431-452`：未按 `origin === 'subagent'` 区分真实子代理与 `side`/fork。
- `packages/company-pack/src/client/contract/cultivation-context-data.ts`（L192-197,236-248）：第 242 行漏判 `origin === 'subagent'`，第 192-196 行 `rowCwdOf` 仅上溯 1 跳。
- `packages/company-pack/src/client/ux/session-chrome.tsx:53-70`：第 62 行未限 `origin === 'subagent'` 即并入父 `family`。
- `packages/company-pack/src/client/ux/register-s2-ux.ts:75-133`：未与 `company-guide.tsx:135-153` 共用 `resolveRootSessionId`。
- `packages/company-pack/src/client/tabs/live-matter-desk.tsx:75-93`：按名称字典序而非实际存在草稿及修改时间排序并过早 `slice(0, 3)`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client 投影一致性 / 视图筛选）。
- 同类排查：`BUG-621`、`BUG-684` 已修复 `buildDelegationTree` 与 `cultivation-context-data.ts:247`，但遗漏了上述 4 处 `side`/fork 调用点；`BUG-546` 支持无日期交付物目录后未同步更新 `live-matter-desk.tsx` 排序策略。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：上述 4 处统一按 `entry?.origin === 'subagent'`（复用单一 helper）识别子代理，不把 `side`/fork 当子代理；`rowCwdOf` 改为带环保护的逐跳上溯；`register-s2-ux.ts` 复用 `resolveRootSessionId` 继承根会话角色；`live-matter-desk.tsx` 改为筛选真实存在草稿的目录并按活跃时间或合理上限排序。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（误操作父会话、破坏支援子代理导航并隐藏活跃动议草稿）。

## 已修判定
- `side`/fork 会话内联培养目标为自身而非父会话、归档父会话不隐藏活着的 fork、悬浮角标不串计 fork；
- 支援子代理视图正确显示 Today's Desk 并启用 `@` 与快捷键；
- 存在 ≥3 个无日期目录时 `2026-12-20-active/drafts/*.md` 仍可见。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/contextual-actions.tsx`、`packages/company-pack/src/client/contract/cultivation-context-data.ts`、`packages/company-pack/src/client/ux/session-chrome.tsx`、`packages/company-pack/src/client/ux/register-s1-ux.ts`、`packages/company-pack/src/client/ux/register-s2-ux.ts`、`packages/company-pack/src/client/tabs/live-matter-desk.tsx`
- 红：删除本轮修复/回归断言时，`pnpm test tests/client/ux/contextual-actions.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/client/ux/contextual-actions.spec.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
