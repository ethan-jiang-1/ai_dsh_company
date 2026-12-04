---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-511：`/company-settings` 英文写失败泄漏中文、将 `unsafe` 误报为损坏，且 `set wiki <path>` 占位符回执撒谎

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 43c802c8

## 症状

[settings-command.ts](../../../packages/company-pack/src/host/commands/settings-command.ts#L131-L225) 存在三处行为与文案错位：
1. **英文写失败漏中文**：运行期丢失写锁（`blockCompanyWrites`）或遭遇 `UnsafeCompanyPathError`（如 `startup.json` 被目录占用）时，命令调用 `writeStartupSettings` 未传 `lang`，且第 172、206 行直接插值中文 `(error as Error).message`（未用 `messageEn`），英文模式输出 `Writing startup.json failed: 公司数据已停写：...` / `公司盘文件被目录占用：...`。
2. **`unsafe` 状态误报为 `corrupt`**：第 147-150 行在 `show` 输出只判 `problem === 'unsupported' ? ... : '损坏'`，当 `readStartupSettingsState` 返回 `problem === 'unsafe'`（文件是 symlink/目录/不可读）时向用户谎报 `当前配置损坏`。
3. **占位符 `<path>` 写盘置 `null` 却汇报已写入 `<path>`**：第 204 行将 `JSON.stringify(next)` 送入 `parseStartupSettings`，其 `cleanScalar('<path>')` 把 `<...>` 转成 `null`（`auto`）；但第 212 行校验、第 222 行成功回执却直接读取未清洗的 `parsed.value`，明明写入了 `wiki: null`，却回复用户 `已设定 wiki = <path>`。

## 运行面

`host`（`packages/company-pack/src/host/commands/settings-command.ts`）。

## 复现

```sh
sed -n '145,225p' packages/company-pack/src/host/commands/settings-command.ts
```

1. 对任意已有工作区运行 `/company-settings set wiki <my-wiki>`：`startup.json` 实际落盘 `"wiki": null`，命令却回执 `Set wiki = <my-wiki>`。
2. 将 `.dsh-company/startup.json` 改为符号链接或目录后跑 `/company-settings` 或 `reset`：前者误报 `当前配置损坏` 并提示重设可覆盖，后者在英文模式下抛出含纯中文 `公司盘文件被目录占用` 的错误。

## 根因与证据

- [settings-command.ts:147-150](../../../packages/company-pack/src/host/commands/settings-command.ts#L147-L150) 仅二元区分 `'unsupported'` 与其余异常。
- [settings-command.ts:172, 206](../../../packages/company-pack/src/host/commands/settings-command.ts#L172) 未消费 `CompanyWriteBlockedError.messageEn` / `UnsafeCompanyPathError` 双语信息。
- [settings-command.ts:204-224](../../../packages/company-pack/src/host/commands/settings-command.ts#L204-L224) 对用户输入直接跑校验与回显，实际写盘又经过一次 `parseStartupSettings` 静默清洗成 `null`。

## 失败类与同类排查

- 失败类：**回执文本与实际写盘序列化值分叉 + 错误三态折叠 + 双语异常未透传**。
- 同类排查：`settings-command.spec.ts:249-257` 仅在 `zh` 下测失败信息而漏检英文报错、`unsafe` 状态及 `<placeholder>` 清洗差异。

## 修复方案与范围

- `writeStartupSettings` / 错误格式化接入 `lang` 与 `messageEn`；`show` 分支显式区分 `problem === 'unsafe'`（拒绝掩盖符号链接/目录占坑）；`set wiki` 在入口拒绝或规范清洗占位符并保证回执与落盘值严格一致。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/settings-command.ts`、`packages/company-pack/src/host/startup/startup-store.ts`
- 红：`/company-settings` 英文写败吐中文、symlink `unsafe` 误报损坏，`<path>` 占位仍汇报写入成功；运行 `npx vitest run tests/host/commands/settings-command.spec.ts` 中 `BUG-511` 相关断言红
- 绿：区分 `unsafe` 状态文案、修正双语报错并对 `<path>` 占位参数拒绝执行；同一命令 `npx vitest run tests/host/commands/settings-command.spec.ts` 全绿
- 提交：commit 43c802c8
