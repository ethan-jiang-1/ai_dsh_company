# Agent Note: 全界面 UI/UX 缺陷清零、单一事实源配合逻辑与对比度门禁加固

Status: implemented

> Owns: `packages/company-pack/src/host/delegation/company-session-pulse.ts#companySessionPulseDefinition`
> Pin: `tests/host/delegation/company-session-pulse.spec.ts`
> Supersedes: 无

## 问题

在现有自动化探针与无头组件测试通过的前提下，真实观察窗多视口走查（亮/暗主题、长周期多成品与历史多轮会话）仍暴露出四类结构性缺口：

1. **会话状态与草稿作用域分散**：`TurnTail`、`HuddleRibbon`、`SessionRowPulseHover` 与 `LiveMatterDesk` 各自推导完成/遇阻与过程草稿范围，导致已交付会话同时显示「遇阻」「任务 0/7」并扫入跨动议历史草稿。
2. **培养专页挂载即建会话且缺乏跨角色目标参数**：打开高管培养专页自动创建持久化 `[培养工坊]` 会话污染侧栏与 `@` 补全，且跳转培养页丢失草稿与来源上下文。
3. **样式优先级与呈现细节失守**：公司全局 `global.css` 的 `:is(...) [data-tone=...]` 权重仅 `(0,2,0)`，被后加载的 `vendor/dsh` `Tag.module.css`（`.tag[data-tone=...]`）覆盖；`MotionDossierTab` 并列渲染两排重复 `.md` 按钮；培养记录行把 `**…**` 与三级灰正文直接暴露在浅色底上。
4. **浏览器对比度审计存在盲区**：`tools/lib/probe/browser-audit.ts` 忽略祖先 CSS `opacity < 1` 合成、一刀切跳过所有可见 `aria-hidden="true"` 公司徽标、把公司容器内 `[data-tone]` 标签降级为上游 telemetry，且含死选择器与漏扫 `wk-hq-body`/Portal。

## 决定

1. **以 `companySessionPulse`（`stateVersion: 7`）作为跨区态势单一事实源**：在 `company-session-pulse.ts` 中绑定 `activeMotionSlug` / `motionSlugs` / `presentedAtRevision` / `postDeliveryFailedIds`（仅追加可选字段，兼容旧事件重放）。`LiveMatterDesk` 按 `motionSlugsKey` 稳定筛选本案草稿并避免引用抖动重拉；`HuddleRibbon` 在已交付且无活跃/待拍板/交付后新失败时隐身；`countLiveTeamTasks` 返回 `{ active, completed, total }` 消除 `0/7` 误读。
2. **培养动作支持显式 `--role=<target>` 与惰性工坊（方案 A）**：在 `cultivation-command-codec.ts`、`cultivation-transitions.ts` 与 `cultivation.ts` 中为 `adopt`/`reject`/`share` 增补可选 `--role=<target>`（缺省沿用 `face.role`，显式传入仍强制经 `remoteSeatGateError` fail-closed 拦截远端席位）；`hq-workshop.tsx` 取消挂载自动建会话，改为展示带示例议题的显式启动卡片；`compose-intent-store.ts` 完整保留草稿与来源；`@` 公司角色触发器置顶至 `order: -10`。
3. **公司作用域样式权重与卷宗/目录体验收口**：`global.css` 将公司作用域标签规则提升为 `span[data-tone=...]`（权重 `(0,2,1)`，无 `!important`、零 vendor class hash 耦合）并纳入 `[data-delegation-capsule]` 与 `[data-company-toast]`；`cultivation.module.css` 显式覆盖紧凑 Markdown 与路径目录三级灰；`deliverables-index.json`（保持 `schema: 1`）在既有 `final.md` 读取中顺带提取可选 H1 `title`；`MotionDossierTab` 在可预览态合并为单一「预览 + 新页签打开」草稿条并外露已归档角标与禁用原因；`CultivationMine` / `CultivationInbox` 统一经 `ledgerInline` 渲染成对加粗。
4. **加固 `tools/lib/probe/browser-audit.ts`**：实现逐层 source-over `opacity` 与背景合成、放行可见的公司视觉徽标（仍跳过 `aria-hidden` 祖先下的模态背景内容）、识别公司容器内的 `[data-tone]` 标签并清理死选择器、补齐 HQ/Hub/Resource/Signoff/Toast/Portal 与 `wk-hq-body` 覆盖。

