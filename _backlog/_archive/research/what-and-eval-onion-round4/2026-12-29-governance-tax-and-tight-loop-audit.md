---
topic: 57 门分类耗时、215.5 KB 指令税、doc-budget 窒息与反馈环审计
intent: 量化 R1–R3 之后仍运转的元治理税、门禁重叠、规则矛盾、Notes 漂移与提速空间
---

# 元治理税、57 门全景与紧反馈环审计（HEAD `0de452e0`）

## 一、57 门全量四桶分类与实测耗时

总计：**57 门 / 9,843 LOC / 517 KB**（另加 `checks/run-gates.ts` 497L、`checks/pre-push-surfaces.ts` 481L、`checks/lib/` 8,844L 含 3,928L `company-static-audit.ts`）。全量 `pnpm verify`：**46.15s 冷态 / 30.30s 热态执行**。

| 桶 | 门数 | 占比 | LOC | 代表与耗时 |
|---|---:|---:|---:|---|
| (a) 产品/运行正确性与安全 | 19 | 33.3% | 4,231 | `cordis-health`(4.43s)、`company-root-carriers`*(2.43s)、`tracked-secrets`(2.41s)、`preset-required-config`(2.15s) |
| (b) 架构/类型/依赖边界 | 3 | 5.3% | 379 | `preset-row-deps`(0.42s)、`src-layering`(0.35s)、`client-halves` |
| (c) 仓库簿记/MD/Notes/Backlog/卫生 | **28** | **49.1%** | 3,921 | `retired-path`(3.29s)、`fix-evidence`(2.83s)、`bare-path`(2.24s)、`md-links`(2.01s)、`backlog-liveness`(1.29s)、`guard-red-record`(0.91s) |
| (d) 发布/Vendor/可移植 | 7 | 12.3% | 1,312 | `pack-shape`(1.51s)、`tracked-portability`(1.00s)、`vendor-pin`(0.33s) |

*(注：*`company-root-carriers` 为宿主写围栏与脚本 AST 原语扫描混合门；(c) 桶合计占热态门禁耗时 **~14.7s / 30.3s = 48.5%**；若剔除 3 门夹具门，纯散文/簿记门仍占 **25/57 = 43.9%**。)*

### 重叠、形式主义与 `MAX_GATES=57` 挤压效应
1. **`md-links` 双重扫描真相（已实证修正）**：R3 W1 将 `link-debt` 并入 `md-links` 后，仍分别跑 `validateMarkdownLinks`（403 文件 / 2,453ms）与 `checkLinkDebt`（507 文件 / 323ms）；因 `astCache` 热命中，合并去重仅省 ~323ms，且须保留多出的 104 份 tracked `.md`（非 `sourceMarkdownFiles` 范围）校验口径。
2. **7 个平行死路径/指针扫描器**：`md-links`、`bare-path`、`retired-path`、`shipped-links`、`pack-content-paths` + `live-pointer-paths.spec` + `navigation-assets.spec`。
3. **写围栏重叠**：`company-root-carriers` 与 `company-static-audit` R5 双重管理宿主写白名单。
4. **低信号/仪式门禁**：`gate-wiring.ts:31-32` 自承 `// 负例留证` 是可伪造的声明注释；`guard-red-record`（0.91s）对已入 `bug-graduation.json` 者仍扫注释；`nav-count-claims`、`role-count-claims.spec`、`live-declarations.spec` 硬锁 2026-11 历史散文句；`doc-taxonomy` 查字面 `"不属于这层"`；`ledger-participation` 仅查 gitignored 本地盘（CI 永远 `SKIP`）；`fix-evidence`（2.83s）每次 `verify` 都重扫 58 张已结冷卡 git 历史。
5. **上限挤压外溢**：`tests/repo/` 已堆积 **64 个隐形元门禁 spec**（连同 `tests/checks/` 34 个，合计 98 个元治理测试 / 20,839L）。

## 二、215.5 KB 指令税与 5 处直接矛盾

| 组 | 文件 | LOC | 字节 |
|---|---:|---:|---:|
| 7 份核心 `AGENTS.md` | 7 | 277 | **30,219 B** |
| `CODING_STANDARDS` / `GLOSSARY` / `policy` / `testing` / `dev-loop` | 5 | 382 | **45,787 B** |
| 11 份 `.agents/skills/*/SKILL.md` | 11 | 436 | **49,855 B** |
| `_backlog/README.md` + 10 份 `_backlog/methods/*.md` | 11 | 743 | **89,673 B** |
| **合计（不含 `tests/README.md`、`notes/README.md`、`checks/README.md`）** | **34** | **1,838** | **215,534 B** |

