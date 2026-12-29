# Agent Note: workspace fence 对人/机所有目录的拒绝文案指向实际命中目录

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/host/fs/workspace-fence-rules.ts#hostOwnedWorkspaceWrite`
> Pin: `tests/host/fs/workspace-fence-rules.spec.ts`
> Supersedes: 无

## 问题

`HOST_OWNED_WRITE_DIRS` 含 4 个目录（overrides / cultivation records / records-archive / signoffs），但拒绝文案硬编码 `.dsh-company/overrides/`——写 `cultivation/records` 或 `signoffs` 被拒时，模型被指向错误目录（研究记录 L392-394 活缺陷）。

## 决定

`hostOwnedWorkspaceWrite` 用 `find` 取到实际命中的目录；overrides 保留原 human-owned 文案；其余目录的拒绝文案写该目录自身（`is host-owned: <dir>/ is maintained by the host`）。

## 备选方案

- **保留旧文案**：误导模型去找 overrides，不改；不选。
- **一律写「受保护目录」**：不给模型下一步线索；写实际目录更可行动。

## 后果

- **买到**：写 records/signoffs 被拒时报出正确目录。
- **付出**：无结构变化；只改文案。
- **未覆盖**：W4 其余（Command Codec、ABA、三引擎）未做。

## 验证

- `tests/host/fs/workspace-fence-rules.spec.ts`：records 拒绝文案含 `host-owned` 且不含 overrides；signoffs 拒绝文案不含 overrides；overrides 仍 human-owned。
- `pnpm verify` / `pnpm typecheck` 全绿。

相关：W4 [company-settings 引号往返](2026-12-28-r2-w4-company-settings-quote-roundtrip.md)。
