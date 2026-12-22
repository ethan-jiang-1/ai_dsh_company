---
status: 已修
severity: P0
opened: 2026-12-22
---

# BUG-992：ci-security-gates/run-gates.ts 在子门禁异常退出（如 exit 1）时静默 exit 0 PASS

> 严重级别：P0（阻断）｜发现：2026-12-22｜状态：已修（ddc9f80d）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent（独立盲审）— 拦截 g-b1 manifest.net 回退与 fix-evidence -c 误伤后修复复验通过
>
> **留痕**：commit ddc9f80d

## 症状
任一安全子门禁因未捕获异常/语法错/缺命令以 `1`、`127`、`137` 退出时，`vioN === 0 && undN === 0`，聚合器打印 `pass=0 violation=0 undecidable=0` 并以 `exit 0` (`PASS`) 收口。

## 运行面
checks（``（L））

## 复现
```sh
node -e "const s=require('fs').readFileSync('checks/lib/ci-security-gates/run-gates.ts','utf8'); console.log(s.split('\n').slice(100,115).join('\n'))"
# undN 仅统计 EXIT.UNDECIDABLE(3) 与 EXIT.USAGE(4)，其余非 0 退出码全落入 process.exit(EXIT.PASS)
```

## 根因与证据
退出码归类使用白名单而非 fail-closed：未把 `code !== EXIT.PASS && code !== EXIT.VIOLATION` 全部计入 `undN`。

## 失败类与同类排查
门禁元漏洞 / fail-open 假绿（RE-51 Ch.05，P0）。

## 修复方案与范围
将 `undN` 改为 `results.filter(r => r.code !== EXIT.PASS && r.code !== EXIT.VIOLATION).length`。

## 已修判定
子门禁返回 `1`/`127`/`137` 时聚合器必须以 `EXIT.UNDECIDABLE (3)` 退出。

## 修复证据

- 改动面：`checks/lib/ci-security-gates/run-gates.ts`、`checks/lib/ci-security-gates/MANIFEST.json`
- 红：修复前 `pnpm exec tsx --test tests/checks/ci-security-gates-round2.test.ts` BUG-992 失败（exit 1 → 0 PASS）
- 绿：undN 改为 fail-closed 后 `pnpm exec tsx --test tests/checks/ci-security-gates-round2.test.ts` 绿（exit 3）
- 提交：commit ddc9f80d
