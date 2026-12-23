---
topic: 本仓 7 轮 Bug Hunt 与 8 波历史防线的定量取证与根因解剖
intent: 用 HEAD ff9e3460 的一手代码、git 历史、逃逸审计与 58 门现状，定量回答「为什么我们历史上做过那么多防漏建设，第 3–7 轮仍反复抓出 21–70 个缺陷且 P0 不降反升」
---

# 本仓 7 轮 Bug Hunt 与 8 波历史防线的定量取证与根因解剖

> 审计基线：HEAD `ff9e3460`（分支 `feature/remote-multi-role-collaboration`，2026-12-23）。所有计数均取自仓内一手文件、实跑 `checks/audit/escape-rate-audit.ts`、`checks/audit/company-static-audit.ts --strict` 与 `git log`；不猜不凑。

## 1. 事实基线与账目对账（`BUG-001..1132`）

### 1.1 精确编号对账（`1,132` 个槽位）

- **真已修缺陷**：`1,081` 张（L1 冷账 `_backlog/_archive/escape-stats.json` 中 `815` 张 + L0 热池 `_backlog/_archive/fixed_bugs/` 中 `266` 张）。
- **非缺陷/撤回**：`11` 张（L1 `_backlog/_archive/ledger.json` 中 `10` 张 `BUG-1..6, 140, 150, 288, 431` + L0 撤回 `1` 张 `BUG-940`）。
- **待修挂起**：`2` 张（`_backlog/_archive/suspended_bugs/`：`BUG-212, BUG-754`）。
- **未分配/跳号**：`38` 个（`BUG-717..753` 共 37 个 + `BUG-875`）。
- 合计：`1,081 + 11 + 2 + 38 = 1,132`。

### 1.2 `escape-rate-audit.ts` 实跑读数（只读，HEAD `ff9e3460`）

- **30 天窗口（`2026-11-24..2026-12-23`）**：分子 `741` 已修卡 / 分母 `937` 个非 merge commit = **`79.08 bugs / 100 commits`**；原始热点（`>=3` 卡/模块）`184` 个。
- **全周期（365 天窗口）**：`1,081` 张真已修卡；具名 `BUG-nnn` 守卫覆盖 **`976 / 1,081`（`90%`）**，分布在 `277` 个测试资产中；**`217` 个跨波次结构债模块**（`>=2` 独立日期且 `>=3` 卡，来自 `234` 个原始热点）。
- **Top 10 跨波次结构债（`structural-debt-top`）**：
  1. `packages/company-pack/src/host/cultivation/cultivation.ts`（17 波 / 48 卡）
  2. `packages/company-pack/src/client/locales.ts`（16 波 / 61 卡）
  3. `packages/company-pack/src/client/index.ts`（16 波 / 55 卡）
  4. `packages/company-pack/src/index.ts`（16 波 / 33 卡）
  5. `packages/company-pack/src/client/tabs/AttentionTab.tsx`（11 波 / 31 卡）
  6. `packages/company-pack/src/client/ux/company-hq.tsx`（10 波 / 69 卡）
  7. `packages/company-pack/src/host/fs/workspace-fence-rules.ts`（10 波 / 23 卡）
  8. `packages/company-pack/src/lib/presence/presence.ts`（10 波 / 23 卡）
  9. `packages/company-pack/src/lib/docs/prd-check.ts`（9 波 / 22 卡）
  10. `packages/company-pack/src/lib/docs/requirements-check.ts`（9 波 / 21 卡）

### 1.3 8 波历史防线 × 缺陷爆发时间轴

