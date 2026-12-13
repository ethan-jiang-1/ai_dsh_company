---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-715：工具回执不随公司语言：`cultivation_propose` 恒中文、`quality_loop_verdict_hash` 的 `language` 是死参数、`subagent-retry` 诊断恒中文

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

产品合同（`index.ts:120`「工具描述/回执随公司语言（BUG-367）」）在三个工具上失效：

1. `cultivation_propose` 在 `lang=en` 下 6/6 路径回执全中文：成功 `已记录培养提案 …`；错误 `提案需要公司角色会话上下文` / `纠正只指向自己的角色` / `目标角色 cto 不在名册` / `期望行为最多 500 个字符` / `正文不能为空`。
2. `quality_loop_verdict_hash` 的 `language` option 只声明不使用；zh 公司里回执全英文（`Forbidden: …`、`Company data writes are paused …`），且注册是一次性的，切语言不重注册。
3. `subagent-retry` 的 `diagnostic` 同样恒中文且无语言通道。

## 运行面

host 工具注册（`cultivation.ts`、`verdict-hash-tool.ts`、`subagent-retry.ts`）+ 公司语言状态。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/i18n-hunt/m2-tools.ts
```

关键输出：en 下 propose note 全中文；zh 下 verdict hash 的 `Forbidden`/`paused` 全英文；`language` 参数未被读取。

## 根因与证据

1. `cultivation.ts:1292` 注册 propose；note 在 `:1339/1350/1353/1356/1359/1364/1366/1380/1400` 直接中文字面量；`tests/host/index/cultivation-propose-guards.spec.ts:104` 把中文钉住。
2. `verdict-hash-tool.ts:25` 声明 `language`，函数体从不读，`:201` 一次性注册（未走 `registerLocalizedRegistration`，对照 `signoff-tool.ts:96`）。
3. `subagent-retry.ts:233/276/285-287` 的 diagnostic 中文字面量。
4. `blockedCompanyTextPair` 的 en 兜底会塞中文 reason（生产路径不可达，不单列）。

## 失败类与同类排查

- **失败类**：#5 模型可见文本；#10 注册生命周期（语言热切换）。
- **同类排查**：`request_signoff` 已按语言取文案并重注册；`prd-gate` 无语言通道（BUG-714）；`revoke-journal` 有 P2 混语。

## 修复方案与范围

- **改动面**：三个工具统一接 `CompanyLanguageState`（或在语言切换时 `registerLocalizedRegistration` 重注册）；propose/retry 的 note 走 `t(zh,en)`；verdict hash 要么真本地化，要么删掉死 option 并在合同写明工具面仅英文。
- **不改面**：工具判据/落盘语义；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 工具回执语言合同破坏（en/zh 均可见）。

## 已修判定

- en 公司里 propose/retry/verdict-hash 回执全英文，zh 全中文；切换语言后新回执跟随；spec 不再把中文钉成唯一期望。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/verdict-hash-tool.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/host/delegation/subagent-retry.ts`
- 红：让 verdict 工具不读 language → en 回执混中文断言红 → `pnpm test tests/host/contract/tool-pipeline-testkit.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/contract/tool-pipeline-testkit.spec.ts` 全绿
- 提交：commit 6ed9fa81
