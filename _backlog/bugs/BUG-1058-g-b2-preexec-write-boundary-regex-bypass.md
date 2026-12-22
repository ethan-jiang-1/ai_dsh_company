---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1058：g-b2-preexec 写边界正则被单引号、tee -a、相对 ../、--eval= 与 --recursive 绕过

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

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
正则门禁绕过（RE-31 Ch.02 `ParseGap`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
改为基于 shell tokenizer 的重定向/参数解析，覆盖单双引号、选项跳过、相对路径解析以及长选项 `--eval`/`--recursive`/`--force`。

## 已修判定
上述 5 类越界/危险命令均被 `g-b2-preexec` 拒绝。
