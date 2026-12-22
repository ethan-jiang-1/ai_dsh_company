---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1017：no-progress-gate 的 canonicalJson 遇 BigInt/循环抛错且碰撞 Date/Error/Map/Set/NaN

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c634a581）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 10a4f265 — 盲审建议并补充 throwing getter/Proxy 兜底
>
> **留痕**：commit c634a581
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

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
代数签名碰撞 / 异常崩溃（RE-31 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
为 `BigInt`、非有限浮点、内建对象（`Date`/`RegExp`/`Map`/`Set`/`Error`）加类型标签与值序列化，并用 `WeakSet` 防循环引用。

## 已修判定
不同 `Date`/`Error`/`NaN`/`Infinity` 生成不同签名，含 `BigInt`/循环输入不抛错。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/no-progress-gate.ts`
- 红：修复前 `pnpm exec vitest run tests/host/delegation/no-progress-gate.spec.ts` BUG-1017 碰撞 Date/Error/NaN 且 BigInt/循环抛错
- 绿：带类型标签与回溯 WeakSet 防循环及 getter 异常兜底后 `pnpm exec vitest run tests/host/delegation/no-progress-gate.spec.ts` 绿
- 提交：commit c634a581
