---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-670：无现场打开一句话立规矩浮层时，点击「先记一笔，回头再定 / Note it for later」按钮可点却必报错 `正文不能为空`

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 46c53393 核验零 blocker
>
> **留痕**：commit 46c53393

## 症状

从 HQ「高管班子 → 立规矩」、「底牌与规矩 → 规矩库 → 立一条规矩」或移除现场卡片后打开「一句话立规矩」浮层（`InlineCoachingOverlay`），用户按界面提示填写必填的一句话期望行为，并保持「补充具体做法或案例背景（可选 / optional）」处于折叠未填状态。此时主/次按钮「立刻生效」和「先记一笔，回头再定 / Note it for later」均为**可点击状态**；点击「立刻生效」可成功，但点击「先记一笔，回头再定」**必失败并报错**：
- 中文：`正文不能为空：写清做法与证据，或写清这次工作/带一段背景。`
- 英文：`The body cannot be empty: write the method and evidence, or the work/background.`

## 运行面

client（`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx` 与 `packages/company-pack/src/client/contract/cultivation-actions.ts`）。

## 复现

在隔离 `company` profile 启动真 Chromium 观察窗（可执行复现：`pnpm test tests/client/ux/inline-coaching-overlay.spec.ts` 与 `source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout`），打开 `梦之队总部 / Dream Team HQ` → `高管班子 / Executive Bench` → 点击任意角色卡的 `立规矩 / Set rule`（`[data-hq-enact-role="cmo"]`）→ 输入期望行为 `HQ rule deferred without body` → 不展开「（可选）」区域，直接点击 `[data-coaching-defer]`。

实测输出（`en` 与 `zh` 隔离 Chromium 同现）：

```text
[en] T1H HQ no-scene defer: deferDisabled=false modalOpen=1 err="The body cannot be empty: write the method and evidence, or the work/background."
[zh] T1H HQ no-scene defer: deferDisabled=false modalOpen=1 err="正文不能为空：写清做法与证据，或写清这次工作/带一段背景。"
```

## 根因与证据

1. **按钮可点条件与提交校验契约分裂**：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx:261` 对 `[data-coaching-defer]` 的禁用判断为 `disabled={submitting || expectation.trim() === ''}`，与 `submit` 按钮（line 290）完全一致；且细节输入框 `detail` 折叠在 `<details>` 中明确标注为「可选 / optional」（`locales.ts:562,1380`）。
2. **`handleDefer` 未回落正文而直调强校验的 `suggestLine` / `correctLine`**：`inline-coaching-overlay.tsx:211-214` 在无 `scene`、`work`、`contextToken` 时拼出 `body = ''`，随后调用 `suggestLine(role, expectation, '', ...)` → `correctLine(expectation, '', ...)`（`packages/company-pack/src/client/contract/cultivation-actions.ts:249`），而 `correctLine` 在 `body.trim() === '' && contextToken === undefined && workText === ''` 时直接返回 `problemBodyEmpty` 拒绝发送；相比之下，`handleSubmit` 走的 `/cultivation enact` 在宿主侧 `packages/company-pack/src/host/cultivation/cultivation.ts:751` 允许省略正文并自动回落为 `expectation`。
3. **测试盲区**：`tests/client/ux/inline-coaching-overlay.spec.ts` 仅在带 `sceneText`（使得 `body` 含 `现场：...` 与 `work` 非空）的场景测试了 `[data-coaching-defer]`，未覆盖从 HQ 打开（无 `sceneText`/`work`/`contextToken`）且未展开「可选」细节框时点击「先记一笔」的路径。

## 失败类与同类排查

- **失败类**：#9 client UI（表单可点状态与底层命令校验不自洽）。
- **同类排查**：核对 `InlineCoachingOverlay` 的两个提交入口：`handleSubmit`（`enact`）在缺省 `detail` 与 `scene` 时正常回落，`handleDefer`（`suggest`/`correct`）缺省回落；核对培养专页创作面板 `CultivationCompose.tsx`：该面板明确要求正文或背景必填并给出独立表单提示，无此折叠「可选」错配。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`（及对应 `tests/client/ux/inline-coaching-overlay.spec.ts`）。在 `handleDefer` 中，当 `body` 为空且既无 `contextToken` 也无 `work` 时，与 `enact` 一致以 `expectation.trim()` 作为待批建议的回落正文（或在无任何依据时明确策略并保持按钮可用性与报错信息一致）；不放松 host `correct`/`suggest` 命令行直敲的必填校验。
- **不改面**：`vendor/dsh/` 零字节；不削弱 CLI `/cultivation correct|suggest` 校验。
- **材料性判断**：修复 `company-pack` 客户端公开交互流程的错误报错，建议按 P1 评估是否需留痕（仅加行为回归 spec 可不建 Note，或随同批培养浮层收口处理）。

## 已修判定

- 从 HQ「高管班子 → 立规矩」或「底牌与规矩 → 立一条规矩」（无 `sceneText`/`work`/`contextToken`）打开浮层，仅输入期望行为、不展开「可选」详细输入框，在 `zh` 与 `en` 界面点击「先记一笔，回头再定 / Note it for later」均成功提交待批记录并关闭浮层弹出 Toast（不再报错 `正文不能为空` / `The body cannot be empty`）。
- 对应 keyless 回归用例在 `tests/client/ux/inline-coaching-overlay.spec.ts` 中覆盖「无现场、无可选正文点击 defer」，修复前红、修复后绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`
- 红：`pnpm test tests/client/ux/inline-coaching-overlay.spec.ts`（无现场、未展开「可选」时 `handleDefer` 只拼 `detail + 现场` 得到空正文，浮层报「正文不能为空」且一条命令都没发出，用例报 `expected <p …(3)></p> to be null`）
- 绿：`pnpm test tests/client/ux/inline-coaching-overlay.spec.ts`（同一命令；`composed === ''` 时正文回落 `expectation.trim()`，恰好发出 1 条 `/cultivation suggest cmo 再记一笔 :: 再记一笔`，浮层关闭并给 Toast）
- 提交：commit 46c53393
