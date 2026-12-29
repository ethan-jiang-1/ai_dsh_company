# Agent Note: /company-settings 对称类型化命令编解码器（src/lib）

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/lib/commands/company-settings-codec.ts#encodeSettingsCommand`
> Pin: `tests/lib/commands/company-settings-codec.spec.ts`
> Supersedes: 无

## 问题

`/company-settings` 的参数串是 client 手拼、host 手解的双份代码：散落 BUG-1240（`auto` 哨兵）与 2026-12-28 引号修复；`src/lib` 没有一处对称的 typed 编解码（W4「Command Codec」切片）。

## 决定

新建 `src/lib/commands/company-settings-codec.ts`：`SettingsCommand` typed 联合（show/reset/pulse/set），`encodeSettingsCommand(command)` ↔ `decodeSettingsCommand(raw)` 为逆；需要 JSON 字符串编码的字面值（`""` / `auto` / 首尾引号 / 首尾空白）由 encode 决定，decode 在 JSON 解码后仍拒绝 `\r\n\0`（不绕过 BUG-1051）。host `parseSettingsCommand` 改为薄wrapper 调 decode；client `startup-handlers` 用 `encodeSettingsCommand({kind:'set'|'reset'})` 代替模板字符串拼接。

## 备选方案

- **留在 host 的 `parseSettingsCommand` 上加 encode**：不是 `src/lib` 对称 Seam，client 仍 import host；不选。
- **一个通用 command codec 覆盖所有斜杠命令**：改动面大，本轮先把出问题的这条命令做成样本；其余命令后续按同形接入。

## 后果

- **买到**：命令行编解码单一实现 + 往返属性测试（200 随机值 + 显式字面值矩阵）；host/client 再无第二份引号逻辑。
- **付出**：`ParsedSettingsCommand` 类型 move 到 lib（host 再导出，兼容 import）；多一层模块。
- **未覆盖**：其他斜杠命令仍各自手拼；无真浏览器往返测试。

## 验证

- `tests/lib/commands/company-settings-codec.spec.ts`：encode→decode 往返（所有字段×字面值矩阵）、随机属性、控制字符 fail-closed。
- `tests/host/commands/settings-command.spec.ts` + `tests/client/startup/startup-handlers.spec.ts`：既有解析/客户端断言仍绿。
- `pnpm verify` / `pnpm lint` / `pnpm typecheck` 全绿。

相关：W4 [company-settings 引号往返](2026-12-28-r2-w4-company-settings-quote-roundtrip.md)。
