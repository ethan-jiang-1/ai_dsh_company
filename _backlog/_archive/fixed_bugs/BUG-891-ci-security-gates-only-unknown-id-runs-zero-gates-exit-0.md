---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-891：`ci-security-gates/run-gates.ts` 的 `--only` 不校验取值——未知/空 id → 0 闸 → `exit 0` PASS

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
`run-gates.ts` 只校验 flag 名（`rejectUnknownFlags`），不校验 `--only` 的**值**。`--only=typo` → `only=['typo']` → `want()` 全 false → `jobs=[]` → `SUMMARY gates=0 pass=0 …` → 落到 `:102 process.exit(EXIT.PASS)`（0）。`--only=` 同样；`--only=a2,typo` 静默只跑 a2 也退 0（漏跑一闸无人知）。README 教 CI 用 `--only=a2,b1,b2,b3`，任一 id 拼错/漏写都静默少闸且 exit 0。

## 运行面
`checks`（`checks/lib/ci-security-gates/run-gates.ts:55-57`、`run-gates.ts:72-83`、`run-gates.ts:99-102`）。

## 复现
```sh
node checks/lib/ci-security-gates/run-gates.ts --target checks/lib/ci-security-gates/fixtures/clean --only=typo; echo EXIT=$?
node checks/lib/ci-security-gates/run-gates.ts --target checks/lib/ci-security-gates/fixtures/clean --only= >/dev/null; echo EXIT=$?
```
实跑输出：
```text
GATE run begin target=... live_creds=false cred_surface_in_target=true gates=
SUMMARY target=... gates=0 pass=0 violation=0 undecidable=0 hits_total=0 per_gate=
EXIT=0
EXIT=0
```

## 根因与证据
- `checks/lib/ci-security-gates/run-gates.ts:55-57`：`onlyRaw.split(',')` 后没有任何 `GATE_IDS` 校验；`want(id)` 只看 `only.includes(id)`。
- `:72-83`：`jobs` 生成为空数组不报错。
- `:99-102`：`gates=0` 没有下限，直接 `process.exit(EXIT.PASS)`。
- 对照 `checks/run-gates.ts:370` 对 verify 的 unknownIds 抛错；README 也写「未知参数一律退出 4」。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁 / 静态检查契约）。
- 同类排查：`--only` 拼错、空串、部分未知（`a2,typo`）三型；建议对每个 requested id ∈ `GATE_IDS` 校验 + `gates>0` fail-closed（否则 UNDECIDABLE/usage 4）。归档/active 卡无同题。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`--only` 值逐一校验 ∈ `['a1','a2','b1','b2','b3']`（或 GATE_IDS 导出常量），未知 → usage error 4；`jobs.length===0` → UNDECIDABLE 3（不得 0）；补三型负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（安全闸门漏跑且 exit 0 假绿）。

## 已修判定
- 上面两条命令 exit ≠ 0（usage 4 或 UNDECIDABLE 3）；`--only=a2` 等合法子集仍正常 PASS/VIOLATION；
- `--only=a2,typo` 报未知 id 并不静默。

## 修复证据

- 改动面：`checks/lib/ci-security-gates/run-gates.ts`、`tests/checks/ci-security-gates-round2.test.ts`
- 红：修复前 `pnpm test:checks tests/checks/ci-security-gates-round2.test.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test:checks tests/checks/ci-security-gates-round2.test.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
