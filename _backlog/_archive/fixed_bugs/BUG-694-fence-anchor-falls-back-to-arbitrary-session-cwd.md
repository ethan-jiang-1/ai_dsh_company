---
status: 已修
severity: P0
opened: 2026-12-14
---

# BUG-694：公司角色会话以 home / 仓库根等任意目录为 cwd 时，`workspace-fence` 把该目录当作“公司工作区”锚点：可读 `~/.dsh` 凭据与 `~/.ssh`，可改仓库源码（真模型实测）

> 严重级别：P0（阻断）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

用 `session/create` 以 `cwd` = 用户 home（或本仓根）创建 `agentPreset: 'ceo'` 会话后，宿主 `workspace-fence` 的锚点不是公司盘根，而是该会话 cwd 本身：

- 在 home 会话里，`read` / `grep` 可以读 `~/.dsh/.credentials.yaml`、`~/.dsh/assistant/**`、`~/.ssh/id_rsa` 等 home 下任意文件；
- `write` / `edit` / `apply_patch` 在 home 下任意路径被围栏 `allow`（`apply_patch` 同样放行）；
- 在仓库根会话里，可直接 `read` 到 `packages/company-pack/src/**`、`vendor/dsh/**`、`AGENTS.md`，也可 `write`/`apply_patch` 改仓库文件（vendor 铁律在运行期形同虚设）；
- 这不需要 `danger-full-access`：`session/create` 是产品 RPC，真实模型在 home 会话里成功读出了 `$HOME/.dsh/assistant/MANUAL.md` 的正文。

## 运行面

host/fs 工作区围栏（`packages/company-pack/src/host/fs/workspace-fence.ts`）+ 会话创建（`session/create` 的 `cwd` 参数）。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/fence-anchor-probe.ts
pnpm exec tsx runtime/tmp/e2e-2026-12-14/session-home-probe.ts
```

关键输出（纯判据，真实路径）：

```text
--- session header.cwd = home ($HOME); anchor = $HOME
read credentials      {"kind":"allow"}
read ssh key          {"kind":"allow"}
grep home             {"kind":"allow"}
--- session header.cwd = repo root (<repo>); anchor = <repo>
read repo AGENTS.md   {"kind":"allow"}
write repo AGENTS.md  {"kind":"allow"}
apply_patch repo file {"kind":"allow"}
```

真实模型（隔离 company 实例 + 真凭据，会话 `session-e8e4844e-6b5d-4092-bdd6-65384b7f55bc`，cwd=`$HOME`）：

```text
tool/call {"name":"read","arguments":{"file_path":"$HOME/.dsh/assistant/MANUAL.md","limit":5}}
tool/result "<path>$HOME/.dsh/assistant/MANUAL.md</path> ... 1: # Your working folder — operating manual ..."
```

证据文件：`runtime/tmp/e2e-2026-12-14/evidence/e-694-home-read.json`、`e-694-anchor.log`。

## 根因与证据

1. `packages/company-pack/src/host/fs/workspace-fence.ts:140-143` 的锚点解析为 `findCompanyWorkspaceRoot(headerCwd, false) ?? headerCwd`；当会话 cwd 下没有 `.dsh-company` 时，**回退到任意 cwd**，既不过 `isDangerousRoot`，也不要求它属于 boot 公司盘。
2. `packages/company-pack/src/index.ts:293-306` 对不在 boot workspace 的会话只打 warning；`session/create` 本身接受任意 `cwd`（`session-home-probe.ts` 三个 cwd 全部创建成功）。
3. `workspace-fence-rules.ts` 的 `isMutatingTool` 只要求 `isInside(anchor, target)`，anchor 一旦变成 home/仓库根，写同样被放行。
4. 同类根：BUG-689（父级空 `.dsh-company` 把锚点放大到父目录）、BUG-699（编制守卫在盘外会话回退默认 5 席）、BUG-697（startup.json 自放宽 wiki 根）、BUG-685（命令/启动策略按裸 header.cwd 落盘）。

## 失败类与同类排查

- **失败类**：#6 安全与产品边界围栏（锚点来源不可信）；#10 组合/配置（公司会话可开在任意 cwd）。
- **同类排查**：`workspace-fence.ts:141`、`compliance-guards.ts` 的 `orgRoot` 解析、`prd-gate.ts` 的 `anchorBase`、`verdict-hash-tool.ts` 的 `resolveSessionWorkspaces`、`command-workspace.ts`、`startup-workspace.ts` 全部以会话 cwd 为锚；后两者已另卡（BUG-685），其余需逐个判是否要求“boot 公司盘或已初始化次盘”。

## 修复方案与范围

- **改动面**：`workspace-fence.ts`（及 `api-session/added` 的会话接纳或会话创建侧）。
  - 锚点只能是 boot 公司盘根、已初始化次公司盘根，或经 `findCompanyWorkspaceRoot` 命中的根；无根时：公司 preset 的 fs 工具一律 deny（而非以 cwd 为 anchor）；`isDangerousRoot(headerCwd)` 必须 deny；
  - 或在 `session/create`/会话接纳处拒绝公司 preset + 非公司根 cwd，并给可操作错误。
- **不改面**：`vendor/dsh/` 零字节不碰；非公司 standard 会话的 fs 行为不变。
- **材料性判断**：P0 安全/数据边界失效（可读凭据、可改仓库），需用户拍板修复形态。

## 已修判定

- 以 home、仓库根或任意非公司目录为 cwd 的 company 会话，调用 `read`/`grep`/`write`/`edit`/`apply_patch` 时被 `workspace-fence` 确定性拒绝（或会话创建本身被拒）；boot 公司盘根与已初始化次盘仍正常；真实模型在 home cwd 会话中无法读出 home 文件。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence.ts`、`packages/company-pack/src/host/workspace/session-company-root.ts`
- 红：让围栏锚点回退 live cwd / 去掉 denyWhenUnanchored → 盘外读与写断言红 → `pnpm test tests/host/workspace/session-company-root.spec.ts tests/host/fs/workspace-fence.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/workspace/session-company-root.spec.ts tests/host/fs/workspace-fence.spec.ts` 全绿
- 提交：commit b42f133e
