---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-447：管理者文案与双语细节残留（英文单复数错、策略空态作用域写错、中文夹杂 `veto`/旧黑话、按钮无障碍名缺失）

> 严重级别：P2（次要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断

> **留痕**：commit d7d225e7

## 症状

提交 `679701f5` 完成界面减重后，多处用户直接可见的文案、双语语法与无障碍标注仍存在明显不一致或错误：
1. **英文单复数错语法**：仅有 1 条日常对话时，HQ 显示 `"1 casual chats hidden"`（`locales.ts:1109`，缺 `*One` 单数键；同文件另有 `deliverables.totalSuffix` `"Total 1 deliverables"` 等）。
2. **策略空态作用域写错**：无会话打开 HQ「启动策略」页签时，`hq.strategyEmpty`（`locales.ts:508`）写「即可在此调整**该会话**的协作偏好」，而有会话后同一面板写「**项目策略**：这个项目里所有角色都按这里来」（实际持久化于工作区级 `.dsh-company/startup-settings.json`），误导用户以为策略只作用于单条会话。
3. **同卡/同屏术语割裂与未译英文**：
   - `SignoffComposerCard`（`locales.ts:459,466`）：中文提示夹杂未译英文 **`veto`**（「拒绝则退回修改或行使 veto」），且点击「同意推进」后状态标签退回旧黑话 **`已批准双签`**；
   - HQ 总览示范区（`locales.ts:505,528-540`）：折叠标题写「查看示例场景（3）」，展开后按钮仍写 **`发起动议`**、冷启动标题写 **`快速发起示范动议`**、卡片名写 **`8.8 折红线双签测验`**；HQ 培养工坊右侧文案写工程发版口吻 **`角色培养对话已升级为总部工坊内的原生内嵌会话（支持完整 Markdown、工具卡与斜杠命令）`**；
   - 同一套 `/req` `/prd` `/delivery` 检查在 `MotionCommandDock` 叫「交付前检查（需求/PRD/交付检查）」，在相邻右栏 `MotionDossierTab` 叫「规范检核（需求/产品/交付检核）」；
   - `command.scopeHint.tooltip`（`locales.ts:395,1006`）写「点『开始』发出第一条消息后」/「press Start」，但 DSH 输入框只有「发送 / Send」按钮，不存在「开始 / Start」按钮。
4. **死键与轻微无障碍缺口**：
   - 卸载 `HeroMotionOptions` 与 `sessionPulse.ready` 后遗留 14 个无消费 locale 键（`hero.quickLabel`、`hero.templatesButton`、`hero.template.*`、`toast.templateApplied`、`sessionPulse.ready`）与死 CSS `.wk-hero-options`；
   - `MotionCommandDock`（`ambient-chrome.tsx:204`）的装饰符号 `▾` 未包 `<span aria-hidden="true">`；HQ 待拍板与重点事项每行重复的「进入会话」按钮（`company-hq.tsx:844,896`）缺区分每行的 `aria-label`。

## 运行面

`client`（`packages/company-pack/src/client/locales.ts`、`ambient-chrome.tsx`、`company-hq.tsx`、`styles.ts`）。

## 复现

```sh
git grep -n "casual chats hidden\|调整该会话的协作偏好\|行使 veto\|已批准双签\|点「开始」\|发起动议" packages/company-pack/src/client/locales.ts
```

直接命中上述 6 处文案问题。

## 根因与证据

1. `packages/company-pack/src/client/locales.ts`（第 395/459/466/508/514/528-540/565-573/1006/1109 行）仅局部更新了 `679701f5` 主卡片文案，未同步收口同卡片状态回执、示范按钮、空态作用域、英文单复数与废弃键。
2. `packages/company-pack/src/client/ux/ambient-chrome.tsx:204` 与 `company-hq.tsx:844,896` 未沿用同包 `StrategyPanel.tsx:216` 与 `DeliverablesTab.tsx:333` 的无障碍写法。

## 失败类与同类排查

- 失败类：**局部文案改版导致的术语漂移、单复数疏漏与无障碍细项遗漏**。
- 同类排查：已通扫 `packages/company-pack/src/client/locales.ts` 全量 590 组中英键值。

## 修复方案与范围

- 补齐 `hq.sessionsHiddenCasualOne` 等单数键、修正 `hq.strategyEmpty` 作用域表述、清除中文里的 `veto`/「双签」/「动议」/「已升级」与不存在的「开始」按钮文案、统一检查术语并清理 14 个死键与死 CSS；
- 为 `MotionCommandDock` 装饰 `▾` 加 `aria-hidden="true"`，为 HQ 行「进入会话」按钮补带事项标题的 `aria-label`。
- 零改 `vendor/dsh/`。

## 已修判定

- `en` 下 `count=1` 渲染 `"1 casual chat hidden"`；`hq.strategyEmpty` 明确说明为项目/工作区级策略；
- `locales.ts` 零未译 `veto`、零「点『开始』」错指、零无消费死键；`MotionCommandDock` 与 HQ 列表按钮具备准确无障碍名。

## 修复证据

- 改动面：`packages/company-pack/src/client/locales.ts`
- 红：若保留 14 个废键、`veto` 混用、点「开始」误指或英文 `1 deliverables` / `1 casual chats` 错语法，运行 `npx vitest run tests/client/i18n/locales.spec.ts` 中 `BUG-447` 用例红
- 绿：补齐 `*One` 单数键、清除废键/旧黑话并补全按钮无障碍标签后，同一命令 `npx vitest run tests/client/i18n/locales.spec.ts` 全绿
- 提交：commit d7d225e7
