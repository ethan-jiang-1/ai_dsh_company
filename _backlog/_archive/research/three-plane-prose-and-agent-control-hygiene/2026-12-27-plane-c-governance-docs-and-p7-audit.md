---
topic: 平面 C 一手源码审计：治理文档预算、失活观测器、活文档硬错与政策 §P7 台账
intent: 全量核查 17 份 AGENTS.md、37 份 docs、11 份开发 skill、notes 现状与 doc-budget 机械硬约束
---

# 平面 C 一手源码审计：治理文档预算、失活观测器、活文档硬错与政策 `§P7` 台账

> 性质：研究原料（100% 只读实测，零文档或配置改动）。覆盖全部 17 份 `AGENTS.md`、37 份 `docs/`、11 份 `.agents/skills/*/SKILL.md`、活跃 `notes/` 与 `_backlog/`，并已合入独立红队 A 勘误。

## 一、字节预算全景与未纳管盲区（`checks/gates/doc-budget.ts`）

- `DOC_BYTE_BUDGETS` 共 **52 项**，总用 **401,271 / 425,152 B（94.4%）**；规则：`docs/`（除 `docs/reference/`）有效上限为 `floor(cap * 0.95)`（≥5% headroom），全 52 项带 `SLACK_FLOOR = 0.20` 反向棘轮（压到 <80% 必同步下调 cap），且 `AGENTS.md` 与 `docs/**/*.md` 非围栏非表格单行 ≤350 字符。
- **极限留白高危文件（有效余量 <40B）**：
  - `docs/contracts/client-ui.md`：**1B**（5,319 / effMax 5,320B）
  - `docs/contracts/host-and-lib.md`：**1B**（5,471 / effMax 5,472B）
  - `docs/contracts/data-model.md`：**4B**（5,954 / effMax 5,958B）
  - `docs/guides/run-ops.md`：**7B**（12,517 / effMax 12,524B）
  - `docs/testing.md`：**8B**（10,571 / effMax 10,579B——注意 `:84` **已**挂链 `notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md`，不可无减硬塞）
  - `packages/company-pack/content/AGENTS.md`：**12B**、`tests/AGENTS.md`：**18B**、`docs/contracts/release.md`：**18B**、`docs/contracts/runtime.md`：**19B**、`docs/guides/release-runbook.md`：**21B**、`docs/guides/repo-handoff.md`：**23B**、`docs/contracts/repo-hygiene.md`：**32B**、`docs/contracts/cultivation.md`：**36B**、`docs/contracts/presets.md`：**36B**、`README.md`：**36B**、`docs/guides/dev-product-parity.md`：**38B**。
  - 另：`docs/policy.md` 有效留白 **490B**（15,074 / effMax 15,564B）；根 `AGENTS.md` 留白 **214B**（7,978 / 8,192B = 97.4%）。
- **开发 Skill 预算**：11 份 `.agents/skills/*/SKILL.md` 合计 **57,506 B**（上限 8,192B/篇，最大 `agent-note-definition` 7,080B = 86.4%）。
- **6/17 份未入预算 `AGENTS.md`（合计 23,966 B）**：
  - `_backlog/AGENTS.md`：**6,611 B**（第 1 行自称“薄——这里只路由”，实达根 `AGENTS.md` 的 83%，且存在两处文件内逐字重复：`:36` vs `:42-47`「落地」定义、`:29-34` vs `:57-60` 状态枚举）；
  - `_backlog/_archive/AGENTS.md`（5,719B）、`packages/company-pack/content/wiki-template/AGENTS.md`（5,461B）、`tools/AGENTS.md`（3,670B）、`notes/rejected/AGENTS.md`（1,406B）、`notes/proposed/AGENTS.md`（1,099B）。
  - 另：`docs/reference/package-catalog.generated.md`（9,527B，自动生成物，刻意排除）。

## 二、确证的高危活文档硬错与失活观测器

