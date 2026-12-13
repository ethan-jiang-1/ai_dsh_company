---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-692：在长回复中划选超过 2000 字符触发「培养 `<角色>`」时浮层必定无法提交，且引文区为只读无法裁剪或编辑

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：commit 6ed9fa81

## 症状

用户在长份高管回复或方案全文中划选超过 2000 字符的段落并点击 `培养 <角色>` / `Cultivate <role>` 后：

1. `InlineCoachingOverlay` 原样打开，在「引用现场（Scene excerpt）」区展示整段选区，但**仅渲染只读 `<blockquote>` 与「移除」按钮，没有编辑框也没有自动截断/摘要机制**；
2. 用户输入正常一句话规矩后，无论是点「立即立规矩（Enact）」还是点「记入收件箱（Defer）」（`BUG-670` 已保证它应当可提交），都立即在本地被硬拒绝：`工作事实最多 2000 个字符`（`workTooLong`）；
3. 用户唯一能让弹窗提交的方式是点「移除」，从而彻底丢弃这次划选所附带的全部事故现场依据。

## 运行面

client（`packages/company-pack/src/client/ux/cultivation-selection-action.tsx`、`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx` 与 `packages/company-pack/src/client/contract/cultivation-actions.ts`）。

## 复现

红循环（`SlotTestRuntime` 挂 `InlineCoachingOverlay`）：

```sh
pnpm test tests/client/ux/inline-coaching-overlay.spec.ts tests/client/ux/cultivation-selection-action.spec.ts
```

在 `SlotTestRuntime` 下向 `coachingStore.open` 传入 `sceneText: 'A'.repeat(2100)`（模拟 `activateCultivation` 原样传入超过 2000 字划选）并挂起 `InlineCoachingOverlay`：

1. 填写合规期望句 `Keep executive summary concise`；
2. 分别点击 `[data-coaching-submit]`（立即立规矩）与 `[data-coaching-defer]`（记入收件箱）；
3. 两个动作均未发出任何命令，`[data-coaching-error]` 两次均报 `工作事实最多 2000 个字符`（包含 `'2000'`），且界面只提供只读 `<blockquote>`（长度 2100）与唯一「移除」按钮。

## 根因与证据

1. `packages/company-pack/src/client/ux/cultivation-selection-action.tsx:82-85` 的 `activateCultivation` 直接传入未限制长度的 `sceneText: text.trim()`；
2. `packages/company-pack/src/client/ux/inline-coaching-overlay.tsx:146-147` 的 `derivedWork()` 直接把 `scene.trim()` 整段作为 `--work=` 依据送入 `enactLine`（`:159`）及 `correctLine` / `suggestLine`（`:224, 232-233`）；
3. `packages/company-pack/src/client/contract/cultivation-actions.ts:198-200` 与共享库 `WORK_TEXT_LIMIT = 2000` 对 `--work=` 实施 2000 字符硬拒绝；而 `inline-coaching-overlay.tsx:320-330` 的 `scene` UI 只读展示且仅允许整块清除。

## 失败类与同类排查

- **失败类**：#9 前端输入入口未与提交校验上限对齐（`BUG-669` + `BUG-670` 交叉边界）。
- **同类排查**：对比工坊大表单 `CultivationCompose`：其「依据」为可编辑输入且选会话上下文由 `clipExcerpt(text, 1_200)` 截断后入库；消息下直达按钮 `openCoaching` 传 `messageId`；唯独划选入口 `activateCultivation` / `InlineCoachingOverlay` 把无上限的 `sceneText` 原样喂给只能装 2000 字符的 `--work=`，又没做可编辑输入框。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx` 与/或 `packages/company-pack/src/client/ux/cultivation-selection-action.tsx` 及 `tests/client/ux/` 对应单测。
  - 方案可二选一或结合：进入浮层或生成 `--work=` 时对超长 `scene` 做可读摘录截断（并把完整/余文保留在 `body` 或明确提示已截断保留开头 N 字），或将「引用现场」改为可编辑文本框并给出 2000 字上限引导，保证两条提交按钮均不因划选太长而卡死。
- **不改面**：`vendor/dsh/` 零字节不碰；宿主 `WORK_TEXT_LIMIT = 2000` 存储上限不放松。
- **材料性判断**：影响任意长回复划选培养主干流程，待分诊置入 `修复就绪`。

## 已修判定

- 划选超过 2000 字符的助手回复并点击「培养 `<角色>`」，输入期望句后点击「立即立规矩」或「记入收件箱」均可正常提交成功（或允许直接在浮层中裁短后成功提交），不会陷入既无法编辑又双双被 2000 字拒收的死胡同。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`
- 红：去掉 clipCoachingScene 截断 → 长选区 --work= 超 2000 的提交断言红 → `pnpm test tests/client/ux/inline-coaching-overlay.spec.ts`
- 绿：接回修复 → `pnpm test tests/client/ux/inline-coaching-overlay.spec.ts` 全绿
- 提交：commit 6ed9fa81
