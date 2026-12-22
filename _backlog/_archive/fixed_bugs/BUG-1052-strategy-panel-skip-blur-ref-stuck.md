---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1052：StrategyPanel skipBlurRef 在点击取消后永久停 true 丢弃下次 wiki 保存

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（0d7c53d8）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：盲审（1d5bab12，PASS）
>
> **留痕**：commit 0d7c53d8
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
在清除或重置按钮 `onMouseDown` 后拖离释放（`onClick` 不触发），`skipBlurRef.current` 保持 `true`，之后用户编辑 wiki 并失焦时被静默丢弃。

## 运行面
client（启动策略）

## 复现
```sh
sed -n '135,142p;170,180p;352,360p' packages/company-pack/src/client/startup/StrategyPanel.tsx
```

## 根因与证据
`packages/company-pack/src/client/startup/StrategyPanel.tsx`（L172-177,354-358） 仅在 `onClick` 与下一次 `onBlur` 复位 ref。

## 失败类与同类排查
UI 状态机泄漏 / 静默丢写。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在按钮 `onPointerUp`/`onPointerCancel`/`onMouseLeave` 或用 `event.relatedTarget` 替代 `skipBlurRef`。

## 已修判定
按下并拖出取消点击后，再次修改 wiki 失焦正常触发保存。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`tests/client/startup/strategy-panel.spec.ts`
- 红：`pnpm exec vitest run tests/client/startup/strategy-panel.spec.ts`（修前按下清除/重置按钮后拖离取消使 skipBlurRef 卡死丢弃下次 wiki 保存）
- 绿：`pnpm exec vitest run tests/client/startup/strategy-panel.spec.ts`（29/29 全绿）
- 提交：commit 0d7c53d8