| 优先级 | 文件与位置 | 确证错误 / 漂移 | 一手真源 |
|---|---|---|---|
| **高** | `checks/lib/entry-probe.ts:158-160` + `Q10`（被 `docs/policy.md:113` `§P7` 引作观测器） | `assertCodingBaseline` 仍查 `'AGENTS.md — 本仓库的入口链'` 与 `'# 梦之队 · 公司手册'`（活跑 100% 必抛错）；`Q10` 仍要已退役脚本 `dag-visual`/`date-rule`；`tests/session/entry-probe.spec.ts:185-187` 靠手写假串 mock-drift 假绿 | 真实 `AGENTS.md:1` 为 `# AGENTS.md — 仓库入口链`；`content/AGENTS.md:1` 为 `# Company handbook`。修为读真文件还能顺手消除 1 条 `testsLiteralsAllow` 豁免（`inline-exemption-registry` **19→18**） |
| **高** | `docs/guides/run-ops.md:49-50` | 指导配置 `team maxMembers`（8）与 `maxMessageBytes`（64KiB） | `vendor/dsh/packages/team/agent-team/src/index.ts:35` `REMOVED_CONFIG_KEYS` 已移除，写入会导致插件不激活 |
| **高** | `_backlog/triggers.md:15-16` | 第 15 行写 `snapshots 体积门禁（≤64M）`（差 32 倍）；第 16 行漏 `触发条件` 格（4 列表格写成 3 格） | `checks/gates/replay-scene-liveness.ts:136-137`：`2M` 总量 / `1M` 收敛 |
| **高** | `docs/guides/publish-handoff.md:88-90`、`docs/contracts/release.md:122`、`.agents/skills/gate-change-definition/SKILL.md:34,49` | 教漏 `<class>/` 写 `notes/implemented/<date>-...md`（撞 `notes-tree`），以及教往 Note `## 验证` 贴 `READY`/红绿输出收据（撞 `notes-format` `verifyReceiptLines`） | `checks/gates/notes-tree.ts` + `checks/gates/notes-format.ts:111-120` |
| **高** | `docs/guides/bootstrap.md:39`、`docs/contracts/repo-hygiene.md:34`、`docs/guides/repo-handoff.md:63` | 3 处过时 `macOS-only CI` / `Linux 缺口` 宣称 | 全部 5 条 `.github/workflows/*.yml` 已跑在 `ubuntu-latest`（`2026-12-26-github-ci-linux-local-macos-split.md`） |
| **中** | `AGENTS.md:6`、`tests/AGENTS.md:5` | 写 `读下方三步`（实 5 步）；标题 `## 三问`（实 4 问） | 同文件正文 |
| **中** | `docs/guides/demo-scenes.md:24`、`docs/guides/multi-human-runbook.md:20` | 孤立悬空重复 `1.`；错引不存在的 `demo.md §前置`（应在 `demo-scenes.md#前置本机`） | 同文件与 `docs/contracts/demo.md` |
| **中** | `docs/contracts/client-ui.md`（L20, 44）、`docs/contracts/demo.md:38-43`、`docs/reference/glossary.md:18` | 写 `关 23 项`（实 30 个 `disabled: true`）、缺 `$DSH_HOME/` 前缀；写旧“交付物三态在 `content/AGENTS.md` / 软隔离 / `$200/月` 在 `kb/org.md`”；旧三页签名（实 2 hub） | `cordis.patch.yml`、`policy-lines.md:11`、`company-tab-registration.ts:82-135` |
| **中** | `.agents/skills/capability-addition-definition/SKILL.md:40`、4 处漂移 `vendor/dsh` 行号、`notes/implemented/process/2026-12-12-company-state-v3-read-side.md` | 引已不存在的旧 2026-11-10 issue 路径；`child-agent.ts:254→249`、`user-questions:140→166`、`AppFrame.tsx:192→282`、`fsio.ts:584`（文件现仅 175 行）；`notes:audit` 报 2 条死路径 | 现行工作树与 `vendor/dsh` |
| **低** | `docs/contracts/delegation.md`（L1, 13, 45）、`docs/guides/orient.md:15`、`docs/guides/release-runbook.md:73`、`docs/contracts/release.md:102`、`docs/testing.md:3` | 标题残留 `0.2.2`、起手命令仍写 `pnpm company`、称“真容器未触发”、裸 `install-manual.ts` 路径错、自标“合同层” | 现行仓内实现 |

### 经红队 A 勘误明确**不修改**的项

1. **`notes/implemented/process/2026-12-25-gate-verdict-and-exemption-governance.md:25`**：`19 条` 完全精确（`tools/lib/core/inline-exemption-registry.ts` = 7+1+4+3+1+3 = **19**，`debt-ceiling.spec.ts:365` 亦断言 `<= 19`）；平面 C 初稿误数为 20，严禁错改。
2. **历史 `notes/implemented/` 时间点快照**（如 `2026-12-21` 的 31 `hostDirectFsAllowlist`、`2026-12-23` 的 267 卡）：记录当时发生时的事实快照，不做无意义回刷；重点修活 `docs/`。
3. **`notes/proposed/architecture/2026-12-18-remote-multi-role-collaboration.md`**：虽 `proposals.ts` 允许 0 篇提案，但 2026-12-26 挂起卡 `_backlog/_archive/suspended_issues/2026-12-21-s4-cloud-remote-deployment-certification.md`（L10, 61）明示须**用户确认后再推动毕业**，且 `_backlog/_archive/` 下有 7 处入链；未经用户明确裁决绝不单方归档。

