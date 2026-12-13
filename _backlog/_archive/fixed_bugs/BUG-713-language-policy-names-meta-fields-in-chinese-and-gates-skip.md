---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-713：语言 policy 把 `meta.md` 机器字段举例成中文（产品类型/交付模式/编号），照做的模型让 `/req`、`/delivery` 与 present 闸门静默跳过

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

`language-policy` 每轮注入全部公司 preset 的系统提示词。zh 版写「机器可读字段名（例如 meta.md 的产品类型 / 交付模式 / 编号）不要翻译，保持 canonical」，en 版也写「Do not translate machine-readable field names (for example meta.md 产品类型 / 交付模式 / 编号)」。模型若照此在 `meta.md` 写 `产品类型: business-software` / `交付模式: project-services` / `编号: identity`，解析器只认 `productType`/`deliveryMode`/`numbering`：

- `/delivery check` → `Delivery check skipped (demo): productized has no delivery-document requirement.`（中文键被当成未声明）
- `/req check` → `Numbering check skipped … legacy motion read-only exemption`（未声明 numbering = 旧动议豁免）
- 同一套解析器在 present 闸门里同样跳过，等于用系统提示词给交付闸门开旁路。

## 运行面

host/prompt（`language-policy.ts`）+ host/commands（req/delivery/present 闸门）+ content 模板（正确字段名）。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/i18n-hunt/m4-policy-field-names.ts
```

关键输出：policy 原文见 zh/en；按 policy 写中文键后 `/delivery check` 与 `/req check` 均 **skipped**；换成 `productType`/`deliveryMode`/`numbering` 后 `/delivery check` 真跑并报 `Missing SOW/MILESTONES/RACI/UAT/ACCEPTANCE`，`/req check` 真跑编号校验。

## 根因与证据

1. `language-policy.ts:31`（en）与 `:39`（zh）把示例字段写成中文 human labels；`content/templates/meta.md:20-22` 的正确形状是英文键。
2. `requirements-check.ts:485-496,523,526-527` 与 `delivery-check.ts:41-47` 精确匹配英文键；不认中文。
3. `present` 闸门复用同一解析器，所以 policy 的示例直接制造“未声明 = 旧动议豁免”。
4. 同一错误事实还写在 `packages/company-pack/README.md:150`。

## 失败类与同类排查

- **失败类**：#5 模型可见文本与机器契约不一致；#13 闸门自我旁路。
- **同类排查**：meta 模板/`README`；`resolveProductTypeFromTexts` 的 meta 读取；`content/templates/meta.md` 是唯一正确家。

## 修复方案与范围

- **改动面**：`language-policy.ts`：示例改为 `productType` / `deliveryMode` / `numbering`（英文 canonical），并明确“值按枚举英文写”；`company-pack/README.md:150` 同步。
- **不改面**：解析器仍只认英文 canonical（不引入双语键，避免第二事实源）；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 产品自述导致交付/需求闸门跳过。

## 已修判定

- 系统提示词只举例英文 canonical 字段；按提示写出的 `meta.md` 会被 `/req`/`/delivery`/present 真解析并跑校验，不再出现“未声明 → 旧动议豁免”。

## 修复证据

- 改动面：`packages/company-pack/src/host/prompt/language-policy.ts`
- 红：把 policy 示例改回中文字段名 → canonical 英文键断言红 → `pnpm test tests/host/prompt/language-policy.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/prompt/language-policy.spec.ts` 全绿
- 提交：commit 6ed9fa81