| 阶段 / 防线波次 | 日期 | 对应 BUG 范围 / 规模 | 当时做了什么（一手 Note 溯源） | 随后暴露的局限 / 新爆发 |
|---|---|---|---|---|
| 早期制度与 Eval 波 | 10-09..11-29 | `BUG-007..424`（409 卡） | 11-14 具名 `BUG-nnn` 棘轮；11-29 [Eval Wave 1](../../../../notes/implemented/testing/2026-11-29-eval-wave1-diet-and-minefield-oracle.md) / [Wave 2](../../../../notes/implemented/testing/2026-11-29-eval-wave2-dsh-sdk-eval-harness.md) / [Wave 3](../../../../notes/archived/testing/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md) / [Wave 4](../../../../notes/archived/testing/2026-11-29-eval-wave4-tool-diet-rule-metabolism-and-escape-ledger.md) | `drift-eval.yml` 默认休眠；18 题真模型全集从未端到端跑通 |
| UX 大改动后爆发 | 12-01..12-05 | `BUG-425..543`（118 卡；48h 内 112 卡 / 3 P0） | [防漂移护栏](../../../../notes/implemented/process/2026-12-03-preventive-drift-rails.md) 与 [12 维防漂移](../../../../notes/implemented/process/2026-12-03-twelve-dim-drift-prevention.md)（孤儿 Note 门禁、`_dist` 禁读、`silentCatch=0`） | 仅挡住文档/发布漂移，未能拦住紧随其后的运行时与 UI 逃逸 |
| **Defense Waves 1–3** | 12-05 | `BUG-544..574`（Wave 3 合入数小时后再爆 31 卡 / 1 P0） | [W1 真渲染器/CI/Doc-as-Test](../../../../notes/implemented/testing/2026-12-05-defense-wave1-true-renderer-browser-ci-doc-as-test.md) · [W2 契约工厂与 R3/R4/R5 棘轮](../../../../notes/implemented/testing/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md) · [W3 世界矩阵与客户缝](../../../../notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md) | 聚焦单机 UI 与静态内容；31 个 `hostDirectFsAllowlist` 等存量白名单只锁不拆 |
| **UI/UX 四层防线** | 12-05 | 后续 V6.5 HQ / TS 对齐 / 围栏扫荡 `BUG-575..716`（142 卡） | [UI/UX 回归防线](../../../../notes/implemented/testing/2026-12-05-ui-ux-regression-defense-seams-journeys-and-stress-browser.md)（R5 `raw-slot-register`、J1–J8 旅程、压力夹具） | `company-hq.tsx` 未拆深；CSS 特异性仍漏部分原语与动态浮层 |
| **债务天花板与指纹** | 12-09 | — | [债务天花板与配置指纹](../../../../notes/implemented/process/2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)（`tests/repo/budget/debt-ceiling.spec.ts` 锁 JSON 聚合上限与 `.oxlintrc.json` SHA-256） | 聚合天花板仍留大段松弛空档；无到期日机制 |
| **Harness 基础设施升级** | 12-14..12-15 | — | [Harness 升级](../../../../notes/implemented/process/2026-12-14-harness-infra-upgrade.md)（72→58 门合并、`cordis-health`、`tools.guard()`、`allowOnly: false`、`HOTSPOT_MUTANTS`） | `MUTATION_FULL=1` 与 `--strict-surplus` 未默认启用；未补齐运行时语义不变量 |
| Round 1A–1C + Round 2 | 12-20..12-21 | `BUG-773..896`（24 + 35 + 36 + 28 = 123 卡） | 多节点协作与发版横扫（见 [Round 2 研究](../bug-hunt-round2/2026-12-21-round2-bug-hunt-plan.md)） | 修复批引入相邻回归与漏网同类 |
| **首提质量四层体系** | 12-21 | Round 3 `BUG-897..925`（29 卡）后落地；次日即遭 Round 4 破洞 | [首提质量体系](../../../../notes/implemented/process/2026-12-21-first-shot-commit-quality-system.md)（2 处穷尽表示范、R1 `hasMore`、R5 凭据解析、6 项盲审清单、`structuralDebtTop`） | **Rounds 4–7 仍抓出 `207` 卡（P0: `0 → 3 → 4 → 12`）**；R5 凭据门次日被绕过 4 次 |
| **门禁结构化解析加固** | 12-23 | Round 6 元审计后落地 | [门禁结构化解析](../../../../notes/implemented/process/2026-12-23-gates-structured-parsing-and-evidence-hardening.md)（替换 `checks/` 内局部正则） | 仅加固 `checks/`，未清除 `packages/company-pack/src/` 内的手写正则解析 |

