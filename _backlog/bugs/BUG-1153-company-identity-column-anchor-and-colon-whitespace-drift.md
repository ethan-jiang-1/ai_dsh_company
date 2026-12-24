---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1153：`parseCompanyIdentity` 换用严格原语后 `company:Acme` / 缩进键整份身份作废 → HQ 静默回退出厂词标

> 严重级别：P1（静默错误，品牌面）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
L1 把 `parseCompanyIdentity` 的手写正则换成 `parseFrontmatterScalars`。新原语的正则锚第 0 列且冒号后必须有空白，旧实现 `line.trim()` + `\s*` 两者都放宽。`company:Acme`（无空格）与缩进键现在让整份身份返回 `null`（client）或丢掉 `company` 字段（host），HQ 品牌面静默回退到出厂词标。

## 运行面
client/contract（company-identity）＋ lib/docs（markdown-shape-core）＋ lib/company（charter-docs）

## 复现
```sh
node --import tsx/esm -e "
import { parseCompanyIdentity } from './packages/company-pack/src/client/contract/company-identity.ts'
import { parseCompanyCharter } from './packages/company-pack/src/lib/company/charter-docs.ts'
const noSpace = '---\ncompany:Acme\nproductType: business-software\n---\n'
console.log('client =', JSON.stringify(parseCompanyIdentity(noSpace)))
console.log('host   =', JSON.stringify(parseCompanyCharter(noSpace)))"
# 实测输出：
# client = null
# host   = {"company":"","productName":"","productType":"business-software","timeZone":"","isSample":false}
```

## 根因与证据
`packages/company-pack/src/client/contract/company-identity.ts:48-56` 调 `parseFrontmatterScalars(trimmed, { strictScalar: true })`，`parsed.invalid` 即 `return null`；`packages/company-pack/src/lib/docs/markdown-shape-core.ts:110` 的正则 `/^([A-Za-z][\w-]*):(?:[ \t]+(.*)|[ \t]*)$/` 不 trim 行、冒号后强制空白。旧实现（`dff9c88e`）是 `/^([A-Za-z][\w-]*):\s*(.*)$/.exec(line.trim())`。

## 失败类与同类排查
纯逻辑 / 编解码 + client UI（[failure classes](../../tests/failure-classes.md)）。同根：BUG-1151、BUG-1154、BUG-1155。与 BUG-1110（闭合围栏锚定）不同——本条是键 / 冒号形状。

## 修复方案与范围
统一原语前对每个 consumer 做 old/new 特征化对拍；把「是否 trim 行 / 冒号后是否必须空白」写成显式契约（YAML 严格 vs 历史盘宽容），并对历史盘形状给迁移或宽容读。

## 已修判定
`company:Acme` 与缩进键两种形状在 client 与 host 两侧给出一致且非空的 `company`（或两侧一致地判为未声明）。