*(对照：本机全部 28 个全局 Matt Pocock 技能总计仅 **131,563 B**。)*

### 核实存在的 5 处直接矛盾 + 粉红大象/No-op 淤泥
1. **`CODING_STANDARDS.md` 加载时机冲突**：文件头与 `AGENTS.md` 规定“仅审查态加载”，`docs/guides/dev-loop.md:54` 却写“写第一行代码前先读 `CODING_STANDARDS.md`”。
2. **原型留删冲突**：全局 `prototype/SKILL.md` 与 `_backlog/methods/requirements-probes.md:27` 要求“在侧分支留作一手证据”，`docs/guides/dev-loop.md:45` 与 `test-asset-definition` 要求“放 `runtime/tmp/` 用完即删”。
3. **过期指针与天花板**：`preset-change-definition/SKILL.md:16` 指向已搬空的 `dev-loop §5`；`_backlog/methods/story-charter-exploration.md:23` 仍写 `Gate ceiling is 58`（实为 57）；`_backlog/methods/README.md:61-75` 仍钉过期外部 fork SHA；`validation-judgment.md:30` 沿用 4 轴而非 §P5 的双轴盲审。
4. **裸行数 KPI 复燃**：`company-ui-change-definition/SKILL.md:12` 仍写 `≤ 15 文件且 ≤ +800 行`，违背 R3 在 `CODING_STANDARDS.md:13` 与 `docs/policy.md:30` 立下的禁令。
5. **`What 契约` 零强制与 `§P7` 漏账**：`What 契约` 全仓仅 3 处散文提及，0 门禁 0 测试检查，唯一活跃 RFC（`2026-12-18-remote-multi-role-collaboration.md`）无此节；`docs/policy.md` §P7 仅列 5 条无强制规则，漏登 10+ 条（含 `What 契约`、双轴盲审、`CODING_STANDARDS`、`GLOSSARY`、`Replace, don't layer`、6 行收尾回执等）。
- **粉红大象与重复样板**：11 份开发 skill 含 **83 个强否定词**（`gate-change-definition` 16、`agent-eval-definition` 14、`pev-verification` 14）；9/11 份重复粘贴已被 hook 硬守的 §P0 `vendor/dsh/` 模板句；`web-window-ops` 启动口令在 3 处重复。

## 三、`doc-budget` 窒息与 `notes-supersession → docs/` 毒循环

- **活跃 `notes/implemented/` 反增 `250 → 272`**：尽管 R3 封存了 28 篇 R2 日志，12-28/29 新建 27 篇（仍留 **18 篇 `docsRefs=0` 的 `r2-w*` 活跃 Note**！）；其中 **58.5%（159/272）** 归属元治理/工具/文档/测试，**72.1%（196/272）** 漂移（`notes:drift` 实测热跑 **35.2s**、冷跑 **2m39s**）。
- **`notes-supersession` 强制入链挤爆 `docs/`**：`docs/testing.md` 被迫塞入 26 条 Note 链占 **2,437B（23.0%）**，可用余量 **0B**；`docs/contracts/host-and-lib.md` 15 条占 **1,393B（25.5%）**，余量 **12B**。
- **52 份受管文档 94.4% 满载**：**26/52（50%）≤100B 可用余量**，40/52（76.9%）≤300B，`docs/testing.md` 被迫缩成 `[盲校] · [右头防漏] · [ev]` 暗语。

## 四、实际反馈环耗时（为什么达不到“亚 2 秒紧红循环”）

| 回路 | 实测耗时 | 瓶颈根因 |
|---|---:|---|
| `pre-commit` | 1–3s | 仅查 `vendor/dsh` + staged `oxlint`（健康） |
| `pnpm verify --only doc-budget` | **1.47s–2.67s（冷态 9.39s）** | `run-gates.ts` 过滤前强行 `Promise.all` 预载全部 57 门（含 TS 编译器） |
| `pnpm verify`（`pre-push` 必跑） | **30.3s 热 / 46.2s 冷** | 连 1 行 docs-only 推送也全跑 57 门 |
| `pre-push` 代码改动 Wave 1 + 2 | Wave 1 串行 15–35s；≥10 文件退化 **92–168s** 全量 Vitest | Wave 1 串行跑 `typecheck → lint → dup → smoke:fast → test:checks` |
| `pnpm notes:drift` | **35.2s 热 / 2m39s 冷** | 544 次同步逐文件 `git log -1` |
