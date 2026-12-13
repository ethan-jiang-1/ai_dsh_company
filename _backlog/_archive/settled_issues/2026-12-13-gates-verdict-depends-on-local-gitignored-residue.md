---
status: 已结
opened: 2026-12-13
---

# 推敲：结构门禁的判定依赖本机 gitignored 残留——本地全绿、干净 clone 全红，CI 与 pre-push 双通道同时失效

> 立卡：2026-12-13 ｜ 结案：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 `72542051-bb57-44e5-824f-755e677dd261`）— blocker=0
>
> **结论/去向**：note — [repo-closed 门禁与 CI 治理 Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md)

**问题与期望结果：** 借鉴兄弟仓 `ai_dsh_bsimulation` 收尾成本根因卡（`closing-cost-root-cause` 根因 4「CI 从未把环境正确性建模」+ `ci-vendor-artifact-precheck`「环境缺件被报成质量结论」）对本仓逐项核查后，实锤本仓存在**同型但方向相反**的病灶：不是「环境缺件伪装成质量回归」，而是**门禁的绿依赖作者机器上的 gitignored 残留**。期望结果：同一棵树的门禁判定在作者机与干净 clone 上等价；环境缺口与内容腐化在报错文案上可区分。

**当前情况（全部实跑，非推断）：**

### 1. 同一棵树，两种判定

| 视角 | `bare-path` + `retired-path` 结果 |
|---|---|
| 本机（运行态目录存在、vendor 树有未跟踪残留） | `pnpm verify` 72/72 **ALL PASS**（实测 6.2–9.1s，三次） |
| 干净工作树（HEAD 树 + 钉住的 vendor worktree，无运行态目录、无 vendor 残留） | **42 FAIL**（41 条与 CI 同签名，见下） |

复现方式：`git worktree add --detach <临时目录> HEAD` + `git -C vendor/dsh worktree add --detach <临时目录>/vendor/dsh 9c2670d3`，再对临时根跑这两道门（`run({ root, ok, fail, skip, warn })` 直接吃 `root` 参数）。已完整还原，工作树与 vendor 树均已 `worktree remove` + `prune`。

### 2. CI 侧证据：同签名连红，且下游 job 全被跳过

- 2026-12-06 至 2026-12-12 的 **20 次失败 `ci` run**（逐 run 拉 jobs 核实，另有 2 次被 `concurrency` 取消）全部 `verify-and-typecheck=failure` + `macos-test-and-mount=skipped`；最后一次全绿是 2026-11-27。
- 逐 run 拉日志核了其中 11 次（12-09 ~ 12-12），失败签名**完全一致**：`verify: 41 FAILURE(S)` = `40 bare-path` + `1 retired-path`。
- 40 条 `bare-path` 的构成：37 条指向裸词 runtime（运行态目录根）、`3 × packages/experimental/{agent-team,tool-agent-team,client-ui-agent-team}`。
- 每周 `fresh-clone`（run 47825413785，2026-12-07）三个 job 各自 `verify: 32 FAILURE(S)`，32 条**全部**是 `bare-path` 的裸 runtime。
- 后果：`macos-test-and-mount` 声明 `needs: verify-and-typecheck`，因此 `pnpm test`（keyless 回归）、`coverage:ratchet`、`preset` / `client-load` / `ui-scene` 真浏览器车道**自 2026-11-27 起一次都没在 CI 跑过**。

### 3. 三条机制（代码坐标 + 判定链）

1. **`bare-path` 的运行态前缀漏掉裸词形式**（[`checks/gates/bare-path.ts`](../../../checks/gates/bare-path.ts)）：`raw` 在比较前被 `.replace(/\/+$/, '')` 剥掉尾斜杠，而 `RUNTIME_PREFIXES` 里登记的是带斜杠的 `'runtime/'`；于是反引号里的裸 runtime 永远不命中前缀跳过，落进 `existsSync(join(root, raw))`。作者机有 gitignored 的运行态目录 → 绿；干净 clone 没有 → 红。**37/40 条**。
2. **`bare-path` 的双树查把 vendor 树未跟踪残留当权威**（同一文件 `inSubmodule` 分支）：`existsSync(join(root, 'vendor/dsh', raw))` 命中的是本机 vendor 树里**未跟踪**的残留目录——packages/experimental/agent-team 等三个目录盘上只剩 `lib/` + `node_modules/`（vendor 自己的 `.gitignore` 忽略），而钉住的 `9c2670d3` 的 `packages/experimental/` 下**根本没有**这三个条目（agent-team 已迁到 `packages/team/`）。**3/40 条**。
3. **`retired-path` 的自动推导面按盘上存在性删条目**（[`checks/gates/retired-path.ts`](../../../checks/gates/retired-path.ts) 的 `autoRetired`）：`for (const oldPath of [...map.keys()]) if (existsSync(join(root, oldPath))) map.delete(oldPath)`。本机 `runtime/harness-home` 作为 gitignored 残留存在 → 该退役项被删 → 8 处脚本注释引用不报；干净 clone → 报「注释引用近期已退役目录」。**1 条（8 处）**。

### 4. 仓内已有正确解法的先例

[`checks/gates/md-links.ts`](../../../checks/gates/md-links.ts) 2026-11-25 立 **repo-closed 判据**（`outside` / `ignored` 两类：目标在干净 clone 里能不能解析），其头注写的动机就是「CI run 45421906380：连续 22 次红、本机 ALL PASS」。**同一病在 11-25 修过一门，另两门没跟上**——这是本卡最有价值的既有资产。

### 5. 报错文案把环境缺口说成内容结论