## 三、根 `AGENTS.md` 与开发 Skill 净减法靶标

- **根 `AGENTS.md`（7,978 / 8,192 B）**：`vendor/dsh` 只读/钉 SHA 出现 5 次，启动口令出现 3 次，多条链接重复 2–4 次；消除冗余可腾出宝贵留白（同时严守 `window-contract.spec.ts`、`vendor-pin.ts`、`layout-block.ts`、`adr-lookup-consistency.test.ts` 与 `digested-baseline.spec.ts` 全部字面/位置锁）。
- **开发 Skill P0 样板精简（经红队 A 精确核定为 6/11，非 8/11）**：`vendor-pin.ts:18-25` 仅要求 `close-out-definition/SKILL.md` 必含 `vendor/dsh` 与 `policy.md#p0-` 链接；以下 6 篇属于纯样板复述，可收为极短单跳指针：`agent-note-definition:44`、`capability-addition-definition:46`、`close-out-definition:33`（保留必含链接仅删重复说明）、`gate-change-definition:39`、`pev-verification:50`、`preset-change-definition:20`。另 3 篇（`company-ui-change-definition:21`、`agent-eval-definition:13,17,41`、`test-asset-definition:23,27`）含领域实质约束，保留。

## 四、`docs/policy.md §P7` 现状与留白约束

- 现有 5 行中 4 行准确，`feature 类任务先 Plan Mode` 行引用的 `entry-probe Q9` 观测器已坏（修完 `entry-probe.ts` 即恢复真实）。
- 盘点出 13 条无机械强制或仅部分检查的常驻规则尚未入表（如任务源自律、长程 goal 停条件、材料性判别、规则代谢、Earn Trust、多人编排、开发侧零弹窗运行时、非卡变更独立盲审、人侧四件套、Kickoff Bar 与两套互斥 `named data shape`、`pipefail`/红先行、同 diff 治理、push 走 443）。
- **预算硬约束**：`docs/policy.md` 仅剩 **490B** 有效留白（15,074 / effMax 15,564B），硬塞 13 行（~1,950–2,300B）会直接击穿 `doc-budget`（甚至超过 hard cap 16,384B）。只宜压缩或外置扩展表至 `docs/reference/`（须用户决策）。

## 五、平面 C 不可破的机械门禁与单测护栏

- **`vendor-pin.ts`**：`docs/policy.md` 4 字面（`## P0 绝对铁律`/`vendor/dsh`/`人类`/`sync-dsh.ts`）；6 个 `CHARTER_ENTRIES` 必含 `vendor/dsh` + `policy.md#p0-` 链接；`AGENTS.md` 必含 ``tag `dsh-v0.3.0-rc.4` `` 与 SHA；非历史行禁旧 `dsh-v*` tag。
- **`doc-budget.ts`**：52 项 ±5% headroom / 20% slack floor；350 字符单行墙；skill ≤8,192B；活跃索引 ≤16,384B。
- **`doc-taxonomy.ts` / `layout-block.ts` / `command-refs.ts` / `nav-count-claims.ts`**：顶层 `docs/*.md` 全从 `docs/README.md` 链出、零指向 `_backlog/`、depth ≤2；`AGENTS.md` 保留 `## ...布局...` 表；`docs/reference/commands.md` 与 `package.json` 56 条脚本双向精确对齐；`content-charter.md` 须从 4 处链入。
- **`notes-supersession.ts` / `notes-format.ts` / `notes-archive-seal.ts` / `proposals.ts`**：`notes/implemented/` 须有 ≥1 活入链，`notes/rejected/` 须有 ≥1 活 `docs/` 入链；活跃 `implemented/rejected` 禁链可剪枝 `_backlog/_archive/`；`## 验证` 禁收据；`notes/archived/` 封存禁改。
- **关键 Vitest 字面锁**：
  - `tests/tools/window-contract.spec.ts:62-101`（`AGENTS.md` 启动口令必须位于 `## 开工最小路径` 之前及全部必需词；`web-window-ops` frontmatter/body 词；`demo-scenes.md` 与 `run-ops.md` 词）；
  - `tests/checks/adr-lookup-consistency.test.ts:20-27`（`AGENTS.md`/`docs/README.md`/`_backlog/AGENTS.md`/`docs/AGENTS.md`/`notes/AGENTS.md` 字面）；
  - `tests/repo/docs/digested-baseline.spec.ts`、`first-run-authority.spec.ts`、`typecheck-coverage-claim.spec.ts`、`live-pointer-paths.spec.ts`、`tests/repo/structure/runtime-layout.spec.ts`、`tests/content/doc-examples-contract.spec.ts`。
