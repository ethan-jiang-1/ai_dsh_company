---
status: 已修
severity: P1
opened: 2026-12-10
---

# BUG-668：作战室「推门直聊 ↗」打开的子代理对话页签**正文空白**且页签不被选中

> 严重级别：P1（核心协同入口失效：点「推门直聊」看似无反应，切到新页签是空白；BUG-636 修法引入的回归）｜发现：2026-12-10（用户观察窗点名：「推门直聊 有问题，点击后都是空内容」）｜状态：已修｜审查：agent — keyless 红→绿 + prove-it-red + 活体推门实测；用户 2026-12-10 视觉验收通过（实拍右栏已显示对话与输入框）

> **同模块 14 天内第 2 次逃逸**（BUG-636 → 本卡）：按 [dev-loop §5](../../docs/guides/dev-loop.md#5-记录与收尾)「二次复发收敛法则」，禁交第 3 个局部补丁，须收敛单一架构缝。

## 症状

从作战室席位点「推门直聊 ↗」：右栏出现新页签（标题正确，如「VP-Eng Follow-up Audit」），但**选中态仍停在「作战室」**（点完像没反应）；手动切到新页签，正文**完全空白**（无消息、无 composer）。

## 运行面

client（`src/client/ux/subagent-chat-title.ts` 接管 `subagentchat` kind + 上游 `ui-subagent` body 槽 + `ui-sidebar-right` tab-registry）。

## 复现

```sh
source tools/dev/env.sh && PLAYWRIGHT_BROWSERS_PATH="$PWD/runtime/ms-playwright" pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep
# 读「--keep 实例」URL；浏览器打开 → 关掉 Get-started 遮罩 → 左栏点「已交付后追问遇阻现场」
# → 右栏「作战室」→ 席位「推门直聊 ↗」→ 观察：选中页签仍是「作战室」；点新页签 → 正文空白
```

活体探针（本卡实跑）：`[data-ops-seat-open="3f65673f-…"]` 点击后 `right tabs now: ["作战室","VP-Eng Follow-up Audit"]`；`selectedTab: "作战室"`；显式点选新页签后 `selectedTab` 仍 `"作战室"`、`anySidebarChat: false`、`[data-slot-root]` 为空。

## 根因与证据

**根因**：BUG-636 的标题接管（commit `850e99e4`）以 `priority: 'extension'` 注册了 `kind: 'subagentchat'`，`id: 'dsh-company-pack/subagentchat-title'`，**只给了 `title` / `canOpen`，没有 body**。而上游 tab-registry 契约（`vendor/dsh/packages/client/ui-sidebar-right/src/client/tab-registry.ts` L18-21）：

> "A kind may carry one `builtin` and one `extension` registration at once: **the extension is the one in force** — claims, `get`, the guide page, **and the body** and title, which the seat finds **under the definition's own `id`**"

⇒ extension 一旦注册，**body 也从 extension 定义自己的 id 找**，不会回落到 builtin。上游 body 槽是以 `key: SUBAGENT_CHAT_ID`（= `'subagentchat'`）注册的 `sidebar.right.pane.tab`，与本包定义 id 不一致 → 找不到 body → `SidebarChatTab` 不挂载 → 空白；页签选中态也因此不提交。

**证据**：
- 读码：`registerSubagentChatTitle`（`subagent-chat-title.ts` L83-92）无 `sidebar.right.pane.tab` 注册；上游 `registerSidebarChat`（`ui-subagent/src/client/sidebar-chat/index.tsx` L160-184）body 槽 key = `SUBAGENT_CHAT_ID`。
- 活体：上方探针数据（`anySidebarChat: false`，无 `[data-sidebar-chat]` 根）。
- 时序：BUG-636 之前「推门直聊」可用（Slice 2「本案现场」交付时实拍过原生 `subagentchat` 推门）；`850e99e4` 之后未再实跑推门——BUG-636 的验证只测了标题，没测 body 仍挂载（验证缺口 = 本卡 `## 失败类与同类排查`）。

## 失败类与同类排查

- **失败类**：「接管一半」——extension 注册某 kind 时只覆盖关心的字段，误以为其余字段回落 builtin。**契约是整体接管**（body / title / guide / claims 全部走 extension 的 id）。
- **同类排查**：全仓 grep `priority: 'extension'` / `kind:` 注册面——凡注册已存在 builtin kind 的，必须同时承担 body（或复用上游 body 槽并以**相同 id** 注册）。本仓其余 `sidebarRightTabs.register` 调用点逐一核对（见 `## 已修判定`）。
- **验证缺口**：BUG-636 的 `tests/client/ux/subagent-chat-title.spec.ts` 只断言标题函数，不断言「接管后 body 槽仍挂载」。

## 修复方案与范围

**收敛单一架构缝（不打第 3 个局部补丁）**：`registerSubagentChatTitle` 改为**完整接管**——同一 `id` 下同时注册 body 槽（复用上游 `SidebarChatTab` 组件经槽位 `renderSlot` 转发，或直接把本包定义 id 改成 `SUBAGENT_CHAT_ID` 让上游 body 槽 key 命中）。零改 `vendor/dsh/`。

## 已修判定

修成什么算修好（全部满足）：
1. 推门直聊后新页签**被选中**且正文有内容（`[data-sidebar-chat]` 根存在、含 composer）。
2. 标题三级回退（BUG-636）不回归：标题 = 人类可读，非裸 id。
3. keyless：`tests/client/ux/subagent-chat-title.spec.ts` 新增「extension 接管后 `sidebar.right.pane.tab` 仍能解析到 body」断言（红形态 = 只注册 title 不注册 body → 红）。
4. 活体：seeded 实例推门探针 `anySidebarChat: true` 且 `selectedTab` = 新页签。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/subagent-chat-title.tsx`（撤销 `sidebarRightTabs` 的 `extension` kind 接管；改为在 `sidebar.right.pane.tab.title` 座位以上游 builtin id 为 key 注册标题组件）、`tests/client/ux/subagent-chat-title.spec.ts`（新增 BUG-668 两条守卫）、`tests/client/company-client-composition.spec.ts` 与 `tests/client/company-client-lifecycle-and-surface.spec.ts`（页签类型注册清单回到四个 hub 页签）。
- 红：`pnpm test tests/client/ux/subagent-chat-title.spec.ts`（把 `sidebarRightTabs.register({ kind:'subagentchat', priority:'extension' })` 接回 = 还原修复）→ `接管后 kind 的 in-force 定义仍是上游 builtin ⇒ body 座位按上游 id 派发到真实 body 组件` 红：`expected 'dsh-company-pack/subagentchat-title' to be '@deepseek-ai/dsh-client-ui-subagent'`。
- 绿：同一条命令 `pnpm test tests/client/ux/subagent-chat-title.spec.ts`（撤销接管 = 接回修复）→ `Tests 3 passed (3)`；`pnpm test tests/client` → `Test Files 87 passed (87) / Tests 975 passed (975)`；活体 seeded 实例推门后 `[data-sidebar-chat]` 存在、正文 138 字符、composer 在位。
- 提交：commit cd630dee

> **留痕**：commit `cd630dee`（规则面：`sidebarRightTabs` 的 kind 只能整体接管——要么同时给 body，要么不接管；写进 `subagent-chat-title.tsx` 文件头注）。
