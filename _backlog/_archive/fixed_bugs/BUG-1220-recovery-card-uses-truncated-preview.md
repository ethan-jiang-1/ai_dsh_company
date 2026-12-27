---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1220：缺料恢复卡仍只读 240 行 finalPreview：BUG-1204 的 finalFull 没接到 pendingSources

> 严重级别：P1（同族漏接线：finalFull 第 240 行之后的 pending-sources 行读不到，恢复卡不出现）｜发现：2026-12-27｜状态：已修（b487f1fc）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 b487f1fc → 71b54bc9 复验）— PASS（BLOCKER=0；首轮 4 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit b487f1fcb0bea5e7fa9a035d5a2df32483003a3c

## 症状

BUG-1204 给卷宗加了 `finalFull`（从全文抽 citations），但「缺料恢复卡」的 `pendingSources` 仍只用 `data.finalPreview`（240 行窗口）。final 的第 300 行有 `ASSIGN｜T1｜cfo｜…｜status: pending-sources` 时，恢复卡不出现——用户看不到缺料待补。

## 运行面

client 卷宗：`company-resources.tsx` MotionDossierTab 的 pendingSources 抽取。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1220" --reporter=verbose
# 修复前（红）：pending-sources ASSIGN 只在 finalFull 第 300 行 → 恢复卡不出现；修复后（绿）：pendingSources 走 finalFull 后恢复卡出现。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`、`tests/client/ux/company-resources.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1220 的回归测试）运行 `npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1220"` 实测 1 failed | 22 skipped (23)（finalFull 第 300 行的 pending-sources 看不到恢复卡）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1220"` 实测 1 passed | 22 skipped (23)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit b487f1fcb0bea5e7fa9a035d5a2df32483003a3c
