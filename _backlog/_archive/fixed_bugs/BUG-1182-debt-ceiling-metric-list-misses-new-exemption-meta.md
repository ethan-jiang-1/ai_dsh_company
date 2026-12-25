---
status: 已修
severity: P1
opened: 2026-12-25
---

# BUG-1182：R8-F3 新增两个 static-audit 豁免元数据族，未同步 debt-ceiling 的 metric 清单 → `pnpm test` 红

> 严重级别：P1（HEAD 的 keyless 全量回归红）｜发现：2026-12-25｜状态：已修 ｜ 审查：agent（独立盲审）— PASS（blocker 0）
>
> 来源：用户 2026-12-25「用户故事驱动的轻量端到端探索」授权；研究题 [user-story-e2e-exploration](../research/user-story-e2e-exploration/README.md)

## 症状

HEAD 跑 `pnpm test`：`Test Files 2 failed | 449 passed (451)`、`Tests 2 failed | 4921 passed (4923)`。
其中 `tests/repo/budget/debt-ceiling.spec.ts` 的「static-audit 各 metric 的聚合量不超天花板，且 metric 清单不漂移」红：

```
AssertionError: static-audit 的 metric 清单变了：新增债务族必须显式更新本 spec 的天花板: expected [ …(12) ] to deeply equal [ …(14) ]
+ "ratchetExemptionMeta"
+ "unknownCastExemptionMeta"
```

## 运行面

`tests/repo/budget/debt-ceiling.spec.ts`（metric 清单）← `checks/lib/static-audit-baselines.json`（eaf34fd0 新增两族）。

## 复现

```sh
source tools/dev/env.sh && pnpm exec vitest run tests/repo/budget/debt-ceiling.spec.ts
# FAIL 1 failed | 4 passed；AssertionError: static-audit 的 metric 清单变了…
```

## 根因与证据

- eaf34fd0（2026-12-25 01:24，R8-F3 BUG-1137/1175）在 `checks/lib/static-audit-baselines.json` 增加 `unknownCastExemptionMeta`（83 条）与 `ratchetExemptionMeta`（7 条）两个治理元数据映射。
- `tests/repo/budget/debt-ceiling.spec.ts:247` 把 baseline 里所有 object 型键（除 `allowlistMeta`）当 metric，与 `STATIC_AUDIT_CEILINGS ∪ STATIC_AUDIT_LIST_CEILINGS` 比对；新两族不是天花板 → 14 vs 12。
- 该 spec 最后一次改是 34e7d261（12-24），eaf34fd0 没同步它。

## 最低层下沉

最低可见层 = keyless 单测（就是对应 spec 本身）；不需要新资产——改 spec 的过滤/expected（1182）或更新夹具（1183）即可。

去重：归档区检索 `debt-ceiling` / `metric 清单` 无命中（2026-12-25）。

## 失败类与同类排查

失败类 12（文档 / 生成物 / 契约）或 1（纯逻辑）—— 判据清单漂移。同类：baseline 的 `allowlistMeta` 已被 spec 过滤豁免；新元数据族没有。

## 修复方案与范围

spec 的过滤同法豁免两族元数据（或显式把它们纳入 expected）；修后 `pnpm test` 应绿。

## 已修判定

`pnpm exec vitest run tests/repo/budget/debt-ceiling.spec.ts` 绿，`pnpm test` 0 failed。

## 修复证据

- 改动面：`tests/repo/budget/debt-ceiling.spec.ts`
- 红：`pnpm exec vitest run tests/repo/budget/debt-ceiling.spec.ts`（修前 1 failed | 4 passed，14 vs 12）
- 绿：`pnpm exec vitest run tests/repo/budget/debt-ceiling.spec.ts`（修后 5 passed）
- 提交：commit 140ce3e7
