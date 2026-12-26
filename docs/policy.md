# 政策：授权边界与常设禁令

> 性质：**政策层**——常设的「必须 / 不许」：能不能自己做、要不要拉人、能写到哪、自动化能跑多久。
> 什么时候读：开工判授权、加门禁、跑自动化、写仓库外、阶段收口前。
> 层规矩 = [docs/AGENTS.md](./AGENTS.md)；操作步骤 = [开发环](./guides/dev-loop.md)（本文只写规则）。

## P0 绝对铁律：严禁改动 `vendor/dsh/`

- **零字节底线**：`vendor/dsh/` 是只读上游子模块，受控内容**绝对零字节改动**（仅允许 `.gitignore` 覆盖的构建产物）。
- **唯一授权与手段**：对 `vendor/dsh` 的调整**只能由人类下达确定性、显性化指令触发**，且**唯一手段是经 [`tools/repo/sync-dsh.ts`](../tools/repo/sync-dsh.ts) 与上游同步**（[release.md](./contracts/release.md)）；Agent 禁擅改、写非上游提交或主动提议升 pin。撞限制只在 `packages/company-pack/` 扩展或反哺（[Note](../notes/implemented/process/2026-12-05-vendor-charter-and-upstream-sync-only.md)）。
- **机械硬闸**：[`.githooks/pre-commit`](../.githooks/pre-commit)（禁改且校 `pin.ts` 对齐）、`pnpm verify`（`vendor-pin`/`vendor-clean`/`vendor-charter`）与 [`.githooks/pre-push`](../.githooks/pre-push) 强制拦截；严禁绕过或删改闸门。

## P1 任务入口与授权

