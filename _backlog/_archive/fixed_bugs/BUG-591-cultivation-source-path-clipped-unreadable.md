---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-591：培养收件箱（`CultivationInbox`）出处路径在 390px 与 1440px 下均被向左截断成不可读残片（`nd`）

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（培养收件箱出处拆分路径与尾注并允许 `.wk-cultivation-source` 换行）

## 症状

在真浏览器打开「梦之队总部 → 高管班子 → 需要我处理」：
- 在 `390×844` 移动视口下，记录元数据行渲染为 `提出时间：10-28 15:24 · 出处：   nd（本场过程与用户纠正）`，整个路径 `deliverables/2026-10-28-dc-ops-agent-speedup-2026/final.md` 几乎被完全裁掉只剩 2 个字母 `nd`；
- 即使在 `1440×900` 桌面双栏视口（中英文均复现）下，路径前段也被向左裁掉，仅露出 `ps-agent-speedup-2026/final.md`。

## 运行面

`packages/company-pack/src/client/ui/styles.ts`（第 1487-1497 行 `.wk-cultivation-source`）、`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`（第 134-144 行）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ui/client-css.spec.ts tests/client/cultivation/cultivation-inbox.spec.ts
```

并在真浏览器打开 HQ「高管班子」查看带文件路径出处的待审培养记录（`12-hq-390.png`、`10-hq-embedded-workshop.png`、`13-en-hq.png`）。

## 根因与证据

`packages/company-pack/src/client/ui/styles.ts:1487-1497`：
```css
.wk-cultivation-source {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
}
.wk-cultivation-source > span:first-child {
  flex: none;
  white-space: nowrap;
}
```
`.wk-cultivation-source` 未启用 `flex-wrap: wrap`，前缀 `提出时间：10-28 15:24 · 出处：` 以 `flex: none; white-space: nowrap` 占去绝大部分行宽，把同行的 DSH `<PathLabel>`（带左侧渐隐截断）挤压到极窄宽度；且 `record.source` 若带有括号中文尾注（如 `final.md（本场过程与用户纠正）`），被整体塞进 `<PathLabel>` 当文件名截断。

## 失败类与同类排查

- 失败类：#9 client UI / 窄屏与双栏路径可读性（`tests/failure-classes.md`）。
- 同类排查：扫描全仓 `<PathLabel` 使用点，确认仅 `CultivationInbox.tsx:141` 存在单行无换行 `inline-flex` 挤压问题。

## 修复方案与范围

- `.wk-cultivation-source` 改为 `display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 4px; row-gap: 2px; min-width: 0; max-width: 100%;`；
- 路径节点（`.wk-cultivation-source-path`）设置 `flex: 1 1 200px; min-width: 0; max-width: 100%; overflow-wrap: anywhere;`（在 390px 下自动独占完整一行展示，在 1440px 下拥有充足宽度）；
- 在 `CultivationInbox.tsx` 中若 `record.source` 为「路径 + 括号说明」（如 `path/final.md（说明）` 或 `path/final.md (note)`），将纯路径传给 `<PathLabel>` 并将括号说明作为独立文本紧随展示，避免长说明把真正的文件名挤掉。
- 补充 `BUG-591` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-591` 回归用例验证 `.wk-cultivation-source` 具备 `flex-wrap: wrap` 且 `CultivationInbox` 正确拆分路径与尾注并完整渲染；先红后绿；
- `pnpm exec vitest run tests/client/ui/client-css.spec.ts tests/client/cultivation/cultivation-inbox.spec.ts` 全绿；真浏览器 `390×844` 与 `1440×900` HQ「高管班子」路径清晰可读。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationInbox.tsx`、`packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx`、`packages/company-pack/src/client/ui/styles.ts`、`tests/client/cultivation/cultivation-board.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 5 failed（`BUG-591`：出处路径与中文尾注整串塞进单行 `PathLabel`，被左截断成不可读残片）
- 绿：通过 `splitSourcePathAndNote` 拆分路径与尾注并给 `.wk-cultivation-source` 补 `flex-wrap: wrap` 后复跑 `npx vitest run tests/client/ui/settings-narrow-layout.spec.ts tests/client/ui/client-css.spec.ts tests/client/wiring/dock-tab-strip-in-view.spec.ts tests/client/cultivation/cultivation-board.spec.ts` → 84/84 PASS
- 提交：commit b0114c90
