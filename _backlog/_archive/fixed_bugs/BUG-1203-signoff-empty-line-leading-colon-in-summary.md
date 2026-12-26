---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1203：parseSignoffReason 的 line 为空时把分隔符留在 summary 前面（`：折扣线特批…`）

> 严重级别：P2（边界文案：空 line 时 summary 带前导全角冒号，且没有「签字红线」行）｜发现：2026-12-27｜状态：已修（ab74f2f8）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 ab74f2f8）— PASS（BLOCKER=0；3 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) signoff 分支
>
> **留痕**：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493

## 症状

request_signoff 的 `line` 为空（tool schema 标 required 但无 minLength；host 仍接受）时：`parseSignoffReason` 给 `{line:'', summary:'：折扣线特批：年度合同 8.8 折', detail:'…'}` → UI 的决策事项以全角冒号开头；没有签字红线行。预期 summary = `折扣线特批：年度合同 8.8 折`。

## 运行面

client：`parseSignoffReason`（signoff card 的解析，`packages/company-pack/src/lib/accounting/signoff.ts:243-244`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx tsx runtime/tmp/hunt-signoff-emptyline.ts
# reason: "：折扣线特批：年度合同 8.8 折（方案 A / 方案 B）"
# parsed: {"line":"","summary":"：折扣线特批：年度合同 8.8 折","detail":"方案 A / 方案 B"}
# summary keeps separator prefix: true
```

## 根因与证据

`packages/company-pack/src/lib/accounting/signoff.ts:243-244`：`if (sepIndex <= 0) return { line: '', summary: body, detail, ...extras }`——line 为空时 sepIndex=0，该分支却把**已带分隔符**的 body 原样当 summary 返回。其它地方对空 line 无处理。

## 失败类与同类排查

失败类 1（纯函数）。同类：signoff reason 的其它边界（首行标记/括号/管道）已由 BUG-998/1004 等修，`hunt-signoff-fuzz3.ts` 3 万随机 case 0 mismatch（只此空 line 命中）。去重：无。

## 最低层下沉

最低层 = 纯函数单测（signoff.spec 同级）。

## 修复方案与范围

sepIndex===0 时 summary 去掉分隔符（且空 line 不渲染「签字红线」行或停下）；补空 line / 空 summary / 正常 line 三例。

## 已修判定

`parseSignoffReason('：折扣线特批：…')` → summary 不带前导冒号；正常 line 仍解析不变。

## 修复证据

- 改动面：`packages/company-pack/src/lib/accounting/signoff.ts`、`tests/lib/accounting/signoff.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1203 的回归测试）运行 `npx vitest run tests/client/ux/signoff-card.spec.ts tests/lib/accounting/signoff.spec.ts -t "BUG-1193|BUG-1203"` 实测 2 failed（BUG-1203：空 line 时 summary 保留前导「：」）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/signoff-card.spec.ts tests/lib/accounting/signoff.spec.ts -t "BUG-1193|BUG-1203"` 实测 2 passed；同批 8 套 163 用例全绿，typecheck/lint 绿。
- 提交：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493
