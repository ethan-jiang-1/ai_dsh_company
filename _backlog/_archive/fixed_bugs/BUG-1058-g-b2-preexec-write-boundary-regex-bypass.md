---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1058：g-b2-preexec 写边界正则被单引号、tee -a、相对 ../、--eval= 与 --recursive 绕过

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c7e7a895）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 3c7212ce — 盲审拦截 `tee` 误报与 `--append`/多参数/路径绕过后改 tokenizer 复验
>
> **留痕**：commit c7e7a895
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
执行命令含单引号绝对路径、`tee -a /etc/passwd`、相对越界重定向 `../../../etc/...`、`node --eval=...` 或 `rm --recursive --force /` 时，预执行门禁全部放行。

## 运行面
checks（安全门禁）

## 复现
```sh
sed -n '42,88p' checks/lib/ci-security-gates/g-b2-preexec.ts
# :78 仅认可选双引号与绝对路径，且 tee 后不跳选项
```

## 根因与证据
`checks/lib/ci-security-gates/g-b2-preexec.ts`（L44,61,77-85）。

## 失败类与同类排查
正则门禁绕过（RE-31 Ch.02 `ParseGap`）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
改为基于 shell tokenizer 的重定向/参数解析，覆盖单双引号、选项跳过、相对路径解析以及长选项 `--eval`/`--recursive`/`--force`。

## 已修判定
上述 5 类越界/危险命令均被 `g-b2-preexec` 拒绝。

## 修复证据

- 改动面：`checks/lib/ci-security-gates/g-b2-preexec.ts`、`checks/lib/ci-security-gates/MANIFEST.json`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/ci-security-gates-round2.test.ts` BUG-1058 放行引号重定向、tee -a、../、node --eval=
- 绿：改用 `extractWriteTargets()` tokenizer 并刷新指纹后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/ci-security-gates-round2.test.ts` 绿
- 提交：commit c7e7a895
