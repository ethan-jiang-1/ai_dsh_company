---
status: 已修
severity: P0
opened: 2026-12-18
---

# BUG-755：工作区围栏对 `~` 与 glob/grep 缺 `path` fail-open：可读真实 HOME 或绕过 cwd 边界

> 严重级别：P0（阻断）｜发现：2026-12-18｜状态：已修｜授权：用户 2026-12-18（RFC 批准 S0 全批）｜审查：agent（独立盲审）— s0-blind-review：B1/B2 cleared；B3 旧 owner Note 更新并互链后无剩余 blocker（2026-12-18）
>
> **留痕**：commit 634c3c0a

## 症状

公司会话的同步 `tools.guard()` 围栏在两处放行：

1. 模型给 `read` / `write` / `glob` / `grep` 传以 `~` 开头的路径（如 `~/.ssh/id_ed25519`）时，判据把它当工作区内相对路径放行；DSH `fs-local` 随后把 `~` 展开成真实 `$HOME`，读到工作区外文件。
2. 模型调用 `glob` / `grep` 且省略 `path`（或传空 `path`）时，`fencedPathsOf` 返回空数组，判据直接 allow；即使当前工作目录已被 `working_directory` 移到公司盘外，也仍可搜索目录内容。

影响面：所有公司角色与 support 角色的读/写工具面；属 P0 隐私边界绕过。只影响 `~` 展开与缺省 path 的路径类工具，非公司会话不受影响。

## 运行面

host/fs：`workspace-fence-rules.ts` 的 `fenceVerdict` / `fencedPathsOf`，接线面是 `workspace-fence.ts` 的同步 `tools.guard()`。实测红测为 `tests/host/fs/workspace-fence-rules.spec.ts` 与真 `ToolRuntime` 接线测试 `tests/host/fs/workspace-fence.spec.ts`。

## 复现

```sh
pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts
```

修复前实跑（Node 24.23.0）关键输出：

```text
× BUG-755：`~` 开头的路径在围栏判据里一律拒绝
  AssertionError: read:~: expected 'allow' to be 'deny'
× BUG-755：glob / grep 缺 path 按 cwd 判，cwd 越界或无法判定即拒绝
  AssertionError: expected 'allow' to be 'deny'
× BUG-755：真 ToolRuntime 拒绝 `~` 路径与 glob/grep 缺 path 越界（不调用工具）
  AssertionError: expected 'allow' to be 'deny'
```

## 根因与证据

假设与证伪顺序：

1. **`fenceVerdict` 会自行展开 `~`**。**证伪**：源码不展开，只有 DSH `fs-local` 的 `fsio.ts` 在读取前把 `~` / `~/` 展开为 `homedir()`；围栏看到的仍是 `<cwd>/~/…`，因此把工作区内侧的假路径判为允许。S1 验证 V4 已复现假 HOME canary 与 `~/.ssh/id_ed25519` 被读。
2. **缺 `path` 是 `glob`/`grep` 的合法缺省，但要先取 cwd 再判**。**证伪/确认**：`fencedPathsOf` 只收集显式 path，无路径时返回 `[]`；`fenceVerdict` 的 `paths.length === 0` 早退 allow，导致缺省语义完全绕过 `cwd` 与锚点校验。`glob`/`grep` 的缺省工作目录由工具层使用，不是“无路径工具”。
3. **另有守卫会兜住**。**证伪**：`compliance-guards` 只管培养/代笔/闸门，不覆盖 `read` 与 `glob/grep`；`tools.restrict` 隐藏不了 preset 自有工具，唯一强制点就是 `fenceVerdict` 的同步围栏。

红测确认：新增的 3 条判据/接线测试当前全红（见复现）；`fencedPathsOf` 对 `glob`/`grep` 缺 path 返回 `[]`，`fenceVerdict` 直接 allow；`~` 路径在 `resolvePhysicalPath` 下落到工作区内的 `~/…`，因而 allow。

## 失败类与同类排查

- **失败类**：13（产品 Agent 副作用合规，`tools.guard()` 硬拦截）。
- **同类排查**：所有经 `FENCED_TOOL_KEYS` 的单/多路径工具（`read` / `read_image` / `write` / `edit` / `glob` / `grep` / `working_directory`）、`apply_patch` 的 Add/Delete/Update/Move 头、以及 `present` 的 files。统一在 `fenceVerdict` 判据层收口，不按工具逐个补洞。
- **参数形状**：`glob`/`grep` 的 `path` 可省略或为空；`read` 等无路径参由工具层报缺参，保持原 `fail-open` 语义（不是本次缺陷）。非公司会话仍不套公司围栏。

## 修复方案与范围

- **判据层 `workspace-fence-rules.ts`**：在任何解析前拒绝以 `~` 开头的路径；对 `glob`/`grep` 在无显式 path 时把 `cwd` 当作目标路径，cwd 缺失时 fail-closed 拒绝。这样所有路径别名、apply_patch 与 present 一次收口。
- **不改面**：owner/duty 读根、盘根锚定、no-progress/timeout 分属 BUG-756 / BUG-757；本次不动 `vendor/dsh`，不改非公司会话语义。
- **材料性判断**：P0 安全边界；用户 2026-12-18 已批准 RFC 的 S0 全批，按授权执行。
- **测试**：补纯判据与真 ToolRuntime 接线两层的 BUG-755 具名守卫；修后同一命令红→绿。

## 已修判定

`fenceVerdict` 拒绝 `~` / `~/…`（含 apply_patch 路径），对 `glob`/`grep` 缺 path 按 cwd 判并在 cwd 越界或缺失时拒绝；真 ToolRuntime 接线在相同输入下返回 deny、不调用下层工具；同一条测试命令修复前红、修复后绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`（判据）与 `tests/host/fs/workspace-fence-rules.spec.ts`、`tests/host/fs/workspace-fence.spec.ts`
- 红：修复前 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts` → 3 failed / 47 passed（`read:~`、缺 path 的 glob、接线 `~` 都返回 allow）
- 绿：接回 `~` 拒绝与 cwd 缺省判定后 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts` → 2 files / 50 tests passed
- 提交：commit 634c3c0a
