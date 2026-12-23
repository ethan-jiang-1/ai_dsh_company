---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1102：cultivation-actions.ts validateContextToken 未禁 :: 且 verify/revoke/dutyCorrect 漏校参数

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`correctLine` 直接拼接未编码 `--context=${contextToken}`，宿主 `splitBody()` 按首个 `::` 切分导致命令走私；且 `verifyLine`/`revokeLine`/`dutyCorrectLine`/`rejectLine` 未拒空白/换行/`--extra` 等分隔符。

## 运行面
client（contract / cultivation）

## 复现
```sh
node --import tsx/esm -e "
import { correctLine, verifyLine } from './packages/company-pack/src/client/contract/cultivation-actions.ts';
console.log(correctLine('expected rule', 'real body', 'tok::smuggled'));
console.log(verifyLine('r1', 'pass', 'ok', 'ceo --extra'));"
# 实测输出：--context=tok::smuggled 与 --role=ceo --extra 原样拼入命令
```

## 根因与证据
`packages/company-pack/src/client/contract/cultivation-actions.ts`（行 154-162,178,190-210,267,304） 对比宿主 `cultivation.ts`（行 324-328,778-780）。

## 失败类与同类排查
命令拼接走私 / 往返不对称（`BUG-961`/`BUG-1051` 同族）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
对 `contextToken` 禁 `::` 或统一 `encodeURIComponent`（与宿主解析对齐）；复用安全标识符校验原语拦截空白/控制字符/`::`。

## 已修判定
含 `::` 或 `--extra`/换行 的参数在客户端构建器被明确拒绝。
