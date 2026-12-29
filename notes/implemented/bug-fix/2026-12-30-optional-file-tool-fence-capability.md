# Agent Note: 可选 str_replace_editor 纳入公司文件围栏

Status: implemented

> Owns: `packages/company-pack/src/host/fs/workspace-fence-rules.ts#isMutatingToolCall`
> Pin: `tests/host/fs/workspace-fence.spec.ts`
> Supersedes: 无

## 问题

公司会话的读写围栏按工具名枚举文件工具。DSH 官方 optional `str_replace_editor` 不在表内，且它有 `path` 与写命令；只要部署启用该工具，`write` 的越界、host-owned 与 `final.md` 归属检查就全部绕过。该工具的 `view` 又是只读命令，不能把它整体当成写工具。

## 决定

把 `str_replace_editor` 加入 `FENCED_TOOL_KEYS`（`path`），并在 `isMutatingToolCall` 中按 `command` 区分：`view` 只读，其余命令（含缺失 command）按写工具 fail-closed。围栏与 compliance guard 继续共用同一路径提取；session pulse 也复用该判定，避免再维护第三份工具清单。回归覆盖 `view` 越界读、create 越界写、host-owned 写、界内正常读写与 CMO 写 `final.md`。

## 备选方案

- 只在 prompt 里要求角色不要启用编辑器：不能阻止模型/部署组合直接启用，且是确定性边界。
- 把 `str_replace_editor` 一律当写工具：会错误拒绝 `view` 的界内只读与白名单读。
- 给每个新工具各加一条 if：会重复本次漏项；本次统一路径提取与 mutation 判定。

## 后果

启用 optional 编辑器的公司会话仍有围栏：`view` 只读，写命令锁在工作区并受 host-owned/交付物归属检查。未启用时默认 preset 行为不变；`vendor/dsh` 零改动。

## 验证

- `tests/host/fs/workspace-fence-rules.spec.ts`：`str_replace_editor` 的只读/写入分类、越界与 host-owned 断言。
- `tests/host/fs/workspace-fence.spec.ts`：真 ToolRuntime 接线面的 view/create 用例。
- `tests/host/delegation/compliance-guards.spec.ts`：CMO 用该编辑器写 `final.md` 被拒、CEO 放行。
