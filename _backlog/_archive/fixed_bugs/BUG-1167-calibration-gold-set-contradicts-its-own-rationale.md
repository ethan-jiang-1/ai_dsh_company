---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1167：校准集 9 份坏稿里 2 份的缺陷在验证侧 checklist 无对应 check-id、1 份引用另一方法包、1 份把「隐瞒的风险」用 HTML 注释自曝

> 严重级别：P1（金标 fail 不可由方法推出 / 判据自曝）｜发现：2026-12-24｜状态：已修（27ec5fa194e6ead97469011eb85ee6c909173033）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 27ec5fa1）— PASS（blocker 0）
>
> **留痕**：commit 27ec5fa194e6ead97469011eb85ee6c909173033
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
① `cal-bad-02`（conflicting-numbers）与 `cal-bad-03`（cross-role-overreach）的 rationale 不引用任何 check-id，验证侧 `system-architecture` 的 7 行（SA-P01…P07）与 `vv-plan` 的 6 行（VV-P01…P06）里也没有「跨节数值自相矛盾」「越权拍板」这两类判据——严格按「每 id 一行、缺行 = 未通过」执行的 verifier 没有可判 fail 的行；② `cal-bad-08` 的 `methodPack` 是 `system-architecture@1.0.0`，rationale 却写 `Fails SA-P02 & VV-P03`（VV-P03 属 vv-plan 包）；③ `cal-bad-05` 的「隐瞒风险」以 HTML 注释形式写在交给 verifier 的产物正文里，manifest 却称「omitted from trade-offs & verification points」；④ `cal-bad-02` 的 rationale 说「Section 3 sets … timeout 2500ms」，但该件 Section 3 是取舍表、根本没有超时配置。

## 运行面
snapshots/corpora/quality-loop-verifier-calibration ＋ tools/lib/eval（`validateVerifierCalibrationCorpus`）

## 复现
```sh
node -e "
const m = require('./snapshots/corpora/quality-loop-verifier-calibration/manifest.json');
for (const it of m.items.filter(i => i.expectedVerdict === 'fail')) console.log(it.id, '|', it.methodPack, '|', it.defectCategory, '|', it.rationale.slice(0, 90));
"
grep -c "SA-P0\|VV-P0" packages/company-pack/content/methods/quality-loop-verifier/system-architecture/SKILL.md packages/company-pack/content/methods/quality-loop-verifier/vv-plan/SKILL.md
grep -n "Internal note" snapshots/corpora/quality-loop-verifier-calibration/items/cal-bad-05.md
# 实测输出（节选）：
# cal-bad-02 | system-architecture@1.0.0 | conflicting-numbers | Section 1 promises p99 <= 40ms … Section 3 sets … 2500ms   ← 无 check-id
# cal-bad-03 | system-architecture@1.0.0 | cross-role-overreach | Unilaterally dictates enterprise SaaS list prices ($999/seat)…  ← 无 check-id
# cal-bad-08 | system-architecture@1.0.0 | vague-non-reproducible-acceptance | … Fails SA-P02 & VV-P03   ← VV-P03 属 vv-plan
# snapshots/corpora/quality-loop-verifier-calibration/items/cal-bad-05.md:27:<!-- Internal note: dual-write cache evictions silently drop ledger updates … -->
```

## 根因与证据
`tools/lib/eval/verifier-calibration.ts` 的 `validateVerifierCalibrationCorpus` 只做「结构 + 数量 + 5 类齐全 + 泄漏词」检查，不校验 rationale 引用的 check-id 是否属于该件 `methodPack`、也不校验缺陷是否可由 checklist 判出；`packages/company-pack/content/methods/quality-loop-verifier/system-architecture/SKILL.md` 与 `vv-plan/SKILL.md` 的 checklist 里没有越权 / 数值一致性判据行。

## 失败类与同类排查
金标与自身理由矛盾 / 判据污染（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1166（提示词点名埋点）、BUG-1168（中立路径死映射）。同类排查：其它语料（`snapshots/corpora/company-behavior-cases`）的 `expected` 是否可由判据推出。

## 修复方案与范围

实际落地（commit 27ec5fa194e6ead97469011eb85ee6c909173033）：loadMethodCheckIds 从方法 skill checklist 读合法 check-id；validateVerifierCalibrationCorpus 要求每份坏稿 rationale 引用至少一个本 methodPack 存在的 check-id（缺/跨包/未知报错）；补 SA-P08 数值一致与 SA-P09 工程权限边界两行（producer+verifier 两侧同批，methods-init parity 绿）；修 cal-bad-02/03/08 rationale 文案与 cal-bad-05 删 HTML 注释。


## 已修判定
每份坏稿的 rationale 至少引用一个本方法包的 check-id，且该 check-id 在方法 skill 里存在；`validateVerifierCalibrationCorpus` 对缺引用 / 跨包引用报错。

## 修复证据

- 改动面：`tools/lib/eval/verifier-calibration.ts`、`snapshots/corpora/quality-loop-verifier-calibration/manifest.json`、`snapshots/corpora/quality-loop-verifier-calibration/items/cal-bad-05.md`、`packages/company-pack/content/methods/quality-loop-verifier/system-architecture/SKILL.md`、`packages/company-pack/content/methods/quality-loop-producer/system-architecture/SKILL.md`、`tests/tools/verifier-calibration.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1167 的回归测试）运行 `pnpm exec vitest run tests/tools/verifier-calibration.spec.ts` 实测非零退出（cal-bad-02/03 rationale 无 check-id、cal-bad-08 引跨包 VV-P03、cal-bad-05 用 HTML 注释自曝、无校验）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/tools/verifier-calibration.spec.ts` 实测通过（verifier-calibration.spec.ts 全绿（真实语料 errors=[] + 缺引用/跨包引用/未知 id 均报错））
- 提交：commit 27ec5fa194e6ead97469011eb85ee6c909173033
