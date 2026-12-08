---
status: 修复就绪
severity: P2
opened: 2026-12-08
---

# BUG-636：子代理对话页签在标题投影缺失时把**裸 session id** 当标题，正文首行再重复一次

> 严重级别：P2（信息卫生；与 BUG-635 同现场，但属可独立修的回退策略）｜发现：2026-12-08｜状态：修复就绪
>
> **场景**：从作战室「推门直聊 ↗」打开成员/子代理对话（右栏 `subagentchat` 资源页签）。

## 症状

页签标题 = `9bae5478-ee0b-4a45-8b0d-2be2ad46a2f2`（裸 session id），而同一成员在席位里显示的是人类标题 `VP-Eng Follow-up Audit`；页签正文首行又重复这个裸 id。

## 运行面

上游 `ui-subagent` 的 `sidebarRightTabs.register({ kind: 'subagentchat', title: … })`：标题 = `byId[child].projectionValues.subagent.label ?? childSessionId`。本包只负责构造地址（`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts` 的 `buildSubagentChatAddress`）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep
# 打开「已交付后追问遇阻现场」→ 右栏「作战室」→ 席位「推门直聊 ↗」
```

## 根因与证据

上游标题函数在 `subagent` 投影缺失时**直接回退到 childSessionId**（`vendor/dsh/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx`）：

```ts
: ctx.sessions.list.getSnapshot().byId[child]?.projectionValues?.subagent?.label ?? child
```

投影缺失的现实成因 = BUG-635（header 缺 `origin`，subagent 投影建不起来）；但"把内部 id 直接当 UI 标题"这个回退策略本身也不友好：真实世界里任何投影未就绪的瞬间（冷启、刷新失败、migration-required）都会闪出裸 id。

## 失败类与同类排查

- 失败类：#6 工具链/上游契约回退策略、#2 client UI 信息卫生。
- 同类排查：同一页签的 `data-sidebar-right-tab`/`RoleTabTitle`/`MotionTabTitle`（本包自有 title provider）在投影缺失时分别回退到角色名/动议 slug，均非裸 id；只有上游 `subagentchat` 这一路会露裸 id。

## 修复方案与范围（候选，未实施）

- 本包侧（零 vendor 改动）：`openSubagentAside` 打开前若能从名册/`subagentCatalog.label` 拿到人类标题，则**不走上游 title 回退**——即在本包注册一个 `subagentchat` 的同 kind 标题覆盖（若上游支持 `priority: 'extension'` 覆盖 title 函数）；
- 若上游 title 不可覆盖：在页签正文（本包 `sidebar.chat.conversation` 无注入权）之外，至少让本包在 `作战室` 席位提供可读标题（已具备），并把该回退登记为上游缺陷（vendor 只读，见 `external.md`）。

## 已修判定

- 子代理页签标题在 `subagent` 投影缺失时显示人类标题或中性词（如「成员对话」），不再出现裸 `session-<uuid>`；
- 页签正文首行不再重复裸 id。