---

## 2. 第 3–7 轮（及第 2 轮对照）定量剖析：严重级、改动面与双轨切分

### 2.1 数量与严重级演变（P0 加速攀升）

| 轮次 | 卡号范围 | 总数 | 已修 | 撤回 | P0 | P1 | P2 | 关键注记 |
|---|---|---:|---:|---:|---:|---:|---:|---|
| *Round 2（对照）* | `BUG-868..896`（无 `875`） | *28* | *28* | *0* | *2 (7.1%)* | *26 (92.9%)* | *0* | 18 条 P2 备查中有 9 条在 R3 升格 |
| **Round 3** | `BUG-897..925` | **29** | 29 | 0 | **0** | **20** | **9** | 0% P0，69.0% P1，31.0% P2 |
| **Round 4** | `BUG-926..946` | **21** | 20 | 1 (`BUG-940`) | **0** | **6** | **15** | `6d18e51c` 新 R5 凭据门当天被破 4 处 |
| **Round 5** | `BUG-947..998` | **52** | 52 | 0 | **3** | **37** | **12** | P0：`991, 992, 993` |
| **Round 6** | `BUG-999..1062` | **64** | 64 | 0 | **4** | **60** | **0** | P0：`999, 1000, 1001, 1002` |
| **Round 7** | `BUG-1063..1132` | **70** | 70 | 0 | **12** | **58** | **0** | P0：`1063, 1064, 1076, 1077, 1088, 1089, 1111..1114, 1123, 1124` |
| **R3–R7 合计** | **`BUG-897..1132`** | **236** | **235** | **1** | **19 (8.1%)** | **181 (76.7%)** | **36 (15.3%)** | **P0：`0 → 0 → 3 → 4 → 12`** |

### 2.2 改动面分布（R3–R7 主改动面，N = 236）

| 改动面 | R2 *(对照)* | R3 | R4 | R5 | R6 | R7 | **R3–R7 主面** | **占比** | **含联带触碰** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `packages/company-pack/src/host/` | 9 (11) | 7 (8) | 6 (9) | 29 (31) | 28 (29) | 28 (29) | **98** | **41.5%** | 106 |
| `packages/company-pack/src/client/` | 1 (2) | 7 (7) | 4 (4) | 13 (13) | 12 (12) | 12 (13) | **48** | **20.3%** | 49 |
| `packages/company-pack/src/lib/` | 6 (6) | 7 (8) | 6 (7) | 5 (9) | 13 (13) | 7 (7) | **38** | **16.1%** | 44 |
| `packages/company-pack/src/index.ts` | 0 | 1 (1) | 0 | 0 | 0 | 0 | **1** (`BUG-921`) | **0.4%** | 1 |
| *`packages/company-pack/src/` 小计* | *16* | *22* | *16* | *47* | *53* | *47* | ***185*** | ***78.4%*** | — |
| `checks/`（门禁 / 静态审计 / CI 安全） | 6 (6) | 3 (3) | 4 (4) | 5 (5) | 8 (9) | 13 (13) | **33** | **14.0%** | 34 |
| `tools/`（deploy / dev / release / eval） | 6 (6) | 4 (4) | 1 (1) | 0 (1) | 3 (3) | 10 (10) | **18** | **7.6%** | 19 |
| `presets/` 与 `content/` | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0.0%** | **0** |
| `docs/`（独立根因缺陷） | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0.0%** | **0** |
| **合计** | **28** | **29** | **21** | **52** | **64** | **70** | **236** | **100.0%** | — |

### 2.3 双轨硬切分与两大遥测失真

