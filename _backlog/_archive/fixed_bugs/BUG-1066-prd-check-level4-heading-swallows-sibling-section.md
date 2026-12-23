---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1066：prd-check.ts 放宽 REQ-### 为 #{2,4} 后未同步放宽块终止正则 #{1,3} 导致吞节

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c3cb03ef）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 c331d47e）— 修复全部 4 处 blocker（deliverables-catalog 结构化字段保留 # 注释剥离并将 problems 接入 host/ledger/catalog 告警、duty-owner-answer 转折连词切分保留跨逗号主谓、yaml-scalar 拒绝孤立代理项 0xD800..0xDFFF 并强化精确解码测试、markdown-shape-core 映射键要求 :[	 ]|$ 且零缩进列表仅跟空值键或列表项）及 NIT 后复验通过
>
> **留痕**：commit c3cb03ef
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
B10（`e56d8e91`）把 `PRD_SECTION_HEADING` 改为 `#{2,4}`，却遗漏第 426 行终止正则 `/^[ ]{0,3}#{1,3}\s+/`。遇到 `#### REQ-001` 后跟同级 `#### Notes` 非 REQ 小节时，不会 `flush()`，整段 `#### Notes` 被吞入 `REQ-001.body`。

## 运行面
lib（docs / prd-check）

## 复现
```sh
node --import tsx/esm -e "
import { prdRequirementBlocks } from './packages/company-pack/src/lib/docs/prd-check.ts';
const prd = '#### REQ-001 Title\n- type: functional\n- priority: P1\n- status: draft\n\n#### Notes\n- priority: P2\n- status: accepted';
console.log('blocks:', prdRequirementBlocks(prd).length, 'bodyLines:', prdRequirementBlocks(prd)[0]?.body.length);"
# 实测输出：blocks: 1 bodyLines: 7（#### Notes 被吞入 REQ-001）
```

## 根因与证据
`packages/company-pack/src/lib/docs/prd-check.ts:309` 改为 `#{2,4}`，但 `:426` 仍为 `#{1,3}`。

## 失败类与同类排查
修复回归（B10 同文件漏改，RE-31 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
将 `:426` 块终止正则同步放宽为 `#{1,4}`（或匹配 `level <= currentLevel`），并更新过时注释。

## 已修判定
复现样例中 `REQ-001.body` 不包含 `#### Notes` 及其后字段。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/prd-check.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/docs/prd-check.spec.ts` BUG-1066 prdRequirementBlocks 块终止正则仍为 #{1,3} 导致 #### Notes 被吞入
- 绿：修复后 `pnpm exec vitest run tests/lib/docs/prd-check.spec.ts` 块终止正则同步放宽为 #{1,4}
- 提交：commit c3cb03ef
