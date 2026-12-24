---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1149：`feedback-trace` 脱敏仍漏 4 类格式，且 `findUnsanitizedLeaks` 对它们全盲

> 严重级别：P1（凭据泄漏进导出语料）｜发现：2026-12-24｜状态：已修（3434a11349b5499142aeed700449d8fb8217549d）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 3434a113）— PASS（blocker 0；首轮 4 blocker 修复于 3434a113 复核清零；主修复 1449b2db）
>
> **留痕**：commit 3434a11349b5499142aeed700449d8fb8217549d
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
以下真实形态原样进入导出草稿，且自检 `findUnsanitizedLeaks` 返回 `[]`（不触发 fail-closed 泄漏门）：① 空格分隔 CLI 旗标 `dsh --api-key sklive-…` / `--token 9f8e…`（会话日志里 bash 命令最常见形态）；② 裸 JWT（只有挂在 `Bearer` 后才被脱）；③ 多词口令只吃掉第一个单词（形如 password 键赋带空格口令值 → 前缀变成 redacted-secret、后半截 `horse battery` 原样残留）；④ URL userinfo 部分残留 `https://u:pa:ss@github.com/x.git` → `https://u:pa:<email>/x.git`（前半段口令与用户名留下、host 被毁）。

## 运行面
tools/lib/eval（feedback-trace → `buildBehaviorCaseDraft`；同一批正则也喂 behavior-eval-corpus 与 verifier-calibration 的语料 leak 校验）

## 复现
```sh
node --import tsx/esm -e "
import { sanitizeFeedbackText, findUnsanitizedLeaks } from './tools/lib/eval/feedback-trace.ts'
for (const s of [
  'dsh --api-key sklive-abcdef1234567890 run',
  'node tool.js --token 9f8e7d6c5b4a3210 --out x',
  'token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghijklmnop',
  'password = \"correct horse battery\"',
  'https://u:pa:ss@github.com/x.git',
]) console.log(JSON.stringify({ in: s, out: sanitizeFeedbackText(s), leaks: findUnsanitizedLeaks(s) }))"
# 实测输出（节选）：
# {"in":"dsh --api-key sklive-abcdef1234567890 run","out":"dsh --api-key sklive-abcdef1234567890 run","leaks":[]}
# {"in":"token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghijklmnop","out":"token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghijklmnop","leaks":[]}
# {"in":"password = \"correct horse battery\"","out":"password = \"<redacted-secret> horse battery\"","leaks":[]}
# {"in":"https://u:pa:ss@github.com/x.git","out":"https://u:pa:<email>/x.git","leaks":[]}
```

## 根因与证据
`tools/lib/eval/feedback-trace.ts:7-15` 的 `SECRET_ASSIGNMENT_RE` 要求键值之间必须有 `[:=]`（覆盖不到 CLI 空格旗标）；`:117-142` 的 `sanitizeFeedbackText` 只有赋值 / Bearer / PEM / Basic / Cookie / email 几条；`:168-199` 的 `findUnsanitizedLeaks` 复用同一批正则，没有独立探测器——自检与脱敏同源，因此永远发现不了脱敏盲区。BUG-1131 的修复说明里提到「authority-bounded URL_USERINFO」只加到了 host-observability / dev-instance / dev-tab-diag，未加到 feedback-trace。

## 失败类与同类排查
凭据泄漏 + fail-closed 门自盲（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1130（诊断文本面）、BUG-1131（PEM/Basic/Cookie）、BUG-1083（log 面）。同类排查：`tools/lib/eval/behavior-eval-corpus.ts` 与 `verifier-calibration.ts` 复用同一 `findUnsanitizedLeaks` 的语料校验。

## 修复方案与范围

实际落地（commit 3434a11349b5499142aeed700449d8fb8217549d）：feedback-trace 补 CLI_SECRET_FLAG_RE、BARE_JWT_RE、QUOTED_SECRET_KV_RE、URL_USERINFO_PASS_RE 四类脱敏，并在 findUnsanitizedLeaks 加 4 个独立探测器；对齐 CLI 旗标列表/最小长度与多词口令探测器最小长度，消除脱敏后自检仍报 leaks 导致导出抛错的矛盾。


## 已修判定
上述 5 类输入在 `sanitizeFeedbackText` 后不含明文凭据，且 `findUnsanitizedLeaks` 对未脱敏形态返回非空。

## 修复证据

- 改动面：`tools/lib/eval/feedback-trace.ts`、`tests/session/feedback-trace.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1149 的回归测试）运行 `pnpm exec vitest run tests/session/feedback-trace.spec.ts` 实测非零退出（feedback-trace 漏 CLI 空格旗标、裸 JWT、多词口令、URL userinfo 四类载体，findUnsanitizedLeaks 对这些盲区返回空）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/session/feedback-trace.spec.ts` 实测通过（feedback-trace.spec.ts 全绿（原文自检检出、脱敏后自检干净、导出自检一致））
- 提交：commit 3434a11349b5499142aeed700449d8fb8217549d