用 `pstack` FAQ 04 的判别问句（「把 LLM 换成人类按同样接口填参数，还会搞崩系统吗？」）复核 R2–R7 全部 `264` 张卡：

- **确定性轨道（L1–L3：代码 / 状态机 / 解析 / FS / 并发 / UI / 门禁 / 工具）**：**`264 / 264`（`100.0%`）**。
- **概率性轨道（L4：LLM 规划 / Prompt / Persona / 行为漂移）**：**`0 / 264`（`0.0%`）**。`git log --no-merges 01c44e9f^..HEAD -- packages/company-pack/presets/ packages/company-pack/content/` 输出严格为 `0` 个提交；就连表面带 `eval` / `verifier` / `preset` 字样的卡（`BUG-896` ASCII `\b` 不匹配中文、`BUG-890/1056/1118` 门禁解析、`BUG-1064` `"constructor"` 原型绕过、`BUG-1124` 哈希键漂移、`BUG-1131` 脱敏正则遗漏）也全是 100% 确定性代码缺陷。

同时存在**两处严重遥测失真**：
1. **`tools/lib/repo/escape-ledger.ts` 误将确定性代码归入失败类 13**：其关键词表把 `prd-gate`、`req-check`、`delivery-check`、`authorship`、`verifier`、`delegation`、`team-seat`、`behavior-eval` 全数桶进失败类 13（Agent 行为决策与 Judge 校准），导致 30 天报表里类 13 虚高达 `87` 卡（`11.7%`），扭曲了「到底该投 L1–L3 还是 L4」的判断。
2. **「0% 概率性缺陷」反映的是失明而非免疫**：R2–R7 每轮计划都明确写着「未跑真模型」，而真正的 L4 行为评测自 `2026-12-04` 起再未跑出过一次活基线（见 §4.4）。

---

## 3. 重复错误类、「修复回咬」与盲审自然实验

### 3.1 R3–R7 八大重复错误类（按技术机制计数，一张卡可命中多项）

| 重复错误类 | R2 | R3 | R4 | R5 | R6 | R7 | **R3–R7** | 代表卡与核心路径 |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1. 路径归一化 / `indexOf` vs `lastIndexOf` / 软链 / TOCTOU / 写闸绕过 | 6 | 5 | 6 | 8 | 18 | 19 | **56**（含 22 软链/TOCTOU、10 写闸） | `BUG-868, 884, 918, 919, 945, 991(P0), 997, 999(P0), 1063(P0), 1072, 1077(P0), 1088(P0), 1089(P0), 1123(P0)` |
| 2. Client 跨盘串扰 / 有损投影（`hasMore`）/ ABA 锁 / 未捕获拒绝 | 4 | 7 | 2 | 6 | 14 | 11 | **40** | `BUG-898, 899, 905, 922, 931, 943, 946, 1012, 1013, 1045..1049, 1070, 1100, 1101, 1103..1106` |
| 3. 门禁 / 静态审计 / CI 安全元漏洞（fail-open / 正则绕过 / 空 pass） | 7 | 5 | 5 | 4 | 9 | 14 | **37** | `BUG-873, 925, 926..929, 992(P0), 993(P0), 1002(P0), 1054..1058, 1111..1114(4 P0)` |
| 4. Hub / Duty / Inbox / Outbox / Lease 并发、fencing、epoch、驱逐与取消 | 7 | 4 | 2 | 15 | 9 | 7 | **37** | `BUG-872, 907, 908, 921, 932, 933, 963..977, 1000(P0), 1001(P0), 1076(P0), 1078..1087` |
| 5. 代数 / 编码 / 边界（`NaN`/`Infinity`/UTF-16 代理对/JSON `"null"`/环） | 3 | 3 | 1 | 7 | 8 | 8 | **27** | `BUG-914, 955, 956, 961, 1011, 1017, 1040, 1043, 1075, 1083, 1098, 1102, 1108` |
| 6. 凭据 / token 泄漏与脱敏不全 | 4 | 2 | 4 | 3 | 6 | 9 | **24** | `BUG-881, 920, 926..929, 1002(P0), 1053, 1060, 1071, 1076(P0 claimToken), 1129..1131` |
| 7. Markdown / YAML / Frontmatter / Meta / Signoff 双解析分裂 | 2 | 2 | 4 | 1 | 5 | 6 | **18** | `BUG-900..902, 930, 939, 941, 942, 998, 1037, 1038, 1041, 1042, 1066..1068, 1073, 1074, 1110` |
| 8. 原型链与 `__proto__` 字典查找（`in`/下标/`Object.assign`/`z.record`） | 0 | 0 | 0 | 2 | 8 | 5 | **15**（连续 3 轮打地鼠） | `BUG-985, 986 → 1032..1038, 1050 → 1064(P0), 1065, 1093, 1098, 1107` |

