---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1084：hub-pulse-sync.ts 未校验 JSON 信封对象与 ok === true，null 崩溃且 { ok: false } 清零脉冲

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（5f20993d）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 30f51018）— 修复全部 2 处 blocker（consult-http 读体前同步挂断连监听消除竞态、duty-shell/duty-agent 补超时中止与 watchOwnerAnswer TTL/上限淘汰及 toolNames 回收/上限断言）及高价值 NIT 后复验通过
>
> **留痕**：commit 5f20993d
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`GET /pulse` 返回 HTTP 200 `null` 时抛 `TypeError`；返回 HTTP 200 `{ "ok": false, "error": "resetting" }` 时静默把 `collaboration-pulse.json` 覆写为 `finalDocs: 0, seats: []`。

## 运行面
host（company-node）

## 复现
```sh
sed -n '180,196p' packages/company-pack/src/host/company-node/hub-pulse-sync.ts
# 定位：:184-191 无 isRecord(body) 与 body.ok === true 检查即写 finalDocs ?? 0 / seats ?? []
```

## 根因与证据
`packages/company-pack/src/host/company-node/hub-pulse-sync.ts:184-191` 直接强转响应 JSON 而不校验 `{ ok: true, pulse }`。

## 失败类与同类排查
缺信封校验 / 静默覆写（RE-31 Ch.07 `ToFu`）。同类对比：`hub-docs.ts` / `hub-duty.ts` 已校验 `ok === true`。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
严格校验 `body` 为普通对象且 `body.ok === true` 与 `pulse` 结构合法后才落盘。

## 已修判定
`null` / `[]` / `{ ok: false }` 均返回失败且不覆写现有 `collaboration-pulse.json`。

## 修复证据

- 改动面：`packages/company-pack/src/host/company-node/hub-pulse-sync.ts`
- 红：修复前 `pnpm exec vitest run tests/host/company-node/hub-pulse-sync.spec.ts` BUG-1084 GET /pulse 返回 null/[]/{ok:false} 崩溃或清零脉冲
- 绿：修复后 `pnpm exec vitest run tests/host/company-node/hub-pulse-sync.spec.ts` 严格校验普通对象、ok === true 与 pulse 非空对象
- 提交：commit 5f20993d
