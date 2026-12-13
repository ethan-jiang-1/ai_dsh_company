---
status: 修复就绪
severity: P1
opened: 2026-12-14
---

# BUG-705：`quality_loop_verdict_hash` 头行有两个 `body-sha256=` 时 fix/check 报 ok，审计仍判 `body-modified`（工具与审计消费不同 token）

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：修复就绪｜授权：用户 2026-12-14（全批）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

判决头含两个 `body-sha256=`（例如 `body-sha256=deadbeef body-sha256=deadbeef -->`）：

- `action:"fix"` 返回 `ok:true`，只替换第一个 token；`action:"check"` 读第一个 token 返回 ok；
- `auditQualityLoop` 读**最后一个** token，判 `body-modified`，审计永久红；
- 模型按工具回执认为已修，只能手改头行（绕过唯一权威工具）。

## 运行面

host/commands + lib/docs（`verdict-hash.ts` 与 `tools/lib/company/quality-loop.ts` 审计侧）。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/deliverables-hunt/v1-hash-and-ledger.ts
```

关键输出（V1）：

```text
fix 回执: {"ok":true,...}
fix 后头行 token: body-sha256=<新哈希> | body-sha256=deadbeef
check 回执: {"ok":true,...}
审计 problems: no-brief,body-modified ← 工具 ok、审计红
```

## 根因与证据

1. `verdict-hash.ts:8,52` 的 `HASH_TOKEN_RE = /body-sha256=\S+/` 只替换第一个；`:67` check 取第一个。
2. `quality-loop.ts:51,60` 的审计 fields 是**覆盖式**取值，最终拿到最后一个。
3. 两侧对“头行字段唯一性”没有共识：工具不拒绝重复 token，审计不报重复。

## 失败类与同类排查

- **失败类**：#1 工具契约自相矛盾；#13 质量环审计。
- **同类排查**：BUG-682（`-->` 被吞）、BUG-705 的重复 token、`verdict-r01` 命名（P2）、围栏内示例头（P2）。

## 修复方案与范围

- **改动面**：`verdict-hash.ts`：拒绝重复 `body-sha256`（fix/check 都报错）或一次替换全部并保证唯一；审计侧复用同一解析函数，禁止第二份 regex。
- **不改面**：正常单 token 头；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 质量环工具无法闭环。

## 已修判定

- 含重复 token 的头行 fix 拒绝或规范化为唯一；fix 后 check 与 audit 同判 ok；不再出现工具 ok/审计红的组合。