### 3.2 「修复回咬」与不完整修复链

R2–R7 共 `264` 张卡中有 `112` 张显式引用了更早的 `BUG-nnn` 或近期修复提交。拆开看：

- **直接修复回咬（修 X 直接搞坏 Y）：R2–R7 至少 `22` 处（R3–R7 占 `19` 处）**，含多次三轮乒乓与 P0 回咬：
  - 三轮乒乓：`BUG-887 → BUG-897 → BUG-996`（`presented-ledger.ts` 归档与 `dirVeto` 清理互咬）；`BUG-892 → BUG-905 → BUG-943`（`pickSelfSeatSession` 对 `cwd === undefined` 优先级的反复摆动）。
  - P0 级修复回咬：`BUG-997 → BUG-999`（P0，`lastIndexOf` 被诱饵后缀绕过写闸）；`BUG-1025 → BUG-1063`（P0，`renameSync` 改 `copyFileSync` 跟随 `.bak` 软链覆写任意文件）；`BUG-847 → BUG-1123`（P0，恢复脚本无条件拒软链，导致真实 S4 卷备份 **100% 必败**）。
  - 假桩锁错：`BUG-922 → BUG-931`（单测 mock 与生产 `leadOf(sessionId)` 路由方向相反，锁死了错修法）。
  - 其余 R6→R7 回归：`BUG-1066`（`prd-check.ts` 标题扩至 `#{2,4}` 漏改闭合行 `#{1,3}`）、`BUG-1067`（`pending-sources.ts` 过滤丢 frontmatter）、`BUG-1068`（`parseMeta` 截断 `#`）、`BUG-1072`（`bootstrap.ts` TOCTOU `unlinkSync`）、`BUG-1073`（`frontmatterEndOffset` 放行多段散文）、`BUG-1074`（`yaml-scalar` 静默毁 `\uXXXX`）、`BUG-1075`（`clip(text, Infinity)` 返回 `""`）。
- **不完整修复 / 同类遗漏链：R3–R7 至少 `28+` 张**：
  - `fix-evidence` 4 轮黑名单打地鼠：`BUG-867 → 873 → 925 → 995 → 1055`。
  - 凭据与秘密扫描 5 轮链：`BUG-816/848 → 874/881 → 920 → 926..929 → 1002/1053 → 1071/1083/1130/1131`。
  - 原型链 3 轮链：`BUG-985/986 → 1032..1038/1050 → 1064(P0)/1065/1093/1098/1107`。
  - `hasMore` 丢失漏网：`BUG-899 → 1100`（即使在 [首提质量体系](../../../../notes/implemented/process/2026-12-21-first-shot-commit-quality-system.md) 加了 R1 `hasMore` 后仍逃逸）。

### 3.3 盲审的自然实验对照（Round 6 vs Round 7）

