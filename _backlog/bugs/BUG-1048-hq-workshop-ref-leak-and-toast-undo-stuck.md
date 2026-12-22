---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1048：HqCultivationWorkshop 泄漏 SessionReference；Toast 撤销吞拒绝并锁死 undoing

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
① `isKnownCultivationRef` 路径打开失败抛入 `run().catch` 未调 `releaseRef(reference)`；② `InlineCoachingOverlay` Toast 撤销缺 `.catch()`，失败无提示且 `undoing` 永久停 `true`。

## 运行面
client（HQ/叠加层）

## 复现
```sh
sed -n '622,656p;720,728p' packages/company-pack/src/client/ux/company-hq.tsx && sed -n '238,258p' packages/company-pack/src/client/ux/inline-coaching-overlay.tsx
```

## 根因与证据
`packages/company-pack/src/client/ux/company-hq.tsx`（L625-652,722-725） 与 `client/ux/inline-coaching-overlay.tsx:241-254`。

## 失败类与同类排查
资源泄漏 / 静默失败。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
补齐 `isKnownCultivationRef` 分支的 `releaseRef`；给撤销 Promise 加 `.catch()` 并复位 `undoing` 与弹失败 Toast。

## 已修判定
工坊打开失败引用计数归零；撤销 reject 后弹出失败 Toast。
