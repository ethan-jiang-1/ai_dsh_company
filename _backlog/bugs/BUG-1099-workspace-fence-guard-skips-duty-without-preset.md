---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1099：workspace-fence.ts evaluateFenceGuard 在缺失 preset 时跳过 duty-* 会话（与同文件异步分支不对称）

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`evaluateScheduleAsync`（`:315`）同时拦截非公司 preset 与 `isDutySessionId(rawSessionId)`；但同文件 `evaluateFenceGuard`（`:288`）只检查 `!isCompanyPreset(preset)`，当 `duty-*` 会话未挂公司 preset 时跳过全部文件/wiki/Playwright 围栏。

## 运行面
host（fs / workspace-fence）

## 复现
```sh
sed -n '282,292p;310,320p' packages/company-pack/src/host/fs/workspace-fence.ts
# 定位：:288 漏 && !isDutySessionId(rawSessionId)，对比 :315 已带
```

## 根因与证据
`packages/company-pack/src/host/fs/workspace-fence.ts`（行 284-289,315） 同文件守卫谓词不一致。

## 失败类与同类排查
守卫不对称 / 纵深防御缺口（RE-31 Ch.02 `ParseGap`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
抽统一共享谓词覆盖 `isCompanyPreset(preset) || isDutySessionId(rawSessionId)` 并供两处复用。

## 已修判定
`duty-*` 会话即便 `composedPresetOf` 为空仍受文件/wiki 围栏约束。
