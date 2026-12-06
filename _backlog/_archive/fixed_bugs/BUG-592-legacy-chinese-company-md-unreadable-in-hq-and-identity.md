---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-592：旧版中文键 `.dsh-company/kb/company.md` 无法解析，导致 HQ 误报「暂未读到公司底牌文件」且 Day 0 建账引导失效

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（`charter-docs` 与 `company-identity` 兼容旧版无 frontmatter 中文键 `company.md`）

## 症状

在真实升级公司盘（含本仓 `company-workspace/.dsh-company/kb/company.md`）上，文件完整存在且 `/api/workspaceFiles/read` 返回 `200 OK`（462 bytes），内容为旧版无 YAML `---` 前置头的中文键格式：
```markdown
# 公司身份（部署配置——出厂样例）

公司名: 梦之队（样例）
产品名: DSH 梦之队
样例: true
```
然而界面呈现全面失效：
1. HQ「底牌与规矩」卡片误报 **`暂未读到公司底牌文件（.dsh-company/kb/company.md）。`**；
2. HQ「今日早报」与右栏「今日案头」完全读不到 `样例: true`（`isSample: true`），Day 0 建账引导横幅从未出现；
3. `CompanyIdentity` 仓读盘作废回退为空，自定义公司名与产品名无法生效。

## 运行面

`packages/company-pack/src/lib/company/charter-docs.ts`（`parseCompanyCharter`）、`packages/company-pack/src/client/data/company-identity.ts`（`parseCompanyIdentity`）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/lib/company/charter-docs.spec.ts tests/client/data/company-identity.spec.ts
```

并在真浏览器打开 HQ「底牌与规矩」与「今日早报」（截图 `11-hq-tab-2.png`、`10-hq-briefing-1440.png`），亲见 `200 OK` 读回 `company.md` 后页面仍显示「暂未读到公司底牌文件」。

## 根因与证据

`charter-docs.ts:52` 与 `company-identity.ts:46` 均硬性要求文件以 `^---\r?\n...\r?\n---` YAML frontmatter 开头且只认英文键（`company`/`productName`/`productType`/`timeZone`/`sample`），直接丢弃旧版无 frontmatter 的中文键行（`公司名:`、`产品名:`、`产品类型:`、`时区:`、`样例:`，及全角冒号 `：`）。

## 失败类与同类排查

- 失败类：#9 client UI / 旧盘数据向后兼容契约（同 `BUG-568` 旧盘中文键 `meta.md` 一类，`tests/failure-classes.md`）。
- 同类排查：搜索 `parseCompanyIdentity` / `parseCompanyCharter` / `company.md` 全仓消费点，让 `parseCompanyCharter` 与 `parseCompanyIdentity` 共享同一套中英文键归一逻辑（仍严守 `BUG-368` 坏引号拒收规则），同时保留对无有效字段垃圾文本返回 `null` 的 fail-closed 边界。

## 修复方案与范围

- 在 `src/lib/company/charter-docs.ts` 中将 `parseCompanyCharter` 扩展为：优先解析 YAML frontmatter，若无 frontmatter 则扫描正文非引用/非标题/非代码围栏的顶格 `Key: Value`（支持半角 `:` 与全角 `：`），统一映射英文键与旧版中文别名（`公司名`→`company`、`产品名`→`productName`、`产品类型`→`productType`、`时区`→`timeZone`、`样例`→`sample`），并沿用 `yamlScalarOrProblem` 拦截坏引号；
- 在 `src/client/data/company-identity.ts` 让 `parseCompanyIdentity` 复用同一套中英文键归一与无 frontmatter 旧盘回退（仍要求有效 `company` 且坏引号返回 `null`）；
- 补充 `BUG-592` 单测覆盖旧版中文键、全角冒号、英文 frontmatter、坏引号拒收与空文本拒收（先红后绿）。

## 已修判定

- 新增 `BUG-592` 回归用例验证真实旧版 `company-workspace/.dsh-company/kb/company.md` 格式同时被 `parseCompanyCharter` 与 `parseCompanyIdentity` 正确解析出 `company`/`productName`/`isSample: true`（坏引号仍返 `null`）；先红后绿；
- `pnpm exec vitest run tests/lib/company/charter-docs.spec.ts tests/client/data/company-identity.spec.ts` 全绿；真浏览器打开 HQ「底牌与规矩」正常展示公司底牌、「今日早报」与「今日案头」展示 Day 0 软提示。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/charter-docs.ts`、`packages/company-pack/src/client/data/company-identity.ts`、`tests/lib/company/charter-docs.spec.ts`、`tests/client/ui/brand.spec.ts`
- 红：改前实跑 `npx vitest run tests/lib/company/charter-docs.spec.ts tests/client/ui/brand.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts` → 4 failed（`BUG-592`：旧版中文键无 `---` 的 `company.md` 解析出空字段，HQ 报未读到底牌且 `isSample` 恒为 `false`）
- 绿：新增共享 `parseLegacyCharterFields`（严格 `isLegacySampleToken` + first-wins + `.trimStart()`）后复跑 `npx vitest run tests/lib/company/charter-docs.spec.ts tests/client/ui/brand.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts` → 24/24 PASS；真浏览器 HQ 实测正常显示样例底牌与 Day 0 引导
- 提交：commit b0114c90