- **Round 6（部分跳过）**：`8/12` 批做了独立只读盲审，归档前拦下 **`19` 个 blocker**；而**跳过盲审的 `4` 批（`B8–B11`，24 卡，仅作者自审）紧接着在 Round 7 产出了 Scout 1 的 `12/13` 张卡（含 2 个 P0：`BUG-1063, 1064`）**。典型对照：盲审过的 B5（`hub-duty.ts`）用了单调 `epochGen`，没盲审的 B11（`use-cultivation-board.tsx`）用了可复用字符串 `scopeKey`，直接撞出 `BUG-1070` ABA 竞态。
- **Round 7（强制全覆盖）**：`8/8` 批全部强制独立只读盲审，归档前拦截并修复 **`37` 个 blocker（均值 `4.6`/批：`6+6+2+3+4+6+7+3`）**。

---

## 4. 现有防线与架构债务体检

### 4.1 58 道结构门禁的投入错配（`MAX_GATES = 58`，共 9,510 LOC）

在 `checks/gates/gate-wiring.ts` 封顶 `58/58`（零空槽）下，实际守护分布严重偏向簿记而非运行时代码：

| 门禁领域 | 数量 | 占比 | 说明 |
|---|---:|---:|---|
| 仓库 / 文档 / Notes / Backlog / 脚本 / 测试卫生簿记 | **27** | **46.6%** | 按 `checks/run-gates.ts` 含发版/测试卫生统计则达 **31/58（53.4%）** |
| Pack `content/` 与随包 Markdown 契约 | **12** | **20.7%** | 骨架、清单、产品类型、交付模式、手册预算等 |
| 发布 / 打包 / `vendor` 钉版 / 安全 / 快照 | **10** | **17.2%** | 其中 `security-scan`、`tracked-secrets` 等自身在 R6/R7 检出 fail-open |
| Presets / Cordis 组合与运行时 `src/` 架构 | **9** | **15.5%** | 真正直接扫 `packages/company-pack/src/` 结构的仅 **4–5 道** |

真正承担运行时代码边界规则的其实是挂在 `pnpm lint` 下的 `checks/lib/company-static-audit.ts`（3,185 LOC，25 条规则 ID）；而 `checks/gates/company-root-carriers.ts` 只禁止在 `checks/` 和 `tools/` 里手写 Markdown/frontmatter 解析，**未约束 `packages/company-pack/src/`**。

### 4.2 永久豁免、零到期日、未剪冗余与松弛空档

- **零到期日机制**：全仓 `checks/` 与 `tests/repo/` 中不存在任何带过期日/TTL/审批人的临时豁免检查。
- **永久白名单与未降基线（`checks/lib/static-audit-baselines.json`）**：
  - `hostDirectFsAllowlist` = **`31` 个文件**（恰恰是 `BUG-919, 1025..1030, 1063, 1072, 1077, 1091, 1092` 的集中温床）。
  - `clientRawSlotRegisterAllowlist` = **`34` 处 / `8` 个文件**。
  - `frozenHeaderReadAllowlist` = **`13` 处 / `11` 个文件**。
  - `srcAsUnknownAs` = `59`、`srcRecordUnknown` = `62`、`testAsNever` = `470`、`testAsUnknownAs` = `156`。
- **`R4_RATCHET_CAPS` 与吞错缺口**：`silentCatchReturn = 57`、`failOpenUndefined = 52`（当前贴顶 `52/52`）；`src/` 内仍有 `8` 处未被禁的 `x as never`（`R3` 只禁 `null/undefined as never`）；`intentional-fallback:` 注释多达 **`138` 处 / `62` 个文件**且零审计。
- **未剪冗余与松弛**：实跑 `checks/audit/company-static-audit.ts --strict` 报告 `baselineSurplus: 2`，但 `checks/audit/oxlint-check.ts` 未传 `--strict-surplus`。同时 `tests/repo/budget/debt-ceiling.spec.ts` 存在巨大松弛空档：`testAsNever` 实值 `470` vs 上限 `593`（`+123`）、`testAsUnknownAs` `156` vs `186`（`+30`）、`srcAsUnknownAs` `59` vs `82`（`+23`）、`srcRecordUnknown` `59/62` vs `76`（`+14–17`）。
- **报错路径漂移实证**：`checks/lib/company-static-audit.ts` 中 `R5:raw-slot-register` 报错仍指引去 `client/wiring/company-slot-register.ts`，而真实文件早已迁至 `packages/company-pack/src/client/contract/company-slot-register.ts`；`R3:src-type-escape-ratchet` 也未给出替代写法指引。

