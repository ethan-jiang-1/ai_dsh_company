---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1154：同一份 `company.md`，client（`strictScalar`）与 host（宽松）结论相反

> 严重级别：P1（双消费者结论分裂）｜发现：2026-12-24｜状态：已修（d4d53950370681dff8ba7ceaa7c57aa070248c26）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 d4d53950）— PASS（blocker 0；首轮 3 blocker 修复于 d4d53950 复验全部清零）
>
> **留痕**：commit d4d53950370681dff8ba7ceaa7c57aa070248c26
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
双消费者结论分裂（[failure classes](../../../tests/failure-classes.md)）。同族：BUG-1140 / BUG-1142（tools 孪生实现分裂）、BUG-1153（同原语严格化漂移）。

## 修复方案与范围

实际落地（commit d4d53950370681dff8ba7ceaa7c57aa070248c26）：parseCompanyCharter 与 parseCompanyIdentity 统一 { allowLooseKeys: true, strictScalar: true }，parsed.unclosed || parsed.invalid 均前置返回 null（先于 present/legacy 分支）；两者均不在 frontmatter 分支混正文 legacy，统一结论且守住 BUG-368。


## 已修判定
坏引号 / 坏转义 / 尾随文本三类输入下 `parseCompanyIdentity` 与 `parseCompanyCharter` 的「是否拒绝」与「保留哪些字段」一致。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/company-identity.ts`、`packages/company-pack/src/lib/company/charter-docs.ts`、`tests/client/ui/brand.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1154 的回归测试）运行 `pnpm exec vitest run tests/client/ui/brand.spec.ts` 实测非零退出（同一份坏引号 company.md client null 而 host 保留部分字段（结论相反））
- 绿：修复后运行同一条 `pnpm exec vitest run tests/client/ui/brand.spec.ts` 实测通过（brand.spec.ts 全绿（坏引号两侧同为 null，BUG-368 品牌保护保留））
- 提交：commit d4d53950370681dff8ba7ceaa7c57aa070248c26
