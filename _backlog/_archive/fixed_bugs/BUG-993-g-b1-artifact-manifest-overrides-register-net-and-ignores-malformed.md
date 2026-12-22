---
status: 已修
severity: P0
opened: 2026-12-22
---

# BUG-993：g-b1-artifact 允许不可信 manifest.net 覆盖 register.jsonl 且忽略损坏行 PASS

> 严重级别：P0（阻断）｜发现：2026-12-22｜状态：已修（ddc9f80d）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent（独立盲审）— 拦截 g-b1 manifest.net 回退与 fix-evidence -c 误伤后修复复验通过
>
> **留痕**：commit ddc9f80d

## 症状
当 `register.jsonl` 明确批准 `"net": []` 时，不可信产物自己的 `manifest.json` 声明 `"net": ["evil.example"]` 即可绕过 `EGRESS-UNDECLARED`；且 `register.jsonl` 含 `{bad json` 损坏行仍 `verdict=PASS`（exit 0）。

## 运行面
checks（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch3.ts
# 输出：G3 g-b1 manifest override: { status: 0, stdout: [..., 'register_malformed=1', ..., 'GATE b1 verdict=PASS hits=0'] }
```

## 根因与证据
第 144 行将 `manifest?.net` 排在 `entry?.net` 前，造成信任反转；`registerMalformed` 只打 INFO 未判 `UNDECIDABLE`。

## 失败类与同类排查
信任边界反转 / fail-open 门禁（RE-51 Ch.05，P0）。

## 修复方案与范围
外连白名单仅认受信 `register.jsonl`（若两者皆有则取交集或以 register 为准）；`registerMalformed > 0` 须判 `UNDECIDABLE`。

## 已修判定
上述夹具返回 `VIOLATION` / `UNDECIDABLE`，不再 `PASS`。

## 修复证据

- 改动面：`checks/lib/ci-security-gates/g-b1-artifact.ts`、`checks/lib/ci-security-gates/MANIFEST.json`
- 红：修复前 `pnpm exec tsx --test tests/checks/ci-security-gates-round2.test.ts` BUG-993 失败（manifest.net 覆盖且损坏行 PASS）
- 绿：仅认 register.jsonl entry.net 且损坏行判 UNDECIDABLE 后 `pnpm exec tsx --test tests/checks/ci-security-gates-round2.test.ts` 绿
- 提交：commit ddc9f80d
