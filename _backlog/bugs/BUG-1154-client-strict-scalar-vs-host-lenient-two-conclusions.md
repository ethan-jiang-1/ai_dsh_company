---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1154：同一份 `company.md`，client（`strictScalar`）与 host（宽松）结论相反

> 严重级别：P1（双消费者结论分裂）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`parseCompanyIdentity` 传 `{ strictScalar: true }`（坏引号 → `invalid` → 整份 `null`），`parseCompanyCharter` 不传（坏引号字段静默丢弃、其余字段照常返回）。同一文件、同一原语、两种结论：client 面板回退出厂词标，host 侧照常拿到公司名——违反本仓「两个消费者对同一份文档不允许有两种结论」的不变量。`strictScalar` 在 src 内只有 client 一个 caller，host 侧的 `invalid` 分支是死代码。

## 运行面
lib/company（charter-docs）× client/contract（company-identity）

## 复现
```sh
node --import tsx/esm -e "
import { parseCompanyIdentity } from './packages/company-pack/src/client/contract/company-identity.ts'
import { parseCompanyCharter } from './packages/company-pack/src/lib/company/charter-docs.ts'
const badQuote = '---\ncompany: Acme\nproductType: \"unclosed\n---\n'
console.log('client =', JSON.stringify(parseCompanyIdentity(badQuote)))
console.log('host   =', JSON.stringify(parseCompanyCharter(badQuote)))"
# 实测输出：
# client = null
# host   = {"company":"Acme","productName":"","productType":"","timeZone":"","isSample":false}
```

## 根因与证据
`packages/company-pack/src/client/contract/company-identity.ts:48`（`{ strictScalar: true }`）+ `:52`（`if (parsed.invalid) return null`）vs `packages/company-pack/src/lib/company/charter-docs.ts:127`（`parseFrontmatterScalars(trimmed)`，无 strictScalar）+ `:129-138`（逐字段丢弃坏值）。`rg strictScalar` 在 src 内只命中 client 两处。

## 失败类与同类排查
双消费者结论分裂（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1140 / BUG-1142（tools 孪生实现分裂）、BUG-1153（同原语严格化漂移）。

## 修复方案与范围
两侧统一 `strictScalar` 口径（或把「坏字段 = 整份拒绝 / 逐字段丢弃」写成契约并让两侧同判）；补一条「同一 `company.md` 两侧结论一致」的差分 spec。

## 已修判定
坏引号 / 坏转义 / 尾随文本三类输入下 `parseCompanyIdentity` 与 `parseCompanyCharter` 的「是否拒绝」与「保留哪些字段」一致。