入口步骤（三种分支怎么走）= [开发环 §1](./guides/dev-loop.md#1-任务入口与交接)。下面是常设规则：

三种分支都按 ADR 找法只读相关 Notes（先看受影响域合同挂出的核心 `implemented/` 与全部 `rejected/` 禁区，改具体文件跑 `pnpm notes:for <path>`；明确否决且具防复犯价值的路线住 [`notes/rejected/`](../notes/rejected/AGENTS.md)，结论错误的研究长文住 `_backlog/_archive/research/`），不扫全树。行动前确认目标、owner、范围和验收；用户指令定目标与授权，合同定预期，Note 释取舍，实现与日志证实际。冲突时查关联决定并做窄检查；需求或授权不明先问人，扩围须确认。

**先澄清问题，再形成 RFC**：
- 问题、用户结果、范围或验收尚未明确时，先在 `_backlog/issues/` 与其专属内部作业手册 `_backlog/methods/` 中推敲，短结论记在问题卡，长依据放 `_backlog/research/`（`_backlog/` 是上游沙盒，不构成 `docs/` 权威依赖，也不自动授权实施）。
- 简单问题可简写；大问题先列粗粒度判断依赖，只细化本轮分支；能独立决定和关闭且结果/触发不同的事项才拆卡。
- 申请默认向用户提出；结论未确认留 `等人拍板`；结论已确认但未受理记 `去向=用户（日期）` 可关；受理后落 `notes/proposed`（[合同](../notes/proposed/AGENTS.md)）、`notes/implemented` 或 `notes/rejected`。

**Plan Mode（本仓政策）**：feature 类任务默认先进入 Plan Mode 并用 `exit_plan_mode` 呈批，获批后按批准范围实施；用户已明确批准具体计划时不重复求批。明确授权的机械单步修正可直接做。需 Plan Mode 时用 `/plan` 进入；仅在模式中调用 `exit_plan_mode`。

**长程 goal 的目标写法（两形态 + 三类停止条件）**：
- **交付型**：按用户指定的已批 RFC/条目逐条实施（空即收口）。
- **打磨型**：限定预算 + 明确输入源（审计发现或用户点名的 `_backlog/issues/` 卡——产结论或阻塞，不擅自开工），枯竭即收口。
- **三类停止条件**（须写进 objective）：① 预算耗尽 → 自评收口；② 输入源空 → 收口报告；③ 真卡住（机制证伪/验收不绿/需人裁决）→ 停报阻塞与证据。
- **节奏与边界**：每条一个 commit + push，收尾简报附「资产增量」行（并入收尾六行回执）。objective 引用条目/授权原文，不自拟、不扩围；扩围须回授权。

## P1-B 缺陷材料性与修复自授权边界（唯一定义家）

- **材料性（唯一定义；依据 = [Note](../notes/implemented/process/2026-11-10-materiality-and-trace-decision.md)）** = `P0`，或修复/结论触碰下列任一项：章程 / 常设指令、`docs/` 合同、`company-pack` 公开行为、已记录决定（`notes/implemented/` 与 `notes/rejected/`）。一份清单两用：能否自授权修、要不要留痕裁决。
- **修复自授权边界**：`_backlog/bugs/` 中缺陷卡翻至 `修复就绪` 的门票即授权，**仅限 P1/P2 非材料性修复型**（必须具备复现命令、根因与证据、失败类与同类排查、已修判定四节证据）；**材料性缺陷不自授权**，须翻 `等人拍板` 请示用户并留痕；归档已修卡须满足 `fix-evidence` 四行证据（改动面 / 红 / 绿同一条命令 / 可对账提交）。非材料性快修不建卡，由 commit 记根因与影响面。

## P2 门禁准入、原语垄断与资产封顶（2026-09-28 立；2026-11-14 升格）

1. **准入与封顶**：新检查须具体复发、可机械判定、含负例与变异；语义判断不进 gate。`checks/gates/`（上限 `58`）与 `probes/` 实行只降不升棘轮（`未分类` = 0）：
   `naming-contract` 守 `.mjs/.js` 闭集、`src-layering` 守域图、`pack-shape` 守导出、`company-static-audit` 守 `R3`/`R6`；`lint`/`dup` 守卫生（[TS1](../notes/implemented/process/2026-12-08-ts-align-phase1-toolchain-lint-guards.md)）；
   维护脚本全 TS/`tsx`（[TS3](../notes/implemented/process/2026-12-08-ts-align-phase3-scripts-convergence-and-tier-a-closure.md) · [H4](../notes/implemented/process/2026-12-14-harness-infra-upgrade.md)）。
2. **横切语义禁裸解析**：门禁与 `lib/`（`tools/lib/`、`checks/lib/`、`probes/lib/`）严禁手写裸 Markdown 节切分、YAML frontmatter 正则或 `.dsh-company` 路径拼接，一律消费唯一原语（`vendor/dsh` `mdast` + `js-yaml` / `company-root`；直写入口须入 `carrier-registry` `WORKSPACE_TOOLING`）。
3. **规则代谢与拆拐杖**：仅确定性代码/门禁跨代复利；文本与 persona 微操记凭证与淘汰条件，升 pin 经行为回归实测裁剪。

## P3 自动化只许是轻任务（硬上限，不许无限跑）

**原则**：不为无预算无刹车的长跑开自动化（用户裁定：「自动化的任务都一定要变成轻任务，别跑得没完没了」）。

**纪律（写进所有脚本/后台任务）**：

- **先定预算再开跑**：每个自动化任务在启动前写下三个上限——**最长墙钟**、**最多轮次/工具调用**、
  **最多输出量**；到限即停并汇报"跑到哪、还差什么"，不许"再跑一会儿看看"。
- **能 ping 就别跑全套**：门禁默认连通档（[tests/README §验证分层与预算](../tests/README.md)）；只有明确需要内容结论时才升档，且升档也要带上限。
- **可中断**：长任务必须能被取消（web 会话用 `session/cancel`；teammate 各自的 turn 要逐个取消），
  取消后**用已有产物收口**，不重跑。
- **一次一件事**：多智能体编排（spawn teammate / 多轮互审）只在人工在场、明确要求时启动；
  绝不放进无人值守的自动流程。
- **收口优先**：产关键证据后，余步用"只做收口"指令或交人，不重跑。


## P4 工具态与越界写入

**总纲·零授权弹窗铁律（2026-12-17）**：约束对象=**技术权限审批**（沙箱升级/授权卡）；业务审批（签字、问询）不在本律内。

- **默认零弹窗**：启动/运行期只在 workspace 与重定向区活动——外部状态靠重定向（条1–3），事实走免审批通道，角色不挂审批型工具（条4–5 为分则）。
- **极端例外**：① 停手并以业务语言请示，由人决定（HITL/Inbox）；② 人主动操作（安装/设置）。禁止无上下文弹卡。
- **棘轮**：每次计划外（非人主动发起）的技术授权弹窗都是设计欠账，按缺陷登记；材料性按 [§P1-B](#p1-b-缺陷材料性与修复自授权边界唯一定义家) 判（本总纲属常设指令）。依据：[Note](../notes/implemented/process/2026-12-17-zero-prompt-iron-law.md)。

**手段与分则（五条）**：工具默认把缓存/元数据写进 `$HOME`（如 `~/Library/Caches/pnpm`）会触发沙箱越界与离线恢复故障 ⇒ 必须提前在仓库内重定向。

1. **repo 内 = 自由区**：仓库及其 gitignored 运行态区（`runtime/harness-home/`、`.pnpm-store/`、
   `runtime/rehearsal-workspace/`、`runtime/harness-home/cache/`）内的读写不需要任何授权。
2. **越界需求优先用「重定向」消灭，而不是申请**：凡工具要把状态写到 HOME（缓存 / store / 配置），
   **先配置重定向进仓库 gitignored 区，再首次使用**——落点表（`DSH_HOME` / pnpm store / dev pack / 排练 cwd）住
   [bootstrap](./guides/bootstrap.md) 与 [run-ops](./guides/run-ops.md)。**新工具进工具链时，重定向配置必须在首次使用前完成**。
3. **确需越界先问人**，一次说清「写哪个路径、为什么没有替代」；沙箱是最后防线（[run-ops §1](./guides/run-ops.md#1-运行环境双-home-与双-dsh-隔离)）。（反例：`~/Library/Caches/pnpm` `synthetic-from-store` 合成元数据。）
4. **零审批纪律（2026-12-01 用户令）**：**会弹用户授权（sandbox 升级 / approval）的动作默认不做**——先找免审批通道（读写工具、`cordis_inspect_query`、`web_search`/`web_fetch`）；
   没有就停手说「这条路要授权」，交人显式定档位（`/permission danger-full-access`）。**反复弹授权是严重设计失误**：批准后跑的多半还是同一条无围栏命令。
   依据 = [Note](../notes/implemented/process/2026-12-01-network-never-via-bash.md)。
5. **用户不裁决技术权限（产品面）**：公司角色不挂会弹审批的工具（shell 一类）；用户是业务负责人，不是运维——需要权限的事默认不做，记缺口交人。


## P5 自主优先协议

> 依据：遵循 DSH 研发流程；先探索并借鉴成熟 DSH 插件；能自主审先自主审，收口须人裁决时再拉人（与手册问询节流互补）。

**三条规矩**：① 遵循 DSH 研发流程；② 自主解决问题——先探索成熟 DSH 插件与现成载体（探索按 research 生命周期落盘）；③ REVIEW 分级——自主审先行，阶段收口以四件套拉人。

**语义审（验收权分立）**：凡**问题卡归档、门禁增改、跨模块收口、P0/多卡修复批与高危四面合入前**，禁自查顶替 `审查：agent`（`backlog-liveness` 拦 `opened ≥ 2026-12-24`），须派无历史只读子代理**实跑破壁（`interrogate`）**：仅许 `runtime/tmp/` 临时复现（零改仓），仅认命令+输出（`no verified findings` 合法，零废话，守 §P3）。输入 = **`git diff` + 四判据**：
- ① **授权/验收**：是否缩水成骨架，或把未完验收塞 `## 后果` 销账？
- ② **合同文档**：docs 只写 now，是否同 diff 更新？
- ③ **证据一致**：检查能证承诺性质（[testing.md §1](./testing.md)）？注释承诺的过滤真做了？
- ④ **Note 完整**：决定、备选、后果（含缺口）、验证指针齐吗？

blocker 未清零禁归档。**运行态模拟盲验（P-E-V）**：重型模拟与 headless 运行须由 Planner 定合同与一次性 Nonce、Executor 留痕退出、独立 Validator 只凭事实与日志反推（[pev-verification](../.agents/skills/pev-verification/SKILL.md) · [Note](../notes/implemented/process/2026-12-26-pev-blind-trace-verification.md)）。**归位**：换公司/产品要改代码 = 错层（[宪章](./contracts/content-charter.md)）。

**拉人三问**：① 机器全绿；② 仅剩人判品味/心智/授权；③ 四件套备好。

**人侧四件套（缺一违规）**：① 实例（URL 或一行起命令；token 进程一份）；② 单页走查单（落点/判据/耗时）；③ 一次一件事；④ 收尾最小动作。

**节奏**：自主推进到「差不多」再拉人；反馈 → 修 → 机器复验 → 有新东西才给新实例。本节不改[§1](./guides/dev-loop.md#1-任务入口与交接) 授权规则，只定自主方法与拉人时点。

## P6 维护面契约（两层 · 三面）

> 判据一句话：**主要产出什么？** 裁决 → judge（`checks/`）；证据 → show（`probes/`）；持久状态 → operate（`tools/`）；例外登记 = [surface-exceptions](./reference/surface-exceptions.md)。

- **两层（先判在不在面内）**：① **oracle** = `pnpm test`（vitest，`tests/**/*.spec.{ts,tsx}`）或 `pnpm test:checks`（vitest，`vitest.checks.config.ts` / `tests/checks/*.test.ts`）→ `tests/`（不是面）；② **entry** = 自起进程/浏览器 → 下述三面。
- **三面（只对 live entry）**：
  - **judge（`checks/`）**：产出裁决——会红，且由 hook/CI/验收据此放行或退回。
  - **show（`probes/`）**：产出证据（截图、摘要、报表、导出）；红了只是给人看，不阻塞变更。
  - **operate（`tools/`）**：产出持久状态（环境/仓库/发布物/生成物），分 **run**（起/复用进程，失败重试即可）与 **act**（持久改动，失败需 converge/repair）。
- **两个前置轴与方向**：
  - **生命周期**：头注 `状态：已耗` → 非面（归档候选），由 `script-triggers` 门禁强制。
  - **管道件**：lib / driver / fixture / runner / reporter / 纯查询 / support → 非面，跟消费者住（跨面 `tools/lib/`；judge-wide `checks/lib/`；gate-local `checks/gates/lib/`；lane-local `checks/lanes/lib/`；show `probes/lib/`；test-only `tests/support/`）。方向：共享地基不得 import 面库；judge ↛ show/test；show ↛ judge/test；local 只许子树消费。索引生成器纯逻辑跟消费者，写盘命令归 operate（`tools/repo/*`）。
- **判定顺序**：1. 已耗 → 非面；2. 管道件 → 非面，跟消费者；3. 主要产出 → 裁决/证据/状态；4. 混合件按终端产物、双模件按主产物、被 judge 调用不改变面；5. 仍冲突按 **产物 > 失败语义 > 名字**。

## P7 规则↔强制器台账（无机械强制器的常驻规则）

有 gate/test 的规则只在各自唯一家登记；下表登记**已识别**的无机械强制器规则，不是穷尽证明。每条有 owner 与复审日，到期前决定补强制器、收窄或删除。安全/运维红线在真强制前保留散文，不以删规则代修。

| 规则 | 出处 | 当前强制/观测 | 复审 |
|---|---|---|---|
| feature 类任务先 Plan Mode 并呈批 | `AGENTS.md` §开工最小路径 | 无 gate；`plan-mode` 工具与 entry-probe Q9 只作观测，不证明每会话先计划 | 2027-06-30 · maintainer |
| 新增根部目录须先与维护者商定 | `AGENTS.md` §布局 | `layout-block` 只强制已登记，不证明“先商定” | 2027-06-30 · maintainer |
| 禁 `git clean -x` | `AGENTS.md` §纪律 | 无 gate/hook；运维红线保留散文 | 2027-06-30 · maintainer |
| 重型模拟走 P-E-V 盲验 | `policy.md` §P5 | `tools/sim/pev-audit.ts` 查转录/清单；无口头拦闸 | 2027-06-30 · maintainer |

[决定 Note](../notes/implemented/process/2026-12-25-gate-verdict-and-exemption-governance.md)。
