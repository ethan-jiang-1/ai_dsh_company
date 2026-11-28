---
topic: ux-ui-rethink
intent: W0 实机/真实装配运行时探针实证：验证 4 项未用过的 DSH 高阶能力边界、锁定降级策略并记录上游 DSH 能力反哺清单
---

# W0 · DSH 客户端与 Host 高阶能力实机探针实证报告

> **运行环境**：基于 `vendor/dsh` `dsh-v0.2.1-rc.5`（零修改）与 `dsh-company-pack@0.11.11`（产品包零修改）。
> **探针脚本**（gitignored）：`runtime/tmp/ux-rethink-probes/w0-capabilities.spec.ts`（在真实生产 `bootClient` + `WEB_PROFILE_BUNDLES` 装配下执行，`pnpm exec vitest run --config runtime/tmp/ux-rethink-probes/vitest.w0.config.ts runtime/tmp/ux-rethink-probes/w0-capabilities.spec.ts` → **4/4 PASS，5.22s**）。

---

## 一、四项实机探针结论总览

| 探针 | 验证目标 | 结果 | 关键实测边界与 W1–W4 设计锁定 |
|---|---|---|---|
| **W0-1** | `ctx.uiConversation.userText.register` + `conversation.user.text.node` + `ReferenceChip` | **PASS** | 上游规则 `order` 梯次：`session` = `10`、`file`/`folder` = `30`。公司规则设 `company-role` = `20`、`company-req` = `25`，实测混合文本中 `@vp-eng`/`@cfo` 胜过 `file`、`REQ-001`/`MR-002` 精确命中，同时 `@README.md`、`@docs/`、`/req check` 与显式 `@[...](dsh-session:...)` 均零冲突；卸载后干净回退。`evaluate` 须传 `{ text, facts: {} }`（因 `session-reference-rule` 读 `facts.sessionLabels`）。 |
| **W0-2** | `ctx.resources.register` + `sidebarRightTabs` + `pin` + 错误帧 | **PASS** | `ResourceRegistry.consume()` 直接存 `frame.error`，**无需 runtime import `@deepseek-ai/dsh-typert-protocol`**（完全守住 `PLATFORM_MODULES` 11 包白名单）。`ui-sidebar-right` 自动对打开的资源页签调用 `ctx.resources.pin(address, signal)`：pin + UI 订阅双持有仅开 1 条流（`openCount === 1`）；切走 Tab 卸载组件不中断流（`abortedCount === 0`）；关 Tab 立即 abort（`abortedCount === 1`）；卸载插件快照归 `none`。按需资源页签不写 `guide`、不进静态 2-Tab 注册表，不污染 `ui.expected.json`。 |
| **W0-3** | `conversation.hero.brand.mark`、`sidebar.session.row.hover`、`sidebar.workspaces.session.menu.item`、`sidebar.right.tab.menu.item`、`sidebar.right.tab.guide.entry` | **PASS** | ① `conversation.hero.brand.mark` 完全空闲（`entries().length === 0`，官方 `ui-brand-official` 有意留空）。② `sidebar.workspaces.session.menu.item` 上游顺序 `pin(100)/rename(200)/fork(300)/archive(400)/session-id(450)`，公司条目排在 `350`/`360`。③ `GuideBody` 阈值 `MAX_DESCRIBED_ENTRIES = 4`，公司右栏静态页签从 3 收到 **2** 后总数 ≤ 4，**直接撤掉整页 chain 覆写 `CompanyGuideHub`，回归原生 `GuideBody` 居中 R20 胶囊与快捷键提示**！ |
| **W0-4** | Host `sessionProjections` 折叠实时公司态势 | **PASS**（带边界） | 核对真实 `SessionEventMap`：`tool/call` 含 `{ callId, name, arguments: string }`、`tool/result` 含 `{ message: { toolCallId, isError } }`、`turn/end` 含 `{ reason: { kind } }`。单会话内事件（待双签计数、已 `present` 路径、已委派角色、最近回合终态）可完全走 Host `companySessionPulse` 投影实时推送（0 轮询）；跨会话/多人模式磁盘变更不在单会话事件流内，W4 采用**投影版本号失效触发 + 面板可见态节流**，彻底消灭盲目 `2s/15s/30s` 后台定时轮询。 |

---

## 二、原始实跑红→绿记录

1. **首跑红（暴露真实上游契约）**：`W0-1` 首次调用 `evaluate({ text })` 抛出 `UserTextTransformError: user-text rule "session" failed to evaluate (Cannot read properties of undefined (reading 'sessionLabels'))`——证伪了“可省 `facts`”假设；同期 `W0-2 / W0-3 / W0-4` 一次全绿。
2. **修后绿**：补齐 `{ text, facts: {} }` 后复跑同一命令 → `Test Files 1 passed (1) | Tests 4 passed (4)`（耗时 `5.22s`，零报错）。

---

## 三、上游 DSH 能力反哺清单（Upstream DSH Feedback）

> 本仓严守 `vendor/dsh` 只读零改动铁律；以下是在打造旗舰示范插件时发现的 3 处上游平台增强建议，W1–W4 全部采用表内规范解法，不做 CSS/DOM Hack。

1. **`ui-primitives` `ReferenceChip` 扩展图标/色调支持**：当前 `ReferenceChipProps.appearance` 为封闭联合 `'session' | 'file' | 'folder' | 'skill' | 'command'`。第三方领域芯片（如高管角色 `@vp-eng`、需求 `REQ-001`）只能复用 `'session'`/`'file'` 或自绘对齐 `.refChip` 几何的令牌按钮。建议上游允许可选 `icon?: ReactNode` 与语义 `tone`。
   - **本仓规范解（W2）**：角色芯片复用 `ReferenceChip(appearance="session")` + 语义 wrapper class 承载角色指示点，需求芯片复用 `ReferenceChip(appearance="file")`，完全沿用原生点击/选区防误触行为。
2. **`EmptyHero.tsx` `.heroWorkspaceRow` 单行 `nowrap` 对 `conversation.hero.options` 的宽度约束**：上游 `.heroOptions { flex: none }` 放在单行不换行的 `.heroWorkspaceRow` 内，插件放多个胶囊会在 960–1280px 或右栏展开时裁断。建议上游文档明确 `hero.options` 仅放 1 个紧凑控件，或在窄屏允许换行。
   - **本仓规范解（W1）**：`conversation.hero.options` 收缩为 **1 枚紧凑的「动议模板」`Menu` 触发按钮**（展开后选经典动议预填），在 960/1280/1440px 永不裁断。
3. **跨会话/工作区级推送通道（Workspace Projection / File Watch Push）**：`sessionProjections` 对单会话实时推送极佳，但针对共享工作区状态（如多人模式下另一成员写入 `.dsh-company/deliverables/` 或 `ledger.md`），插件尚无原生工作区级事件推送通道。
   - **本仓规范解（W4）**：单会话态势走 Host `sessionProjections`（零轮询）；跨会话/工作区盘面走「`companySessionPulse` 投影变更自动失效刷新 + 仅面板挂载且页面可见时低频保鲜 + Tab 菜单内原生刷新动作」，清退后台无差别 `2s/15s/30s` 空轮询。
