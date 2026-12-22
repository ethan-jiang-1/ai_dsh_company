---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1017：no-progress-gate 的 canonicalJson 遇 BigInt/循环抛错且碰撞 Date/Error/Map/Set/NaN

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
非豁免工具参数或返回含 `BigInt`/循环引用时在 `tools` `post-execute` 钩子抛 `TypeError`；不同 `Date`/`RegExp`/`Map`/`Set`/`Error` 全折成 `{}`，不同 `NaN`/`Infinity`/`undefined` 全折成 `null`，连调 5 次触发 `hardStopPending` 误杀健康进展会话。

## 运行面
host（委派守卫）

## 复现
```sh
sed -n '66,80p;220,230p' packages/company-pack/src/host/delegation/no-progress-gate.ts
# Object.entries(date/map/set/error) 全返回 [] -> "{}"，JSON.stringify 遇 BigInt/循环抛错
```

## 根因与证据
`packages/company-pack/src/host/delegation/no-progress-gate.ts`（L68-78,223-226） 手写极简序列化未处理循环引用、`BigInt` 与内建对象标签。

## 失败类与同类排查
代数签名碰撞 / 异常崩溃（RE-31 Ch.03）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
为 `BigInt`、非有限浮点、内建对象（`Date`/`RegExp`/`Map`/`Set`/`Error`）加类型标签与值序列化，并用 `WeakSet` 防循环引用。

## 已修判定
不同 `Date`/`Error`/`NaN`/`Infinity` 生成不同签名，含 `BigInt`/循环输入不抛错。
