---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-994：g-a2-secret-scan 空 --tracked-list 配合 --tracked-only 真空 PASS

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（ddc9f80d）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent（独立盲审）— 拦截 g-b1 manifest.net 回退与 fix-evidence -c 误伤后修复复验通过
>
> **留痕**：commit ddc9f80d

## 症状
即使目标目录含明文 `OPENAI_API_KEY=sk-...`，传入 0 字节 `--tracked-list` 与 `--tracked-only` 后全部命中被降级为 `advisory`，门禁返回 `status: 0` (`PASS`)；另 `FIXTURE_SHAPE_RE` 匹配 `--target` 之上的祖先目录。

## 运行面
checks（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch3.ts
# 输出：G11 g-a2 empty tracked list: { status: 0, stdout: ['...hits_total=2 blocking=0 advisory=2...', 'GATE a2 verdict=PASS hits=0 ...'] }
```

## 根因与证据
空 `Set` 在 JS 中为 truthy，绕过了 `if (trackedOnly && !tracked)` 守卫；未校验 `tracked.size === 0`。

## 失败类与同类排查
门禁真空假绿（docs/testing.md §3.6 & RE-51 Ch.05）。

## 修复方案与范围
改为 `if (trackedOnly && (!tracked || tracked.size === 0))` 返回 `UNDECIDABLE`；`FIXTURE_SHAPE_RE` 只匹配相对 `--target` 路径。

## 已修判定
空 `--tracked-list` 返回 `UNDECIDABLE (3)`。

## 修复证据

- 改动面：`checks/lib/ci-security-gates/g-a2-secret-scan.ts`、`checks/lib/ci-security-gates/MANIFEST.json`
- 红：修复前 `pnpm exec tsx --test tests/checks/ci-security-gates-round2.test.ts` BUG-994 失败（空 tracked-list 真空 PASS）
- 绿：空 Set 判 UNDECIDABLE 且形态仅匹配相对路径后 `pnpm exec tsx --test tests/checks/ci-security-gates-round2.test.ts` 绿
- 提交：commit ddc9f80d
