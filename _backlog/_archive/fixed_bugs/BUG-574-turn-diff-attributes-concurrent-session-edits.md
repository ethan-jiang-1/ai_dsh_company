---
status: 已修
severity: P1
opened: 2026-12-05
---
# BUG-574：一轮对话的「已编辑 N 个文件」把并发会话/父仓库里别人的改动算进本轮

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：Note notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md
>
> 审查：agent — 独立只读盲审两轮（首轮 8 阻断 + 复审 4 阻断，全部修复后归档）
>
> 运行面：**vendor**（DSH `workspace-changes` 的 git 快照范围）；环境放大因子 = 公司工作区嵌在父 git 仓库里。修复只能走上游提案或环境隔离。

## 症状

1. 一个真实的 CEO 回合（「请正式委派 @cmo 出一份下周市场重点的 MRD 草稿…」，14:06–14:14）结束时，回合尾部「已编辑 4 个文件 +142 -1」列出：
   - `../_backlog/bugs/BUG-573-archiving-open-session-clears-workspace-context-and-loses-pin.md`（+58）
   - `../_backlog/bugs/README.md`（+2 -1）
   - `.dsh-company/deliverables/2026-12-05-market-focus-next-week-2026/drafts/ceo.md`（+69）
   - `.dsh-company/deliverables/2026-12-05-market-focus-next-week-2026/meta.md`（+13）
2. 前两个文件是**另一条会话/另一个 agent**（本轮的 bug 探索会话）在 CEO 回合进行期间写入的，CEO 没有碰过它们；它们甚至在公司工作区之外（`../_backlog`）。用户看到的「已编辑」 authorship 是错的，点开 diff 会把别人的改动当成这轮 agent 的产出。
3. 在「公司」这种多条会话/多个 teammate 并发写同一工作区的产品里，这不是一次性事故：任何并发写入都会被归到当时正在跑的回合，审计与用户判断都会被污染。

## 运行面

`vendor`：`vendor/dsh/packages/deliverables/workspace-changes/src/index.ts`（`eligible(session)` 取会话 cwd，`TurnRecorder.locate()` 向上找 **git workspace root**，在回合起止对整棵 work-tree 做快照）。公司工作区 `company-workspace` 嵌在仓库根下，git root = 整个 repo，于是仓根 `_backlog/**` 的并发改动也进入本轮摘要。

## 复现

```text
1. 在 1440×900 发一个会跑几分钟的正式回合（如「请正式委派 @cmo …」），等待其运行。
2. 回合运行期间，从另一个进程/会话写一个父仓库文件（例：_backlog/bugs/BUG-573-*.md 与 _backlog/bugs/README.md）。
3. 回合结束看尾部「已编辑 N 个文件」卡：上述文件与本回合自己的两个 deliverable 文件一起列出，+/- 行数相加正好等于卡片总数。
```

证据：`runtime/uxprobe/shots/trunk-002-deleg-01.png`（运行中）、最终 body 存档 `runtime/uxprobe/delegation-turn.json`（含「已编辑 4 个文件」清单与文件路径）；本卡标题与 README 正是并发写入的那两个文件。

## 根因与证据

- `workspace-changes` 的注释写明「summarizes the files each top-level turn changed from git working-tree snapshots taken at turn start and turn end」；它按 **git work-tree** 而不是**会话自己的工具写入**取差集。
- `recorder.ts` 的 `changedFile` 用 `durablePathOf(absolute, cwd)` 输出 `../_backlog/...`，证明允许 cwd 之外的文件进入摘要。
- 本轮 CEO 的工具调用（trace 可见）只写了 `.dsh-company/deliverables/2026-12-05-market-focus-next-week-2026/{meta.md,drafts/ceo.md}`；`../_backlog` 的两个文件由另一会话写入（本卡就是证据）。
- 不是模型幻觉：行数 +58/+2/-1 与文件实际 diff 一致。

## 失败类与同类排查

- 失败类：共享可变工作区上的**归属**缺失（turn diff 以文件系统快照为真相，而不是本轮工具写入）。
- 同类：多个 teammate 并发写同一 work-tree；父仓库里的人类/其他 agent 编辑；`/api/changes.summary` 的 per-session 参数只定位回合，不限定文件来源。
- 未覆盖轴：不嵌在 git 仓库里的独立公司工作区（git root = 工作区）是否仍会混入父目录；子代理回合是否被排除（代码 `eligible` 排除 subagent，但父会话仍会看到子代理写入）。

## 修复方案与范围

- **上游提案**：turn diff 只收本会话本轮工具调用实际写过的路径（或至少限定在会话 cwd 内）；跨会话/外部写入单独标注为 external，不混入「已编辑」。
- **环境侧降级（可在本仓做）**：公司工作区不要嵌在父 git 仓库里（独立目录/独立 git root），或在文档/启动检查中明示该限制。
- 不改 `vendor/dsh/` 任何字节。

**本批落法（2026-12-05，环境侧降级）**：`tools/dev/workspace-git-root.mjs` 把 dev 的 `company-workspace/` 收成自己的 git root，并在盘内 `.gitignore` 忽略 `.dsh-company/`；回合快照因此只看到空壳，摘要由 recorder 的**逐写捕获**供给 ⇒ 只列本会话本轮自己的文件写入，父仓库与同盘其它会话的写入都不再进入。`pnpm bundle:init` 幂等接线（既有盘也收口），`node tools/dev/workspace-git-root.mjs --check` 可判定。产品安装不走本脚本。**残余边界**：`bash` 写入与委派子代理写入不再出现在这张卡（成品可见性由公司自己的 R16 回合卡承担）；上游建议（留在本卡）：turn diff 只收本会话本轮工具写过的路径。

## 已修判定

在 dev 公司盘（本仓唯一运行形态）上，回合计卡只列出该回合自己的工具写入；并发会话或父仓库里的改动不再出现在「已编辑 N 个文件」里。产品安装：公司盘若被第三方布局嵌在更大的 git 仓库里，仍受 vendor 同一限制（上游提案留在卡内）。

## 修复证据

- 改动面：`tools/dev/workspace-git-root.mjs`、`tools/lib/dev/workspace-git-root.mjs`、`tools/dev/bundle-init.mjs`
- 红：`pnpm test tests/tools/workspace-git-root.spec.ts`（把 `planWorkspaceGitRoot` 的 `needsInit` 改成恒 false 后实跑：3 failed / 4 passed，嵌套盘建仓/忽略/幂等用例红）
- 绿：`pnpm test tests/tools/workspace-git-root.spec.ts`（修复后 7 passed）
- 提交：commit f6af44bd
- 收口实跑：`node tools/dev/workspace-git-root.mjs --check` → `own=true`、`ignoreOk=true`、toplevel = `company-workspace`
