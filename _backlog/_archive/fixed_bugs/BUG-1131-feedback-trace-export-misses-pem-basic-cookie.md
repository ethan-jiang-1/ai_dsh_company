---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1131：feedback-trace.ts 导出 fail-closed 门漏检 PEM 私钥、Authorization Basic 与 Cookie/Set-Cookie

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`sanitizeFeedbackText` 与 `findUnsanitizedLeaks` 均未覆盖 PEM 私钥块、`Authorization: Basic ...` 与 `Cookie:`/`Set-Cookie:`，导致含会话 cookie 或私钥的反馈轨迹无告警直通导出并影响 `verifier-calibration` / `behavior-eval-corpus`。

## 运行面
tools（eval）

## 复现
```sh
node --import tsx/esm -e "
import { findUnsanitizedLeaks } from './tools/lib/eval/feedback-trace.ts';
console.log(findUnsanitizedLeaks('Authorization: Basic ' + 'dXNlcjpwYXNz' + '\nCookie: dsh-auth-abc=v1.payload.sig\n' + '-----BEGIN ' + 'RSA PRIVATE KEY-----\nMIIE\n-----END ' + 'RSA PRIVATE KEY-----'));"
# 实测输出：[]
```

## 根因与证据
`tools/lib/eval/feedback-trace.ts`（行 7-19,100-119,148-168）。

## 失败类与同类排查
评测导出 fail-open 脱敏缺口（RE-31 Ch.05/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在脱敏与漏检双通道补齐 PEM 私钥、HTTP Basic 与 Cookie/Set-Cookie 头（优先复用仓内 `tracked-secrets` 原语）。

## 已修判定
`findUnsanitizedLeaks` 对上述三类均返回非空命中并阻断未脱敏导出。

## 修复证据

- 改动面：`tools/lib/eval/feedback-trace.ts`、`tests/session/feedback-trace.spec.ts`
- 红：修复前 `pnpm exec vitest run tests/session/feedback-trace.spec.ts` findUnsanitizedLeaks 与 sanitizeFeedbackText 漏检 PEM 私钥、HTTP Basic 与 Cookie/Set-Cookie
- 绿：修复后 `pnpm exec vitest run tests/session/feedback-trace.spec.ts` 6/6 passed（覆盖 PEM/Basic/Cookie/Set-Cookie/JSON Cookie 且不误伤 Basic 散文）
- 提交：commit ab488e9e
