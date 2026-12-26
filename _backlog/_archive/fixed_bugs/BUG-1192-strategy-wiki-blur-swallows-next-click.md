---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1192：改完 wiki 后立刻点另一个策略字段，第一次点击被 blur 自动保存的 disabled 吞掉

> 严重级别：P1（用户交互：每次改 wiki 再改下拉都要点两次，第一下无声丢失）｜发现：2026-12-27｜状态：已修（689ce295）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 689ce295）— PASS（首轮 3 blocker 修复后复验 BLOCKER=0；2 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-21
>
> **留痕**：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9

## 症状

HQ 底牌与规矩 → 项目策略 → 在「参考资料（wiki）」输入文字后，**立刻**点「做什么」（productType）select：第一次点击不打开菜单（select 在 blur 自动保存触发后被 disabled）；等 ~950ms 后第二次点击才打开。真实用户观感 = 第一次点击消失。

## 运行面

client UI：HQ → 底牌与规矩 → 项目策略（`StrategyPanel`）wiki Input 与同级 `select` 控件。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx tsx runtime/tmp/hunt-chrome-live-06b.ts
# 实跑：wiki before ""
# after click 50ms: select.disabled = true expanded = false menu = 0
# after 950ms: select.disabled = false
# second click: expanded = true menu = 1
# wiki after restore ""（脚本会点「自动」还原 startup.json）
```

## 根因与证据

- `packages/company-pack/src/client/startup/StrategyPanel.tsx:139-153`：wiki `onBlur` → `onWiki` → `commit`（自动保存）。
- `:294-298` 的 `commit` 同步 `setBusy(true)`；`:211`（select）与 `:137`（Input）等控件 `disabled={busy}`。
- 浏览器顺序：blur（mousedown 前）→ React re-render disable 目标 → mouseup/click 落在 disabled 上，被吞。
- BUG-419 曾用 `skipBlurRef` 修过「清空/恢复自动按钮」的同类竞态，但其它字段没有覆盖。

## 失败类与同类排查

失败类 9（client UI）。同类：任何「blur 自动保存 → 全表单 disabled」的输入；把 busy 只锁当前 action 或队列化点击。去重：BUG-419（reset/clear）、BUG-301/564（wiki draft）、BUG-1052；此为其他字段，不同。

## 最低层下沉

最低层 = 真浏览器（disabled 与点击时序依赖真实事件序列）；现有载体 `ui-scene --steps` 或探针。组件级可加 mock commit + pointer sequence 模拟（低置信）。

## 修复方案与范围

不要因 wiki autosave 把 sibling 控件 `disabled`（或按字段锁 / 延迟 lock 到 mouseup 之后）；或对这次 blur 的 commit 走队列不清空 click。补「改 wiki → 立刻点 productType → menu 打开」用例。

## 已修判定

同一真浏览器步骤：编辑 wiki 后第一次点 productType 即 `aria-expanded=true` / menu 出现；无需求等或第二次点。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`tests/client/startup/strategy-panel.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1192 的回归测试）运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1192|BUG-1211"` 实测 2 failed（BUG-1192：wiki blur 保存时同级 select disabled=true、第一次点击被吞）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1192|BUG-1211"` 实测 2 passed；同批 3 套 55 用例全绿，typecheck/lint 绿。
- 提交：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9
