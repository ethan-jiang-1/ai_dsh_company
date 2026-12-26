---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1211：StrategyPanel wiki 保存跨 A→B→A 后旧 promise 的 finally 把新保存的 busy 解掉（ABA）

> 严重级别：P1（并发写状态机：旧 save 的 finally 清掉新 save 的 busy/inFlight → 输入解锁，第三次保存可并发）｜发现：2026-12-27｜状态：已修（689ce295）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 689ce295）— PASS（首轮 3 blocker 修复后复验 BLOCKER=0；2 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 项目策略分支
>
> **留痕**：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9

## 症状

StrategyPanel wiki autosave：A session 的 save1 还 pending 时切到 B（cleanup 把 `inFlightRef=false`、`busy=false`），再切回 A，触发 save2；随后旧 save1 resolve，它的 finally 用 `activeSessionRef.current === targetSession` 判断——此时又是 A → 真 → 把**save2 的** busy 清掉，输入变 enabled，第三次 save 可并发。A→B→A 的 ABA 击穿 guard。

## 运行面

client UI：HQ → 底牌与规矩 → 项目策略 → wiki autosave（`StrategyPanel.tsx` 的 save / cleanup / finally）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-cultivation-vitest.config.ts runtime/tmp/hunt-cultivation-strategy-aba.spec.tsx --reporter=verbose
# after A save1 calls [ 'A:wiki:/newA1' ] wiki input disabled true
# after A->B->A: wiki disabled false input /oldA
# after A save2 calls [ 'A:wiki:/newA1', 'A:wiki:/newA2' ] wiki disabled true
# after old save resolves: wiki disabled false calls 2 pending 0
# AssertionError: expected false to be true
```

## 根因与证据

- `packages/company-pack/src/client/startup/StrategyPanel.tsx:280-292`：cleanup 对任何 scope 变化都重置共享 refs。
- `:294-320`：判定只用 session-id 相等（:315），没有 generation/epoch → ABA 得逞；:307-310 旧 save 还可能 abort 新的 reload controller。
- 对照现有 ABA 纪律：BUG-1070 / BUG-1105 用 epoch 的写法。

## 失败类与同类排查

失败类 9（client UI）/ 状态机 ABA。同类：所有用「当前 session id 相等」当 guard 的 async finally（StrategyPanel 全部 save 路径）。去重：BUG-1192 同文件（wiki blur 吞点击）不同症。

## 最低层下沉

最低层 = component harness（已有 hunt-cultivation-strategy-aba.spec.tsx）。载体 tests/client/startup/strategy-panel.spec.ts。

## 修复方案与范围

每次 save 捕获 generation/epoch（或 save-token），finally 只在 token 仍为当前时清 busy；cleanup 只清自己的 generation。补 A→B→A 用例。

## 已修判定

A→B→A + save2 pending 时旧 save1 resolve 不清 save2 的 busy（disabled 仍 true）；正常单次保存不受影响。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`tests/client/startup/strategy-panel.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1211 的回归测试）运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1192|BUG-1211"` 实测 2 failed（BUG-1211：A→B→A 后旧 save resolve 把新 save 的 busy 解掉）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/startup/strategy-panel.spec.ts -t "BUG-1192|BUG-1211"` 实测 2 passed；同批 3 套 55 用例全绿，typecheck/lint 绿。
- 提交：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9
