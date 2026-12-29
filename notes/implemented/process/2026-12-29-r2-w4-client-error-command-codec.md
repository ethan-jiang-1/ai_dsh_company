# Agent Note: W4 续——`client-error` 命令载荷的对称编解码器

Status: implemented

> Owns: `packages/company-pack/src/lib/commands/client-error-codec.ts#encodeClientErrorPayload`
> Pin: `tests/lib/commands/client-error-codec.spec.ts`
> Supersedes: 无

## 问题

W4「单源 Command Codec」此前只做了 `/company-settings`。`/company-diagnostics client-error` 仍是 client 侧手拼 `encodeURIComponent(JSON.stringify(entry))`、host 侧手拆 `JSON.parse(decodeURIComponent(...))` + 五道字段校验（W4 余项「其余命令 Codec」）。

## 决定

新建 `src/lib/commands/client-error-codec.ts`：
- `ClientErrorPayload` / `ClientErrorKind` 类型；`CLIENT_ERROR_COMMAND_PREFIX`、`CLIENT_ERROR_PAYLOAD_MAX_CHARS=8000`。
- `encodeClientErrorPayload(payload)` → `client-error <uri-encoded JSON>`（解析的逆）。
- `decodeClientErrorPayload(rawInput)` → `{ok:true,payload}` 或 `{ok:false,code:'empty'|'too-long'|'malformed'|'not-object'|'missing-message'}`；未知 kind 回落 `error`；脱敏/截断仍留 host。
- client `index.ts` 的 error-ring relay 与 host `client-diagnostics.ts` 都改用 codec（host 的 5 段错误文案映射到 code）。
- 用 `isRecord` 守卫替代 `Record<string,unknown>` 强转；去掉后 `company-static-audit --prune-baselines` 收紧一处 surplus（srcRecordUnknown）。

## 备选方案

- **把 redact/截断也塞进 codec**：codec 是纯协议层；脱敏属 host 日志边界（保留在 host）。
- **只改 host 或只改 client**：不是单一事实源；两边一起换。

## 后果

- **买到**：`client-error` 载荷的编解码单源；encode→decode 往返测试（含特殊字符 / stack / href）；5 个错误码结构化。
- **付出**：新 60 行模块 + 3 个测试；host 的 `MAX_INPUT_CHARS` 常量挪到 codec；static-audit baseline 收紧。
- **未覆盖**：其它命令的 codec（W4 余项仍有）。

## 验证

- `tests/lib/commands/client-error-codec.spec.ts`（往返/错误码/回落）绿；`tests/host/commands/client-diagnostics.spec.ts` 11 绿；client lifecycle 13 绿；full `pnpm test` 全绿、verify/lint/typecheck 全绿。
