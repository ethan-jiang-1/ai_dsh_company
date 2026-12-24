---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1153：`parseCompanyIdentity` 换用严格原语后 `company:Acme` / 缩进键整份身份作废 → HQ 静默回退出厂词标

> 严重级别：P1（静默错误，品牌面）｜发现：2026-12-24｜状态：已修（d4d53950370681dff8ba7ceaa7c57aa070248c26）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 d4d53950）— PASS（blocker 0；首轮 3 blocker 修复于 d4d53950 复验全部清零）
>
> **留痕**：commit d4d53950370681dff8ba7ceaa7c57aa070248c26
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
纯逻辑 / 编解码 + client UI（[failure classes](../../../tests/failure-classes.md)）。同根：BUG-1151、BUG-1154、BUG-1155。与 BUG-1110（闭合围栏锚定）不同——本条是键 / 冒号形状。

## 修复方案与范围

实际落地（commit d4d53950370681dff8ba7ceaa7c57aa070248c26）：parseFrontmatterScalars 增 allowLooseKeys（上下文保护 + 严格 --- 信封回退）并同步 markdown-shape 公开包装签名，company-identity 启用后兼容无空格冒号与缩进键。


## 已修判定
`company:Acme` 与缩进键两种形状在 client 与 host 两侧给出一致且非空的 `company`（或两侧一致地判为未声明）。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/company-identity.ts`、`packages/company-pack/src/lib/docs/markdown-shape-core.ts`、`tests/client/ui/brand.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1153 的回归测试）运行 `pnpm exec vitest run tests/client/ui/brand.spec.ts` 实测非零退出（company:Acme 与缩进键 client 身份返回 null）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/client/ui/brand.spec.ts` 实测通过（brand.spec.ts 全绿（client 与 host 一致给出 company=Acme））
- 提交：commit d4d53950370681dff8ba7ceaa7c57aa070248c26
