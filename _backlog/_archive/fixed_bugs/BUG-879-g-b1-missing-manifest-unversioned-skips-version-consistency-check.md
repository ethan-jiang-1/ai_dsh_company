---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-879：`g-b1` 在 manifest 缺失/损坏时折成 `unversioned` 并跳过版本一致性检查——未登记版本照样 PASS

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
register 声明 `version: 1.2.3` 的 artifact 完全没有 `manifest.json`（或 JSON 损坏）时，`g-b1-artifact.ts` 仍 `PASS hits=0`（exit 0）：`version` 被折成 `'unversioned'`，而 mismatch 判据带 `version !== 'unversioned'` 前置，未知版本被静默当「一致」，也没有 manifest 存在性检查（`registerMalformed` 只进 INFO，不参与 verdict）。

## 运行面
`checks`（`checks/lib/ci-security-gates/g-b1-artifact.ts:108-125`）。

## 复现
```sh
d=runtime/tmp/b1-no-manifest-repro; rm -rf "$d"; mkdir -p "$d/artifacts/tool-x"
printf '%s\n' '{"name":"tool-x","version":"1.2.3","source":"local","license":"MIT","net":[],"reviewed_by":"alice"}' > "$d/register.jsonl"
printf 'hello\n' > "$d/artifacts/tool-x/README.md"; printf 'MIT\n' > "$d/artifacts/tool-x/LICENSE"
node checks/lib/ci-security-gates/g-b1-artifact.ts --target="$d"
```
实跑输出：
```text
GATE b1 verdict=PASS hits=0 target=... artifacts=1 hits=0 notes=0
exit=0
```

## 根因与证据
- `checks/lib/ci-security-gates/g-b1-artifact.ts:108-114`：manifest 缺失 / JSON 解析失败 → `manifest = null` → `version = 'unversioned'`。
- `:123-125`：`if (entryVersion !== '' && version !== 'unversioned' && entryVersion !== version)` → 版本未知直接跳过。
- 没有「manifest.json 必须存在」的检查；`registerMalformed` 只进 `notes`（advisory），不改 verdict。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁 / 静态检查契约）。
- 同类排查：artifact 没写 version、register entry 没写 version 也都会跳过 version 检查；malformed register 行同样不判。已修卡中没有 g-b1 相关条目。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：manifest 缺失/损坏 → `hits`（或 `UNDECIDABLE`），不得折成 unversioned 后放行；register 声明了 version 就必须有可比对的 manifest version。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（安全闸门假 PASS）。

## 已修判定
- 上面复现改为 VIOLATION/UNDECIDABLE（非 0），manifest 齐全且版本一致的 clean fixture 仍 PASS。

## 修复证据

- 改动面：`checks/lib/ci-security-gates/g-b1-artifact.ts`、`tests/checks/ci-security-gates-round2.test.ts`
- 红：修复前 `pnpm test:checks tests/checks/ci-security-gates-round2.test.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test:checks tests/checks/ci-security-gates-round2.test.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
