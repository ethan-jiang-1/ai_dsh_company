---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1158：模型可见的工具输出完全没有凭据脱敏（`URL_SHIELD` 原样保留 URL userinfo）

> 严重级别：P1（凭据泄露进模型上下文）｜发现：2026-12-24｜状态：已修（3434a11349b5499142aeed700449d8fb8217549d）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 3434a113）— PASS（blocker 0；首轮 4 blocker 修复于 3434a113 复核清零；主修复 1449b2db）
>
> **留痕**：commit 3434a11349b5499142aeed700449d8fb8217549d
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
凭据泄漏 + 守卫/执行器分裂（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1130（诊断文本面）、BUG-1083（log 面）、BUG-1149（feedback-trace 导出面）。全仓应排查「模型可见面」是否都过了凭据脱敏原语。

## 修复方案与范围

实际落地（commit 3434a11349b5499142aeed700449d8fb8217549d）：新增纯函数 redactCredentialsInText（URL userinfo、Bearer/Basic（含纯字母 base64）、sk-/ghp_/npm_ 前缀、双引号/单引号/无引号三形态赋值正则），tool-output-sanitizer 全部模型可见字符串出口统一用 sanitizeOutputText = redactCredentialsInText(sanitizeHostPath(...))，不误杀 process.env/os.environ 引用。


## 已修判定
含 URL userinfo / `_authToken` / `Bearer` / `Basic` / `sk-` 的工具输出在模型可见面不再出现明文凭据。

## 修复证据

- 改动面：`packages/company-pack/src/lib/shared/path-sanitize.ts`、`packages/company-pack/src/host/fs/tool-output-sanitizer.ts`、`tests/host/contract/tool-output-sanitizer.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1158 的回归测试）运行 `pnpm exec vitest run tests/host/contract/tool-output-sanitizer.spec.ts` 实测非零退出（模型可见工具文本 URL userinfo、_authToken、Bearer、Basic、JSON 引号键与 .env 引号赋值凭据原样放行）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/host/contract/tool-output-sanitizer.spec.ts` 实测通过（tool-output-sanitizer.spec.ts 全绿（真实 ToolRuntime 验证 content 投影全脱敏））
- 提交：commit 3434a11349b5499142aeed700449d8fb8217549d