## 备选方案

- **仅推迟创建培养工坊会话而不引入 `--role`**：虽减少部分误创建，但用户切入任意非当前角色专页执行采纳/拒绝时仍会悄悄创建持久化会话污染侧栏与 `@`，未消除根因。
- **保留客户端全盘扫描过程草稿并在 UI 侧猜测过滤**：无法可靠区分历史动议与当前会话，且放大跨动议串台与重拉循环。
- **在 `global.css` 加 `!important` 压制上游 `Tag`**：破坏样式层叠可维护性，改用 `span[data-tone=...]` 抬升权重至 `(0,2,1)` 即可零 `!important` 稳定胜出。
- **继续一刀切跳过 `[aria-hidden="true"]` 文本**：导致待拍板角标与角色徽标等可见元素的低对比回归永久逃逸。

## 后果

- **买到**：会话状态跨区自洽、零幽灵培养会话且保留远端席位 fail-closed 边界、双主题（亮/暗）与中英文界面均达 WCAG AA、浏览器门禁真实接住透明度/徽标/公司标签三类低对比回归。
- **付出**：`companySessionPulse` 投影状态升版至 `stateVersion: 7`（需兼容旧事件重放）；`global.css` 需维护受限的公司容器作用域清单（新增公司顶层挂载容器时需同步加入 `:is(...)`）；`browser-audit.ts` 对公司徽标对比度更严格，未来上游色板调整可能更快触发红灯。

## 验证

- `tests/tools/browser-audit.spec.ts`：覆盖死选择器清理、HQ/Portal/`wk-hq-body` 覆盖、`opacity` 合成、可见公司 `aria-hidden` 徽标与公司作用域 `[data-tone]`（红形态：还原任一修复即从 `issues` 静默漏检）。
- `tests/host/delegation/company-session-pulse.spec.ts`：验证 `stateVersion`、动议 slug 绑定与交付后新失败追踪（红形态：去掉 `postDeliveryFailedIds` 或 slug 绑定即红）。
- `tests/host/cultivation/interface-card-and-seat-gate.spec.ts`：验证显式 `--role` 与 `remoteSeatGateError` fail-closed 隔离（红形态：绕过远端席位闸门即红）。
- `tests/client/ui/client-css.spec.ts`：验证公司作用域 `span[data-tone=...]` 权重与 `color-mix` 令牌配方、`:hover` 与 `prefers-reduced-motion` 纪律（红形态：回退为 `[data-tone=...]` 或裸单类覆写即红）。
- `tests/client/cultivation/cultivation-board-actions.spec.ts` 与 `tests/client/ux/company-resources.spec.ts`：验证 `CultivationMine` 内联加粗、`MotionDossierTab` 单一草稿条与已归档禁用原因（红形态：回退纯文本或双排按钮即红）。
- `checks/lanes/ui-scene.entry.ts`（`--isolated --expected` / `--audit-layout --slash-check` / `--lang en` / `--seeded`）：验证真实 Chromium 下空壳金样、多视口布局、对比度、斜杠命令、EN 零残中与满载世界（红形态：任意公司标签跌破 AA、溢出、残中或控制台错误即红）。
- `pnpm verify` 与 `pnpm notes:audit --strict`：核验门禁、分层、链接、债务上限与 Note 规范（红形态：新增克隆/越界依赖/`vendor/dsh` 改动或 Note 缺边即红）。
