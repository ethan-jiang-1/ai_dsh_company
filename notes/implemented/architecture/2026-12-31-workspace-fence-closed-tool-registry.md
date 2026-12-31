# Agent Note: 公司围栏的工具能力分类必须闭合，未登记工具 fail-closed

Status: implemented

> Owns: `packages/company-pack/src/host/fs/workspace-fence-rules.ts#isFenceClassifiedTool`
> Pin: `tests/host/fs/workspace-fence-rules.spec.ts`
> Supersedes: 无

## 问题

workspace fence 只硬编码 `FENCED_TOOL_KEYS` 内的文件工具；不在清单里的工具在 `fenceVerdict` 里因没有显式路径而直接放行。官方 optional `lsp` 带必填 `file_path`，`tool-terminal` 带 shell 能力，都不在这张表里：一次窄改动把它们挂进 preset，就会绕过“公司角色只能访问本工作区”的语义边界。继续逐个补工具名只是把下一个漏项推后。

## 决定

把工具访问分类改成闭合集合：`FENCED_TOOL_KEYS`（含 apply_patch / present / Playwright 特例）列出能触达文件的工具，`KNOWN_NO_FILE_TOOL_NAMES` 列出已证明无文件/shell 权限的工具；两者之外的公司会话工具调用一律拒绝。未登记时报错点名工具与需要更新的注册表，不再默认放行。新增的 preset 工具面测试要求所有实际可挂载工具与 host tools 都能被分类。

## 备选方案

- 给 `lsp`、`terminal_*` 各加一条特例：下个 optional 工具仍会漏；分类表必须成为单一入口。
- 只检查参数里是否出现 `path`/`file_path`：`terminal_send` 用文本命令，没有 path 参数；仍能绕过。
- 只在文档里要求不要挂未登记工具：这是确定性边界，文档不代替代码判决。

## 后果

公司会话里未登记的官方工具默认被拒，需要显式判定它是文件/执行工具还是无文件权限工具后才能使用；默认 preset 不挂 `lsp`/`terminal_*`，行为不变。`vendor/dsh` 零改动。分类表更新是新增工具挂载的一部分，旧工具不再需要逐个补 if。

## 验证

- `tests/host/fs/workspace-fence-rules.spec.ts`：未登记工具（含 `lsp`、`terminal_send`、未来 path 工具）从放行改为拒绝；已登记非文件工具仍放行。
- `tests/presets/tool-surface-consistency.spec.ts`：所有当前可挂载工具与 host tools 必须有分类。
- `checks/run-gates.ts` 的 `pnpm verify` 与 `pnpm test:checks` 覆盖静态分类和回归。
