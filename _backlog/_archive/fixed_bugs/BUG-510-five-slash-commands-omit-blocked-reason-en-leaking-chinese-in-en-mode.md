---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-510：五个斜杠命令未接收 `blockedReasonEn`，英文模式下 `dataBlocked` 回执泄漏中文锁/故障原因

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 43c802c8

## 症状

宿主启动在 [index.ts:110-115](../../../packages/company-pack/src/index.ts#L110-L115) 已经算出 `blockedReasonEn` 并只传给了 `registerCultivation` 与 `registerClientDiagnostics`；第 204-220 行向 `/deliverables`、`/prd`、`/req`、`/delivery` 与 `/company-settings` 五个斜杠命令仅传了 `blockedReason` 而未传 `blockedReasonEn`（且五个命令的 `Options` 接口均未定义 `blockedReasonEn` 字段）。于是在英文界面且 `dataBlocked === true`（例如 `company-pack.lock` 被占、无工作区、`bundle.json` 损坏/不兼容）时，五个命令的错误回执全部退化为中英混杂原文（如 `Company data writes are paused (reason: writer lease 被占用：...); ...`）。

## 运行面

`host`（`packages/company-pack/src/index.ts` 及 `host/commands/{deliverables,prd,req,delivery,settings}-command.ts`）。

## 复现

```sh
grep -n "blockedReasonEn\|blockedCompanyTextPair" packages/company-pack/src/index.ts packages/company-pack/src/host/commands/*.ts
```

1. 核对 [index.ts:204-220](../../../packages/company-pack/src/index.ts#L204-L220)：五个命令仅 `{ blockedReason }`（第 114 行 `blockedFields` 未含 `blockedReasonEn`）。
2. 核对五个命令内部调用 `blockedCompanyTextPair(options.blockedReason, ...)` 均只传 3 个参数，缺第 4 参数 `options.blockedReasonEn`。

## 根因与证据

`blockedCompanyTextPair`（`blocked-text.ts`）本身已支持第 4 参数 `reasonEn`，且 `cultivation`/`client-diagnostics` 已接入；`BUG-326`/`BUG-338` 迁移时漏掉了 `blockedFields` 与这 5 个命令模块的选项接口及透传（`command-language.spec.ts` 测试这些命令时未传 `blockedReason`，从而漏检）。

## 失败类与同类排查

- 失败类：**同域双语参数透传漏五处兄弟命令**。
- 同类排查：宿主入口 `blockedFields` 仅此 5 个命令缺 `blockedReasonEn`。

## 修复方案与范围

- `blockedFields` 与 `/deliverables`、`/prd`、`/req`、`/delivery`、`/company-settings` 五个命令统一接收并向 `blockedCompanyTextPair` 传入 `blockedReasonEn`，并在 `command-language.spec.ts` 补 `dataBlocked + en` 断言。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/deliverable-path.ts`、`packages/company-pack/src/host/commands/delivery-command.ts`、`packages/company-pack/src/host/commands/prd-command.ts`、`packages/company-pack/src/host/commands/req-command.ts`、`packages/company-pack/src/host/commands/settings-command.ts`、`packages/company-pack/src/index.ts`
- 红：五个斜杠命令及 `ensureCompanyRoot` 未消费 `blockedReasonEn`/`lang` 导致英文下吐出中文报错；运行 `npx vitest run tests/host/commands/command-language.spec.ts tests/host/commands/settings-command.spec.ts` 中 `BUG-510` 相关断言红
- 绿：在全部命令与根路径检验贯通 `blockedReasonEn` 与 `lang` 双语回执；同一命令 `npx vitest run tests/host/commands/command-language.spec.ts tests/host/commands/settings-command.spec.ts` 全绿
- 提交：commit 43c802c8
