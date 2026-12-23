---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1069：dutyNeedsOwnerText 仍将同句逗号分隔的「否定 + 需要本人批准」整句跳过导致漏报

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c3cb03ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 c331d47e）— 修复全部 4 处 blocker（deliverables-catalog 结构化字段保留 # 注释剥离并将 problems 接入 host/ledger/catalog 告警、duty-owner-answer 转折连词切分保留跨逗号主谓、yaml-scalar 拒绝孤立代理项 0xD800..0xDFFF 并强化精确解码测试、markdown-shape-core 映射键要求 :[	 ]|$ 且零缩进列表仅跟空值键或列表项）及 NIT 后复验通过
>
> **留痕**：commit c3cb03ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
B10（`e56d8e91` / `BUG-1043`）仅按 `[。\n；;]+` 分句，导致 `无需本人签核，但需要本人批准` 整句命中否定正则并 `continue`，错误返回 `false`，漏掉真实Owner 升级需求。

## 运行面
lib（company / duty-owner-answer）

## 复现
```sh
node --import tsx/esm -e "
import { dutyNeedsOwnerText } from './packages/company-pack/src/lib/company/duty-owner-answer.ts';
console.log(dutyNeedsOwnerText('无需本人签核，但需要本人批准'));"
# 实测输出：false（应为 true）
```

## 根因与证据
`packages/company-pack/src/lib/company/duty-owner-answer.ts:59-61` 分句分隔符缺少逗号，但内部正则假设逗号为子句边界。

## 失败类与同类排查
`BUG-1043` 不完整修复（RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
将逗号（`[，,]`）与转折连词（如 `但`/`但是`/`不过`）纳入子句切分或改写肯定/否定判定顺序。

## 已修判定
`无需本人签核，但需要本人批准` 返回 `true`，纯否定句 `无需本人签核，已完成` 仍返回 `false`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/duty-owner-answer.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/company/duty-owner-answer.spec.ts` BUG-1069 逗号分隔的「无需本人签核，但需要本人批准」被误判 false
- 绿：修复后 `pnpm exec vitest run tests/lib/company/duty-owner-answer.spec.ts` 按句与转折连词切分并仅剥离被否定前缀分句，保留跨逗号主谓连接
- 提交：commit c3cb03ef