三条机制的红文案分别是「活指针腐化：改指针到现行家」「注释引用近期已退役目录（git 记为删除）」。真实情况是：文档内容是对的（runtime 是 2026-12-03 `6106fe58` 起整树 gitignore 的合同目录，见 `docs/contracts/runtime.md`），红的是**判定环境**。与兄弟仓「产物缺失被报成覆盖率 7%」同型。

**未决问题（需人裁决，本卡不预设修法）：**

1. 治法方向三选一或组合：**(a)** 让 `bare-path` / `retired-path` 采用 `md-links` 的 repo-closed 判据（gitignored 目标显式判红或登记为已知槽位），并把裸词 runtime 纳入运行态前缀语义；**(b)** 在 CI 前置建出运行态槽位并清 vendor 残留，使环境与作者机等价（治标，且会继续掩盖门禁对残留的依赖）；**(c)** 增加一条「干净 clone 视角」的周期性 verify 作为 enforcement 通道补位。选哪条决定本卡是改门禁、改 CI 还是加通道。
2. vendor 树未跟踪残留本身要不要清：它是历史 pin 遗留的构建/链接产物，清理动作落在 `vendor/dsh/` 目录内——与 `vendor/dsh/` 只读铁律的关系需人判定（残留不是 tracked 内容，但删除动作发生在该目录）。
3. 37 条裸 runtime 指针是否要改写文档：按 `docs/contracts/runtime.md` 的合同表述，运行态目录是真实存在的槽位，只是 gitignored；把文档里的 runtime 改掉可能是**用改内容掩盖判定缺陷**，需人判定。

**已定性（见 Note）：** 2026-12-13 用户全权拍板采用 repo-closed 统一原语治本（不改合法 `runtime` 槽位文档、不碰 `vendor/dsh/` 磁盘残留），经 [Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md) 切片 S1 实施闭环。

## 验收标准

- `pnpm verify` 与干净 `git worktree` 上 `bare-path`/`retired-path`/`md-links`/`layout-block` 判定逐项等价（0 FAIL）。
- `pnpm test:checks` 中 `tests/checks/gates-negative.test.ts` 与 `tests/checks/gate-mutation.test.ts` 覆有真 git + 真子模块双态等价与分支变异守卫。
- `git -C vendor/dsh status --porcelain` 保持 0 行。

## 范围与排除项

- 纳入：`bare-path`、`retired-path` 两道门的判定环境等价性；CI 与 pre-push 两条通道在该轴上的失效。
- 排除：`md-links`（已有 repo-closed 判据，不重开）；CI 前导成本与路径过滤（另立卡）；浅克隆下门禁静默降级（另立卡）。
- 排除：本卡不改动 `vendor/dsh/` 一字节；复现用的临时工作树已全部还原。

## 已知与未决

- 历史 ADR 与否决边界核对：`pnpm notes:for checks/gates/bare-path.ts` 与 `pnpm notes:for checks/gates/retired-path.ts` 的活跃 owner / rejected 护栏本轮**未逐条核对**——本卡只做事实立项，不写修法，故未触发「改前查决策理由」的完整两步；进入 `待落地` 前必须补齐。
- 已实测**不成立**的相邻假设（避免后来者重复劳动）：冻结区重扫成本（`_backlog/_archive` 1105 篇 / 5.9MB / 174ms + `notes/archived` 257 篇 / 1.0MB / 35ms，合计约 0.2s，占 verify 6–9s 的 4% 以下）；端口 flake（`checks/gates/script-port.ts` 已机械强守 `--port 0`，全仓无 `freePort` / `pid %` / 固定端口）；Windows canary（本仓无 windows job）；同 sha 重复触发（核了 6 例，全部是同一提交同时推到 `master` 与一条分支，`concurrency` 按 workflow+ref 分组属正确行为）。

## 方案与取舍

本卡**不开 change**：三条机制的修法互斥点集中在未决问题 1（改门禁判定 vs 改 CI 环境 vs 加通道），属人的选择，不该由 agent 预设。

## 事实与读者

- 事实（新增/修改）：无。本卡只记录实测事实与代码坐标，不改任何系统面。
- 唯一入口：本卡。
- 读载体 / 写载体：读 = CI run 日志、门禁源码、临时工作树实跑；写 = 无。
- 环境坏法：来源（gitignored 运行态 + vendor 未跟踪残留被当成判定输入）与生命周期（干净 clone 与作者机状态不同）两条相关。

## 关闭条件

未决问题 1–3 得到用户答复，且结论（做 / 以后做 / 不做 / 消化）与其理由写进卡顶块。

## 落地证据

- S1 提交 `30733341`：新增 `checks/gates/lib/repo-closed.ts`，改造 `bare-path`/`md-links`/`retired-path`/`layout-block`，清理 6 处暴露的真实失效指针，补真 git + 子模块双态负控与分支变异守卫（`tests/checks/gates-negative.test.ts`、`tests/checks/gate-mutation.test.ts`）。
- 本地干净 worktree 与真实远端 `ci.yml` Run `49073010480`（`fa3f3a52`）均 72/72 ALL PASS；`vendor/dsh` 零改动；独立只读盲审 `72542051-bb57-44e5-824f-755e677dd261` VERDICT: APPROVE（blocker=0）。

## 抽象度

- 换公司要改吗？→ 不会：三条机制都在本仓门禁与 CI 的判定链上，与公司内容无关。
- 换产品类型要改吗？→ 不会：同上。
- 换做法要改吗？→ 会：若门禁改为 repo-closed 判据，判定原语要复用 `md-links` 的 `git check-ignore` 注入面，不能各门各写一份。
- 只有机制本身变才改吗？→ 是。
- 第二消费者：`retired-path` 的配置/入口面（规则 C）与自动推导面（规则 B）都吃同一个「盘上存在性」假设，修一处即两处受益。
- 搬家成本：低——判定原语已在 `md-links` 存在。
