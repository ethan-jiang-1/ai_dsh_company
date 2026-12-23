---
status: 调查中
severity: P0
opened: 2026-12-23
---

# BUG-1124：sessionStoreKey() 与 vendor/dsh projectKey() 严重漂移，导致 6 处评测/审计静默丢失会话

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
`sessionStoreKey` 仅做 `` `-${cwd.replaceAll('/','-')}--` ``，而 `vendor/dsh` `projectKey` 会折叠连续分隔符、转义非 ASCII/空格/`~` 为 `~XXXX`、去掉前导 `-` 后补 `--` 并截断至 251 字符。实测 5 例中 4 例不一致，导致 `sdk-eval-driver` 与 `authorship-audit` 等 6 处静默返回空结果。

## 运行面
tools（session / eval / audit）

## 复现
```sh
node --import tsx/esm -e "
import { sessionStoreKey } from './tools/lib/session/session-store-key.ts';
import { projectKey } from './vendor/dsh/packages/session/session-persistence-jsonl/src/format.ts';
for (const cwd of ['/Users/dev/梦之队/ws', 'runtime/rehearsal-workspace', '/a//b', '/Users/a b/c~1']) {
  console.log(cwd, 'ours:', sessionStoreKey(cwd), 'vendor:', projectKey(cwd), 'match:', sessionStoreKey(cwd) === projectKey(cwd));
}"
# 实测输出：4 条全部 match: false
```

## 根因与证据
`tools/lib/session/session-store-key.ts:13-15` 影子实现脱离 `vendor/dsh/packages/session/session-persistence-jsonl/src/format.ts:228-248`；`tests/tools/session-store-key.spec.ts:12-20` 甚至锁死了错误输出（RE-51 Ch.03「顺手抄输出」）。

## 失败类与同类排查
影子契约 / 多 Runner 漂移（RE-51 Ch.04 / RE-31 Ch.02 `Diffo`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
直接复用 `vendor/dsh` `projectKey` 作为唯一实现，并将单测改为对照上游真实实现的差分矩阵。

## 已修判定
中文、空格、`~`、`//`、相对路径与超 251 字符路径上 `sessionStoreKey === projectKey` 100% 成立。
