---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-995：fix-evidence 未拦截 node --eval="..." 与 ./ 未归一化路径

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（ddc9f80d）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent（独立盲审）— 拦截 g-b1 manifest.net 回退与 fix-evidence -c 误伤后修复复验通过
>
> **留痕**：commit ddc9f80d

## 症状
已修卡将红/绿命令都写成 `` `node --eval="process.exit(0)" tests/real.spec.ts` `` 时，`fix-evidence` 门禁直接返回 `OK`（放行）。另 `npx tsx -e`、`-c` 与 `./_backlog/...` 未做归一化校验。

## 运行面
checks（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch9.ts
# 输出：G4 fix-evidence node --eval bypass: [ 'OK' ]
```

## 根因与证据
`INLINE_EVAL_FLAG` 仅在 `pnpm exec` 分支检查，`node`/`tsx` 与 `npx` 分支漏检；`positionals()` 跳过 `--eval=...` 后放行了后面的真实文件名。

## 失败类与同类排查
门禁元漏洞 / 证据伪造绕过（RE-51 Ch.05）。

## 修复方案与范围
在全部可执行分支统一检查 `INLINE_EVAL_FLAG`（并补 `-c`）及路径 `posix.normalize` 校验。

## 已修判定
`` `node --eval="process.exit(0)" tests/real.spec.ts` `` 被 `fix-evidence` 明确打红。

## 修复证据

- 改动面：`checks/gates/fix-evidence.ts`
- 红：修复前 `pnpm exec tsx --test tests/checks/fix-evidence.test.ts` BUG-995 失败（node --eval 与未归一化路径绕过）
- 绿：按可执行名分域拦内联 eval 并归一化路径后 `pnpm exec tsx --test tests/checks/fix-evidence.test.ts` 绿
- 提交：commit ddc9f80d
