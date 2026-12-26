---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1223：readFinalFull 显式忽略 eof：final 超过 2000 行时引用/待补仍静默截断

> 严重级别：P1（静默截断：2000 行上限后无任何告警；同一表达式两分支都 return text）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`makeMotionResourceReaders.readFinalFull` 用 `MOTION_FINAL_CITATIONS_READ_LIMIT`（2000）读 final，但两个 eof 分支都 `return text`（注释还写「显式消费 eof」）。final 超过 2000 行时：引用/待补照旧只从截断前缀抽，`loadMotionFrame` 无 warning token、无边界提示——又回到 BUG-1204 类静默丢引用。

## 运行面

client 卷宗 reader（readFinalFull）→ citations / pendingSources。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)"
nl -ba packages/company-pack/src/client/ux/company-resources.tsx | sed -n '1185,1196p'
# 1193 if (res.value.eof === false) return text
# 1194 return text      ← 两支都 return text，eof 被丢；warningTokens 无 finalFull 项
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:1187-1194`（readFinalFull）。
- `client/contract/read-limits.ts` 的合同：超过上限 vendor 给 eof=false，面板必须说「只读了前 N 行」。`loadMotionFrame` 无这一 warning token。

## 失败类与同类排查

失败类 9（截断边界静默）；同族 BUG-1190 / BUG-1204。去重：1204 修了 240 行的 citations 取数；本卡是 2000 行的 eof 边界。

## 最低层下沉

client reader 纯逻辑 + 组件边界。载体：`tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

eof=false 时照实标「final 只读了前 N 行」告警（或分页读全）；去掉 no-op 分支；fallback preview 时也标明。

## 已修判定

2000+ 行 final：citations 部分可见 + 截断告警出现；完整文件无告警。
