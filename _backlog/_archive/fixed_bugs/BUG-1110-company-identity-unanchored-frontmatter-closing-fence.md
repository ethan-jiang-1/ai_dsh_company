---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1110：parseCompanyIdentity frontmatter 闭合 --- 未锚定行尾，放行损坏围栏 ---corrupt

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c3cb03ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 c331d47e）— 修复全部 4 处 blocker（deliverables-catalog 结构化字段保留 # 注释剥离并将 problems 接入 host/ledger/catalog 告警、duty-owner-answer 转折连词切分保留跨逗号主谓、yaml-scalar 拒绝孤立代理项 0xD800..0xDFFF 并强化精确解码测试、markdown-shape-core 映射键要求 :[	 ]|$ 且零缩进列表仅跟空值键或列表项）及 NIT 后复验通过
>
> **留痕**：commit c3cb03ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`parseCompanyIdentity` 使用 `/^---\r?\n([\s\S]*?)\r?\n---/` 缺失 `(?:\r?\n|$)` 锚定，把 `---corrupt` 误作合法闭合行（`BUG-942` 在客户端的遗漏同类）。

## 运行面
client（contract）

## 复现
```sh
node --import tsx/esm -e "
import { parseCompanyIdentity } from './packages/company-pack/src/client/contract/company-identity.ts';
console.log(parseCompanyIdentity('---\ncompany: Acme\n---corrupt\n'));"
# 实测输出：{ company: 'Acme', productName: '', productType: '', timeZone: '' }（应为 null）
```

## 根因与证据
`packages/company-pack/src/client/contract/company-identity.ts:48`。

## 失败类与同类排查
双解析分裂 / 围栏未锚定（`BUG-942` 客户端同类，RE-31 Ch.02）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
复用共享 `scanDocumentDetailed` / `frontmatterEndOffset` 原语或将闭合分隔符锚定行尾。

## 已修判定
`---corrupt` / `----` 返回 `null`。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/company-identity.ts`
- 红：修复前 `pnpm exec vitest run tests/client/ui/brand.spec.ts` BUG-1110 parseCompanyIdentity 放行 ---corrupt 与 ---- 并回退 legacy
- 绿：修复后 `pnpm exec vitest run tests/client/ui/brand.spec.ts` 闭合围栏锚定 (?:\r?\n|$) 且以 --- 开头的损坏 frontmatter 直接返回 null
- 提交：commit c3cb03ef
