# Agent Note: /company-settings 的引号字面值改 JSON 字符串编码（对称往返）

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/host/commands/settings-command.ts#parseSettingsCommand`
> Pin: `tests/host/commands/settings-command.spec.ts`
> Supersedes: 无

## 问题

`/company-settings set wiki` 的 host 解析无条件剥掉值首尾双引号（BUG-1240 为字面 `auto` 引入的 quoted 协议），client 只对字面 `auto` 包引号——`"auto"` 这样的值（或任何带首尾引号/空白的字面量）会丢引号，往返有损。

## 决定

client 对会被 host 误读的值（`auto` / 首尾引号 / 首尾空白）统一 `JSON.stringify(value)` 编码（`auto` 字面仍得到 `"auto"`，兼容 BUG-1240 用例）；host 对 `"..."` 值用 `JSON.parse` 且只接受 string 结果（未知形状保留原串）；裸 `auto` 仍是清空哨兵。

## 备选方案

- **只把 `"auto"` 特判**：其他引号字面值仍被剥；不选。
- **另起类型化 Command Codec（W4 大工程）**：本轮只做这个活缺陷的对称修复；Codec 仍在 W4 计划。

## 后果

- **买到**：`"auto"`、` a `、`a"b` 等字面值往返保真；旧 `auto` 哨兵与 BUG-1240 行为不变。
- **付出**：wire 格式新增 JSON 字符串编码约定（文档说明在各函数注释）。
- **未覆盖**：W4 的 type-safe Command Codec 与属性测试全套未做。

## 验证

- `tests/host/commands/settings-command.spec.ts`：JSON 编码字面值往返（含 `"auto"`/带空白/带引号）、裸值不变、坏 JSON 保留原串。
- `tests/client/startup/startup-handlers.spec.ts`：`"auto"` 字面量按 JSON 编码发给 host。
- `pnpm verify` / `pnpm typecheck` 全绿。

相关：W4 [company-hq scope epoch ABA](2026-12-28-r2-w4-company-hq-scope-epoch-aba.md)。

相关：W4 [company-settings typed codec](2026-12-28-r2-w4-company-settings-codec.md)。
