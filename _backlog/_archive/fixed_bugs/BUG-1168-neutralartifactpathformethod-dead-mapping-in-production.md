---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1168：`neutralArtifactPathForMethod` 是死映射——生产永远传 `name@version`，spec 只测裸名

> 严重级别：P1（测试假绿 + 守卫关键面）｜发现：2026-12-24｜状态：已修（27ec5fa194e6ead97469011eb85ee6c909173033）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 27ec5fa1）— PASS（blocker 0）
>
> **留痕**：commit 27ec5fa194e6ead97469011eb85ee6c909173033
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`neutralArtifactPathForMethod` 用 `normalized === 'system-architecture'` 精确匹配，而语料里的 `methodPack` 实际值是 `system-architecture@1.0.0` / `vv-plan@1.0.0` → 18 件全部落到默认 `deliverables/review-artifact.md`。`vv-plan` 验证侧方法 skill 明写输入是 `vv-plan.md`，于是盲校准的模型可见路径与方法包输入契约不符；`validateVerifierCalibrationCorpus` 的「surface 泄漏」检查因此只校验到一条路径串。`tests/tools/verifier-calibration.spec.ts` 只用裸名断言，测试绿而生产走不到。

## 运行面
tools/lib/eval（verifier-calibration）＋ checks/audit（verifier-calibration-audit 的 `seedFiles`）＋ tests/tools

## 复现
```sh
node --import tsx/esm -e "
import { neutralArtifactPathForMethod } from './tools/lib/eval/verifier-calibration.ts'
for (const m of ['system-architecture@1.0.0', 'vv-plan@1.0.0', 'system-architecture', 'vv-plan']) console.log(m, '->', neutralArtifactPathForMethod(m))"
grep -n "neutralArtifactPathForMethod(" tests/tools/verifier-calibration.spec.ts | head -3
# 实测输出：
# system-architecture@1.0.0 -> deliverables/review-artifact.md
# vv-plan@1.0.0             -> deliverables/review-artifact.md
# system-architecture       -> deliverables/design-spec.md      ← spec 断言的是这个
# vv-plan                   -> deliverables/verification-plan.md
```

## 根因与证据
`tools/lib/eval/verifier-calibration.ts:73-79`：映射键与数据键不同构（版本后缀未剥离），且无「映射必须命中非默认分支」的反证；`:302-309` 的语料校验只扫泄漏、发现不了映射失效；`checks/audit/verifier-calibration-audit.ts` 第 215、235 行 用它算 `artifactPath` 并写 `seedFiles`。

## 失败类与同类排查
测试用生产不会用的入参形态断言（模拟器漂移）/ 死分支（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1166 / BUG-1167（同一校准面）。

## 修复方案与范围

实际落地（commit 27ec5fa194e6ead97469011eb85ee6c909173033）：neutralArtifactPathForMethod 先 strip @version 再映射；validateVerifierCalibrationCorpus 增 dead-mapping 判据（methodPack 命中默认路径即报错）；audit seedFiles/artifactPath 走同一映射。


## 已修判定
18 件语料的 `methodPack` 各自命中非默认中立路径；spec 用 `name@version` 形态断言并通过。

## 修复证据

- 改动面：`tools/lib/eval/verifier-calibration.ts`、`tests/tools/verifier-calibration.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1168 的回归测试）运行 `pnpm exec vitest run tests/tools/verifier-calibration.spec.ts` 实测非零退出（neutralArtifactPathForMethod 精确匹配裸名，@1.0.0 语料 18 件全落默认 review-artifact.md）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/tools/verifier-calibration.spec.ts` 实测通过（verifier-calibration.spec.ts 全绿（@version 命中 design-spec/verification-plan，18/18 非默认，未知 methodPack 报错））
- 提交：commit 27ec5fa194e6ead97469011eb85ee6c909173033
