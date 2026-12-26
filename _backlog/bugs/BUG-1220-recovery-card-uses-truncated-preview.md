---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1220：缺料恢复卡仍只读 240 行 finalPreview：BUG-1204 的 finalFull 没接到 pendingSources

> 严重级别：P1（同族漏接线：finalFull 第 240 行之后的 pending-sources 行读不到，恢复卡不出现）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

BUG-1204 给卷宗加了 `finalFull`（从全文抽 citations），但「缺料恢复卡」的 `pendingSources` 仍只用 `data.finalPreview`（240 行窗口）。final 的第 300 行有 `ASSIGN｜T1｜cfo｜…｜status: pending-sources` 时，恢复卡不出现——用户看不到缺料待补。

## 运行面

client 卷宗：`company-resources.tsx` MotionDossierTab 的 pendingSources 抽取。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-resources/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-resources/pending-sources-truncation.spec.tsx --reporter=verbose
# has recovery card: false（finalFull 第 300 行有 pending-sources）
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:441-447`：`useMemo(... extractPendingSources(data.finalPreview, ...))` —— 仍传 preview；`data.finalFull` 已在同对象里。
- 对照 BUG-1204 的 citations 已改为 `data.finalFull ?? data.finalPreview`。

## 失败类与同类排查

失败类 9；同族 BUG-1204（已修，只修了 citations 一路）。去重：不同消费方（pendingSources），不是 1204。

## 最低层下沉

client 组件 / 纯函数（extractPendingSources + reader 接线）。载体：`tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

`pendingSources` 也走 `data.finalFull ?? data.finalPreview`，并（同 1204）给 eof 边界。

## 已修判定

final 300 行 + 第 300 行 pending-sources：恢复卡出现；只给 preview 时仍 fallback 不回归。
