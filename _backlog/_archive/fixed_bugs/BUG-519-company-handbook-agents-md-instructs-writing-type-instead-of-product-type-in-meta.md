---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-519：公司手册 `content/AGENTS.md` 教所有成员在 `meta.md` 写 `type` 而非 `productType`，直接破坏编目与 `/req check`

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 63ff7e62

## 症状

宿主向每一位公司成员系统提示注入的总手册 [content/AGENTS.md:16](../../../packages/company-pack/content/AGENTS.md#L16) 明确指示：
`- **A motion's product type**: write type in .dsh-company/deliverables/<slug>/meta.md; absent falls back to productType in company.md.`

但全仓真实契约（[content/templates/meta.md:19, 21](../../../packages/company-pack/content/templates/meta.md#L19-L21)、[req-command.ts:72](../../../packages/company-pack/src/host/commands/req-command.ts#L72) 及 `assembling-the-team/SKILL.md:57`）中：
- `type` 是动议性质枚举（只认 `decision | production | diagnostic | qa`）；
- 产品类型字段名是 **`productType`**（例如 `hardware-software`、`business-software`）。

任何按注入手册工作的代理都会在 `meta.md` 写下 `type: hardware-software`，同时触发双重破坏：① Deliverables 编目将该动议判为 `"meta shape error"`；② `productType` 未声明，`/req check` 静默回落到 `company.md` 的默认产品类型。

## 运行面

`content`（`packages/company-pack/content/AGENTS.md`）。

## 复现

```sh
sed -n '15,17p' packages/company-pack/content/AGENTS.md
sed -n '19,21p' packages/company-pack/content/templates/meta.md
grep -n "metaScalarField.*productType" packages/company-pack/src/host/commands/req-command.ts
```

手册第 16 行写死 `write type in .dsh-company/deliverables/<slug>/meta.md`，与第 15 行的 `productType`、模板 `content/templates/meta.md:21` 及 `req-command.ts:72` 的 `metaScalarField(text, 'productType')` 直接冲突。

## 根因与证据

精简或重构 `content/AGENTS.md` 时将动议 `meta.md` 的字段名误写成了 `type` 而非 `productType`（且门禁 `product-type-sources` 未校验该行字段名）。

## 失败类与同类排查

- 失败类：**常驻系统手册字段名与代码解析契约反向矛盾**。
- 同类排查：可补充校验确保 `content/AGENTS.md` 中的 `meta.md` 产品类型字段说明为 `productType`。

## 修复方案与范围

- 将 [content/AGENTS.md:16](../../../packages/company-pack/content/AGENTS.md#L16) 中的 `write \`type\`` 改为 `write \`productType\``。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/content/AGENTS.md`
- 红：`content/AGENTS.md` 第 16 行误教成员在 `meta.md` 写 `type` 导致编目与 `/req check` 失败；运行 `npx vitest run tests/presets/product-type-coverage.spec.ts` 中 `BUG-519` 相关断言红
- 绿：更正为写入 `productType` 并维持总字节数 `4724B <= 4736B` 预算内；同一命令 `npx vitest run tests/presets/product-type-coverage.spec.ts` 全绿
- 提交：commit 63ff7e62