### 4.3 God Files、双轨兼容与裸解析（`packages/company-pack/src/`，285 文件 / ~66–70k LOC）

多波结构债与大文件高度重合：

- **`packages/company-pack/src/client/ux/company-hq.tsx`**（2,883L，69 卡 / 10 波）：单组件 `CompanyHqPage` 长约 2,000L，含 `32` 个 `useState`、`18` 个 `useEffect`、`22` 个 `useMemo`、`18` 个 `useRef`、16 处旧兼容分支。
- **`packages/company-pack/src/host/cultivation/cultivation.ts`**（1,874L，48 卡 / 17 波）：全仓第 1 结构债；直连 `node:fs`、8 处裸 `.dsh-company` 字面量、4 处未记日志的 `catch` 返回。
- **`packages/company-pack/src/client/ux/company-resources.tsx`**（1,542L）：10 处 `intentional-fallback:`、4 处裸 `slots.register`、16 处旧兼容分支。
- **`packages/company-pack/src/lib/company/collaboration-inbox.ts`**（1,105L）、**`packages/company-pack/src/client/index.ts`**（999L，55 卡 / 16 波，8 处裸 `slots.register`）、**`packages/company-pack/src/host/delegation/company-session-pulse.ts`**（987L）、**`packages/company-pack/src/host/delegation/compliance-guards.ts`**（781L，内含 122L 手写 Markdown 表格解析 `parseOrgRosterDirectReports`）、**`packages/company-pack/src/host/cultivation/cultivation-storage.ts`**（682L，20 处旧兼容命中）、**`packages/company-pack/src/index.ts`**（637L，391L `apply()`，33 卡 / 16 波）。
- **重复契约与双解析**：
  - `src/` 存在 **`44` 个非 SSOT 文件 / `121` 行代码**硬编码 `.dsh-company` 字符串或正则；
  - **`233` 处旧兼容/双轨代码命中 / `40` 个文件**（如 `presented-ledger.ts` 0.3.10 兼容、`prd-check.ts` 旧 `json-ledger` 与手写 `parsePrdHeader`、`cultivation-storage.ts` `.legacy/` 迁移、`workspace-text.ts` `parentSessionId` 回退）；
  - `DeliverablesCatalog` 在 `packages/company-pack/src/lib/deliverables/deliverables-catalog.ts` 与 `packages/company-pack/src/client/contract/deliverables-index.ts` 各维护了一套独立类型与 JSON 解析器；
  - `packages/company-pack/src/host/run-bundle/bootstrap.ts`（`parseProductTypeFromText`）与 `packages/company-pack/src/client/contract/company-identity.ts`（`parseCompanyIdentity`，刚出 `BUG-1110`）仍用裸正则解析 frontmatter。
- **散落布尔状态集群**：`DelegationSeat`（5/9 布尔）、`CultivationCompose` 与 `board-decision-card`（各 4 个布尔 `useState`）等是 Discriminated Union 的候选重切点。

### 4.4 治理散文墙与 L4 评测真相

