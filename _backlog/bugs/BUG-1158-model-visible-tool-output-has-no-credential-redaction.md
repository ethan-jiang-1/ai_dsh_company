---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1158：模型可见的工具输出完全没有凭据脱敏（`URL_SHIELD` 原样保留 URL userinfo）

> 严重级别：P1（凭据泄露进模型上下文）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`sanitizeHostPath` 的第一优先级分支 `URL_SHIELD` 把整条 URL（含 `user:password@`）原样保留；`tool-output-sanitizer` 只调 `sanitizeHostPath`，没有任何凭据脱敏。仓内已有 `redactLogText`（BUG-1083 引入，能处理 URL userinfo / `Bearer` / `Basic` / `sk-` / JSON-env 密钥键），但它只接 logger 与 client-diagnostics，从未接到 「tools/post-execute」 的模型可见输出。`git remote -v`、`.npmrc`、`curl -u` 的输出都是现实触发面。

## 运行面
host/fs（tool-output-sanitizer）＋ lib/shared（path-sanitize）＋ host/logging（host-observability 的 redactLogText 未被复用）

## 复现
```sh
node --import tsx/esm -e "
import { sanitizeHostPath } from './packages/company-pack/src/lib/shared/path-sanitize.ts'
for (const s of ['origin\thttps://bowhead:' + 'ghp_' + 'ABCDEF0123456789' + '@github.com/x/y.git (fetch)', '//registry.npmjs.org/:_authToken=npm_ABCDEF0123456789', 'authorization: Bearer abcdef0123456789']) console.log(JSON.stringify({ out: sanitizeHostPath(s) }))"
grep -rn "redactLogText" packages/company-pack/src --include=*.ts | grep -v "host-observability.ts" | head
# 实测输出（三条全部原样返回 = 凭据进模型上下文）：
# {"out":"origin\thttps://bowhead:ghp_<20位>@github.com/x/y.git (fetch)"}
# {"out":"//registry.npmjs.org/:_authToken=npm_ABCDEF0123456789"}
# {"out":"authorization: Bearer abcdef0123456789"}
# （redactLogText 的消费点只有 host-observability.ts 与 client-diagnostics.ts）
```

## 根因与证据
`packages/company-pack/src/lib/shared/path-sanitize.ts:46`：`const URL_SHIELD = '(https?:\/\/[^\s\'"()\uff08\uff09<>]+)'`——`[^…]+` 贪婪吃掉 `user:pass@`；`packages/company-pack/src/host/fs/tool-output-sanitizer.ts:32-49` 只调 `sanitizeHostPath`。脱敏职责分裂成「路径脱敏」与「凭据脱敏」两个模块，模型可见面只挂了前者。

## 失败类与同类排查
凭据泄漏 + 守卫/执行器分裂（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1130（诊断文本面）、BUG-1083（log 面）、BUG-1149（feedback-trace 导出面）。全仓应排查「模型可见面」是否都过了凭据脱敏原语。

## 修复方案与范围
`tool-output-sanitizer` 接入 `redactLogText`（或把凭据脱敏下沉到 `path-sanitize` 的同一入口）；`URL_SHIELD` 改为只保留 host + path，userinfo 一律脱敏。

## 已修判定
含 URL userinfo / `_authToken` / `Bearer` / `Basic` / `sk-` 的工具输出在模型可见面不再出现明文凭据。
