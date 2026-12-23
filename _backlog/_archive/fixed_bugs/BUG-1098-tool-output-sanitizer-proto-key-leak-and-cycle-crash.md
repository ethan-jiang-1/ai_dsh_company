---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1098：tool-output-sanitizer.ts sanitizeJsonValue 丢失 __proto__、漏脱敏对象键路径且遇环崩溃

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（58063273）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 286fdc72）— 修复全部 3 处 blocker（tool-output-sanitizer 改用真实 tools/post-execute value 回归用例、环回边返回 [circular] 与超深返回 [truncated]、presented-domain 拆分兼容旧文件的 ledgerReadSchema）及高价值 NIT 后复验通过并完成真浏览器 client-load 验收
>
> **留痕**：commit 58063273
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`sanitizeJsonValue` 使用普通 `{}` 并执行 `out[key] = res.value`（丢弃/污染 `'__proto__'`），从未对对象 `key` 调 `sanitizeHostPath(key)` 导致宿主机路径在键名原样泄漏，且无深度/循环引用保护遇环抛 `RangeError`。

## 运行面
host（fs）

## 复现
```sh
sed -n '112,128p' packages/company-pack/src/host/fs/tool-output-sanitizer.ts
# 定位：:117 const out = {}；:121 out[key] = res.value（key 未脱敏、无环检测、无 defineProperty）
```

## 根因与证据
`packages/company-pack/src/host/fs/tool-output-sanitizer.ts:116-123`。

## 失败类与同类排查
原型键污染 / 漏脱敏 / 未有界递归（RE-31 Ch.03/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
使用 `Object.defineProperty`（或 `Object.create(null)`）、对 `key` 同样执行路径脱敏、增加最大深度与 `WeakSet` 环检测。

## 已修判定
含宿主机路径键名被脱敏、`__proto__` 键不丢失/不改原型、循环对象不抛栈溢出。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/tool-output-sanitizer.ts`
- 红：修复前 `pnpm exec vitest run tests/host/contract/tool-output-sanitizer.spec.ts` BUG-1098 sanitizeJsonValue 漏脱敏键名、丢失 __proto__ 且遇环崩溃
- 绿：修复后 `pnpm exec vitest run tests/host/contract/tool-output-sanitizer.spec.ts` 键名脱敏、Object.defineProperty 保留 __proto__、WeakSet 环回边返 [circular]、深度封顶返 [truncated]
- 提交：commit 58063273
