---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1155：`parseHeader` / `parsePrdHeader` 换原语后 `layer:PRD`（无空格）与缩进键从「通过」变「缺头」硬红

> 严重级别：P1（门禁误红 + 判据静默改变）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`/req check` 对 `layer:PRD`（冒号后无空格）报「缺 layer/definition 头」；`/prd check` 对 `definition:headings` 报「缺 definition 头或非法」；缩进键同样丢字段。旧实现两者都接受。严格 YAML 语义下新行为更正确，但对历史盘上形状是行为回归——已经写好的 MRD/PRD 会在下一次 `/req check` / `/prd check` 硬红，且错误文案指向「缺头」而非「键形状」，把人引向错误修法。

## 运行面
lib/docs（requirements-check / prd-check）

## 复现
```sh
node --import tsx/esm -e "
import { parsePrdHeader } from './packages/company-pack/src/lib/docs/prd-check.ts'
import { parseHeader } from './packages/company-pack/src/lib/docs/requirements-check.ts'
for (const t of ['---\nlayer: PRD\ndefinition: headings\n---\n', '---\nlayer:PRD\ndefinition:headings\n---\n', '---\n  layer: PRD\ndefinition: headings\n---\n']) {
  console.log('prd:', JSON.stringify(parsePrdHeader(t)), '| req:', JSON.stringify(parseHeader(t)))
}"
# 实测输出：
# prd: {"layer":"PRD","definition":"headings"} | req: {"layer":"PRD","definition":"headings"}
# prd: {} | req: {}
# prd: {"definition":"headings"} | req: {"definition":"headings"}
```

## 根因与证据
`packages/company-pack/src/lib/docs/requirements-check.ts:158-167` 与 `packages/company-pack/src/lib/docs/prd-check.ts:100-109` 现在都走 `parseFrontmatterScalars`（第 0 列锚定 + 冒号后强制空白），旧实现是 `/^(layer|definition):\s*(.*)$/.exec(line.trim())` 与 `/^([a-z-]+):\s*(.*)$/.exec(line.trim())`。同批 old/new 对拍里另有 6 组是「修对」（坏引号 / 块标量 / 转义），3 组是回归。

## 失败类与同类排查
纯逻辑 + 模型可见文本（回执文案变化）（[failure classes](../../tests/failure-classes.md)）。同根：BUG-1151 / BUG-1153 / BUG-1154。

## 修复方案与范围
把「键形状宽容度」写成显式契约并对历史盘给宽容读或迁移；错误文案区分「缺头」与「键形状不合法（缺空格 / 缩进）」。

## 已修判定
`layer:PRD` 与缩进键两类形状要么两侧一致接受、要么给出指向键形状的可执行错误文案，不再报「缺 layer/definition 头」。
