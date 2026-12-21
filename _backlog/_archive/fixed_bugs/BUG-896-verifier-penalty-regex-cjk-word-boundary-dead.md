---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-896：verifier prompt 的「惩罚倍数」中文审计规则被 `\b` 废掉——`惩罚：扣 20 分` / `加权得分` / `扣 5 分` 全部 0 violations

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
`auditVerifierPromptNoPenaltyMultipliers('惩罚：扣 20 分')` / `'加权得分'` / `'扣 5 分'` 均返回 0 violations；英文 `10x penalty` 能命中。JS 的 `\b` 只在 ASCII word 字符与非 word 字符之间成立，CJK 是 non-word，所以行首/空格后 `\b惩罚` 永不匹配（只有前面紧挨 ASCII 字母数字时才可能命中）。该审计规则的中文分支整体失效，混合文本只命中英文分支。

## 运行面
`tooling`（`tools/lib/eval/verifier-calibration.ts:27-41` 的 `PENALTY_MULTIPLIER_RE`；`checks/audit/verifier-calibration-audit.ts` 消费）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { auditVerifierPromptNoPenaltyMultipliers } from './tools/lib/eval/verifier-calibration.ts'
for (const s of ['惩罚：扣 20 分', '加权得分', '扣 5 分']) console.log(JSON.stringify(s), auditVerifierPromptNoPenaltyMultipliers(s).violations.length)
EOF
```
实跑输出：
```text
"惩罚：扣 20 分" 0
"加权得分" 0
"扣 5 分" 0
```

## 根因与证据
- `tools/lib/eval/verifier-calibration.ts:36-38`：`'\\b惩罚'`、`'\\b加权'`、`'\\b扣\\s*\\d+\\s*分'` —— JS 的 `\b` 对 CJK 不成立（行首/空格后永不匹配）。
- 同数组的英文分支（`\bpenalty\b` 等）正常，所以混合文本是部分漏。
- 该正则用于「verifier prompt 不得使用惩罚倍数 / 加权分」的校准审计。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁 / 静态检查契约）。
- 同类排查：同一 `PENALTY_MULTIPLIER_RE` 的三个中文分支整体失效；英文 `\b\d+\s*倍` 仍可命中。`BUG-850` 是 verdict 解析 / `--live` 退出码 / 数据集哈希，未涉及此正则。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：去掉中文分支的 `\b`（或用 `(?:^|[^\p{L}\p{N}])` 边界 / `u` 标志 + `\p{Script=Han}`），补三条中文负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（verifier 校准审计的中文惩罚规则失效）。

## 已修判定
- 上面三条中文输入各返回 ≥1 violations；英文 `10x penalty` 仍命中；正常中文 prompt 不误报。

## 修复证据

- 改动面：`tools/lib/eval/verifier-calibration.ts`、`tests/tools/verifier-calibration.spec.ts`
- 红：修复前 `pnpm test tests/tools/verifier-calibration.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/verifier-calibration.spec.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