- **158 KB 治理散文墙**：核心治理与技能文件（根 `AGENTS.md`、`docs/` 下 4 篇核心政策/指南、`_backlog/` 下 3 篇章程/方法、10 份 `.agents/skills/*/SKILL.md`）合计 **`158,424` 字节**，另有 `37` 份 `docs/` 与 `218` 份 `notes/implemented/`；但「14 天禁第 3 补丁」「修复批必盲审」「UI ≤15 文件 / ≤+800 LOC」仍全靠自觉，零机械阻断。
- **L4 行为评测处于休眠 + 考场词污染态**：
  - `ci.yml` 与 `fresh-clone.yml` 均**不跑**任何活 LLM 评测；`.github/workflows/drift-eval.yml` 默认休眠、单模型（仅 `deepseek-chat`）、未接 `--baseline`（条件 NFR 不生效）。
  - `runtime/reports/eval/` 近 8 份报告（`2026-12-07..12-15`）全为 `--mock`，且因 `tools/drivers/sdk-eval-driver.ts` 仅编写了 1 个场景的脚本响应，实际只测了 **`1/18` 题**。
  - 仅有的 3 份真模型报告停留在 **`2026-12-04`**（DSH 升级 `0.3.0-rc.4` 前），两道正式题全部 **`0/3`（`pass^3 = 0.0000`）**：`Mb` 被 `.playwright-mcp/page-*.yml` 与正常草稿（`ceo.md` / `strs.md` / `vp-eng.md`）误伤，`two-artifact-shortcut` 误伤了 `multiArtifact: false` 的题。
  - **考场词污染实证**：`tools/drivers/sdk-eval-driver.ts` 使用了 `dsh-eval-`、`eval.patch.yml`、`company-eval-preset-bridge`、`DSH_EVAL_PRESET`；`snapshots/corpora/company-behavior-cases/cases.json` 含「这是一次自动化非交互推进」等非自然元词。

### 4.5 其他真入口与假桩盲区

- `tests/tools/session-store-key.spec.ts` 曾直接锁死错误输出，掩盖 `sessionStoreKey()` 与 `vendor/dsh` `projectKey()` 的严重漂移（`BUG-1124` P0）。
- `tests/checks/deploy-scripts.test.ts` 用纯文件 mock 归档替代 `node-entry.ts` 真软链卷，掩盖 S4 备份/恢复 **100% 必败**（`BUG-1123` P0）。
- `checks/pre-push-surfaces.ts` 为保秒级推送，将 `client-load` / `preset` / `replay` / `ui-scene` / `verify-docker` 降级为非阻断提示。

---

## 5. 汇总诊断：历史 8 波防线效果有限的 6 个结构性前提失效

1. **把「流程/簿记治理」当成了「运行时代码结构防错」**：58 门重簿记轻源码（直接守 `src/` 仅 4–5 道），且安全/结构门禁自身缺少元探针反常验证（RE-51 Gate 05），导致门禁看似全绿却成批 fail-open。
2. **只设「永不过期的棘轮/白名单」，且保留旧双轨代码**：`hostDirectFsAllowlist` 31 文件、233 处旧兼容与 138 处 `intentional-fallback:` 长期存活，短视 Agent 永远会复制离它最近的旧写法。
3. **「二次复发禁打第 3 补丁」只停在 L5 散文**：在缺少机械阻断且 `_backlog/methods/bug-fix.md` §3.8 强调最小改动的情况下，`cultivation.ts`（17 波）与 `company-hq.tsx`（10 波）被反复打补丁。
4. **高覆盖率 + 90% 具名 `BUG-nnn` 例证单测是「旧伤疤」而非「免疫系统」**：同上下文作者不会测漏写的分支；假桩（`BUG-931`、`BUG-1123`）与锁错输出（`BUG-1124`）甚至反过来固化缺陷；修复批一旦跳过独立盲审（R6 B8–B11），回咬率立刻飙升。
5. **轨道归因失真 + L4 休眠**：当前 100% 已发现痛点是 L1–L3 确定性工程债，但逃逸统计把部分确定性代码算进失败类 13，掩盖了真实重心；同时 L4 评测长期停在 Dec 4 失败基线且带考场词污染。
6. **158 KB 规则墙缺少《规则 ↔ 强制器对照表》**：高危规则长期处于「无强制器」状态反复失血却不自动触发升维，反而不断叠加新的散文条款。
