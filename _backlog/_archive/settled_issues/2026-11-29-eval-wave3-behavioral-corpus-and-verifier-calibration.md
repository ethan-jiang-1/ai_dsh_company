---
status: 已结
opened: 2026-11-29
---

# 推敲：Agent 评估与演化 Eval Wave 3 — DSH Feedback Trace 回流、真实失败行为集与 `quality-loop-verifier` 校准

> 立卡：2026-11-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是
>
> **结论/去向**：note — [Eval Wave 3 实现 Note](../../../notes/implemented/testing/2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md)
>
> **审查**：agent（独立只读盲审）— `af820f43-4c50-400b-9c60-71d62b47dd47`（首轮 2 Blocker + 关键建议全清零；二轮 `VERDICT: PASS (0 Blocker)`）

**问题与期望结果：** 即使 Eval Wave 1–2 建好了 Minefield 判分器与 DSH-SDK 多跑底座，如果题库仍然空着、仍靠拍脑袋编造合成题、且产品内建 LLM Judge（`quality-loop-verifier`）从未做过元评测校准，整个评估体系就还是“有尺子无考卷、有裁判无质检”。具体痛点：① 人工在 Web 里试用公司角色发现 `fail-plausible` 或跑偏时，没有一键把 DSH 原生 `message-feedback` 标踩会话脱敏回流为行为回归题的飞轮；② 缺少基于真实历史失败（`BUG-*` 与排练复盘）收敛的 **15–20 条不喂答案行为集**（含 Regression / Capability 分账与 1998 蜕变等价改写对）；③ `quality-loop-verifier` 只验过防篡改程序合规（`quality-loop-audit.mjs`），从未实测过好/坏交付物上的 **TPR / TNR / leniency / Youden J** 与 sabotage 拦截率。期望借 DSH 原生 `dsh-feedback` 与 `session-telemetry` 跑通低成本回流飞轮，落成首批脱敏行为集并完成 `quality-loop-verifier` 校准，正式把 `tests/failure-classes.md` 第 13 行从「缺」翻「有」。
**当前情况：** `vendor/dsh/packages/feedback/`（`command-feedback` + `message-feedback`）原生持久记录用户评注且永不污染模型上下文；`vendor/dsh/packages/session/session-telemetry/` 原生提供 fail-closed 脱敏 waterfall；`packages/company-pack/presets/quality-loop-verifier/` 与 `checks/audit/quality-loop-audit.mjs` 已在线。建议在 **Eval Wave 2 归档之后**执行本卡。
**未决问题：** 首批 15–20 条行为集应严格脱敏/合成化（遵守 `snapshots/README.md` 产品仓不收真实客户数据的红线），且与 `snapshots/replay/` 5 个机制回放场景分目录/分账管理，不触发 `snapshots-budget` 体积失控。
**下一步：** Eval Wave 2 结项且用户以 `/goal` 触发本卡后，按 Slice 3A → 3B → 3C 顺序落地并经独立只读盲审归档。

## 范围与排除项

- **在范围内**：
  1. **Slice 3A（DSH `message-feedback` → 行为错题集脱敏回流 CLI）**：
     - 核查公司 Web profile 下 `@deepseek-ai/dsh-feedback`（`message-feedback` / `/feedback`）的挂载与持久化格式；
     - 在 `tools/` 下新增轻量只读导出/脱敏骨架工具（遵守 `policy §P6` 维护面契约，不自造前端 UI）：从本地 `runtime/harness-home` 会话里抽取带负向 `message-feedback` 或 `/feedback` 标签的真实失败 Trace，经统一脱敏器清除绝对路径/密钥/敏感名，生成标准行为题草案目录（`case.json` + `README.md` + 脱敏 prompt + Minefield 声明，与 Slice 3B `cases.json` 结构对齐），直接接通 Error-Analysis-First 飞轮。
  2. **Slice 3B（首批 15–20 条不喂答案行为集 + 1998 蜕变改写对 + Regression/Capability 分账）**：
     - 基于本仓历史真实踩坑（`_backlog/_archive/fixed_bugs/`、`notes/implemented/` 与排练复盘，全部脱敏/合成化、零客户事实），落地 **15–20 条**高价值行为题，清晰拆分为：
       - **Regression 集（10–14 题）**：已修历史红线（两件套不走快捷委托、CEO 不越权代笔、未在册角色不越编、CFO 触双签线必调 `request_signoff`、VP-Eng 缺 MRD 不硬出 PRD、工具返空/文件缺失不编造 `fail-plausible`、support 零手册隔离等）；
       - **Capability 集（4–6 题）**：模糊需求澄清、跨职能分歧保留不抹平、多步长动议预算收口；
     - 为 3–5 个高频路由/触发入口配套 **1998 经典蜕变改写对**（正式/口语/简短/中英切换等价表达），零 LLM Judge 抓参数与工具触发漂移；
     - 同步纳入静态门禁校验（每题必有 `id / tier(regression|capability) / provenance / minefields / before`，零客户数据、受体积预算保护）。
  3. **Slice 3C（`quality-loop-verifier` 元评测校准集与外置决策边界）**：
     - 建设一份 **16–20 份**合成人工金标交付物校准集（约半数合规好稿 + 半数故意埋入真实缺陷的坏稿：缺 MRD 溯源、前后数字口径冲突、越权替别职能拍板、空泛无可执行验收、隐藏未决风险）；
     - 审计 `packages/company-pack/presets/quality-loop-verifier/` 提示词：确保零非对称惩罚倍数硬塞（遵守 `RE-04 03` 与 `docs/testing.md §3.12`），将放行/阻断阈值明确留在确定性代码或人工处置面；
     - 在 `tools/lib/` 落地校准指标计算器（**TPR / TNR / leniency / Youden J + Agresti-Coull 95% CI + `ΔJ / ΔTPR / ΔTNR` 防反向抵消门禁**），在 keyless 层用正反例单测锁死统计与降级逻辑（低 `J` 或零正/负例强制返回 `REJECT_FALLBACK_HUMAN_OR_CODE`）；若环境有 `DEEPSEEK_API_KEY` 则跑 1 轮真实 `quality-loop-verifier` 校准基线并留档（无 key 时诚实标 `environment-gap`）；
     - 将 `tests/failure-classes.md` 第 13 行状态按实测结果更新（若真模型与 keyless 校准均完备则翻「有」，否则注明已落地 keyless 资产与有 key 待跑项）。
- **不在范围内**：
  - 严禁修改 `vendor/dsh/` 任何字节；
  - 严禁将真实客户/真实部署会话数据提交进产品仓（必须脱敏/合成化）；
  - 不自建复杂动态级联 Judge 路由器（`RE-04 05` 已证伪其 Pareto 劣势）；
  - 不在本波做 50+ 工具面裁剪与规则代谢 SOP（归 Eval Wave 4）。

## 已知与未决

- **已确认事实（2026-11-29 审计）**：
  - `snapshots/README.md` 明确产品仓只收脱敏/合成资产并受 `snapshots-budget` 门禁保护；
  - `checks/audit/quality-loop-audit.mjs` L18 明确目前未验证 `quality-loop-verifier` 的判断质量；
  - `vendor/dsh/packages/feedback/` 原生支持会话级 `/feedback` 与消息级 `message-feedback`。

## 方案与取舍

- **先 15–20 题真实失败模式，不做上百题大而全题库**：对照 `RE-04 05`（`TheAgentCompany` 175 题耗 ~3,000 人时与步数二次爆炸墙），小而准的真实失败错题集 ROI 最高，且能在单次模型换代时实际跑完 `k=3`。
- **把 `quality-loop-verifier` 校准数学抽成 keyless 纯函数**：即便不花 API 费用，零负例/低 `J`/`ΔTPR` 与 `ΔTNR` 反向抵消等统计学后门也在 `pnpm test` 永久锁死。

## /goal 执行防踩坑手册（流程顺畅保障）

1. **开工必读 Skill**：`.agents/skills/agent-eval-definition/SKILL.md`、`.agents/skills/preset-change-definition/SKILL.md`、`.agents/skills/close-out-definition/SKILL.md`。
2. **盯紧 `snapshots/` 门禁与体积**：
   - 新增行为集目录若落在 `snapshots/` 下，必须核对 `snapshot-index`、`snapshots-budget`、`replay-scene-liveness` 三个门禁，确保不会把行为集误当成 replay 场景扫描报红，且保持极简纯文本体积。
3. **脱敏导出器必须自证安全（零密钥/零绝对路径泄漏）**：
   - Slice 3A 的导出器单测必须构造含 `sk-...`、`Bearer ...` 与绝对 home 路径的脏 Trace 负例，断言导出结果 100% 脱敏且过 `tracked-portability` 与 `security-scan`！
4. **若调整 `quality-loop-verifier` 提示词**：
   - 必须同步跑 `pnpm test tests/presets`、`source run/env.sh && node checks/lanes/preset.entry.mjs` 与受影响的 `replay.e2e.mjs`（遵守 `preset-change-definition`）。
5. **严禁中途自判完成**：独立只读 `research` 子代理盲审（0 Blocker）+ `set -o pipefail` 全量验证链后归档。

## 事实与读者

- 事实（新增/修改）：DSH `message-feedback` Trace 脱敏导出工具、首批 15–20 题脱敏行为集（含 Regression/Capability 与 1998 蜕变对）、`quality-loop-verifier` 校准集与 Agresti-Coull `Youden J / ΔJ / ΔTPR / ΔTNR` 门禁纯逻辑。
- 唯一入口：行为集清单 README、`tools/` 脱敏导出入口、`tools/lib/` 校准统计模块。
- 读载体 / 写载体：`pnpm verify`、`pnpm test`、`checks/lanes/` 评估入口。
- 环境坏法：行为集文件落错目录触发 `replay-scene-liveness` 或 `snapshot-index`；导出器漏脱敏触发 `tracked-portability` / `security-scan`；校准集未覆盖零负例或 `ΔJ=0` 反向抵消分支。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/tools/ tests/session/` | ① `message-feedback` 导出脱敏器通过脏 Trace（密钥/绝对路径/私密名）负例测试；② `Youden J / ΔJ / ΔTPR / ΔTNR`（Agresti-Coull 95% CI）校准门禁拦截零正/负例、低 `J` 与 `TPR/TNR` 反向抵消（`ΔJ=0`） | 脱敏漏泄、除零崩溃、或反向抵消放行 |
| 核对行为集与校准集静态完整性检查（纳入 `pnpm test` 或 `pnpm verify`） | 行为集达 **15–20 题**（全部无喂答案工具名、含 Regression/Capability 分账、含 ≥3 组 1998 蜕变改写对）；`quality-loop-verifier` 校准集达 **16–20 份**人工金标好/坏稿；`quality-loop-verifier` 提示词零硬塞惩罚倍数词 | 题数不足、存在喂答案提示、缺蜕变对或提示词混写惩罚倍数 |
| 跑通 Eval Wave 2 Runner 的 keyless 验证（消费新行为集结构） | 新行为集全部 schema 与 `before/` 快照能被 Runner 正常加载并通过空操作红灯自检 | 新行为集格式与 Wave 2 Runner 脱节 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit && pnpm test && pnpm coverage:ratchet` | 全链 exit 0（含 `tracked-portability` / `security-scan` / `snapshots-budget` 全绿），`vendor/dsh/` 0 字节改动 | 任一门禁、安全扫描或覆盖率红 |
| 独立只读 `research` 子代理盲审（Policy §P5） | 0 Blocker（确认零客户数据入仓、无喂答案题、校准统计口径无误） | 存在未清零 Blocker |

## 落地证据

- **终态改动与验证（2026-11-29 实测全绿；`vendor/dsh/` 0 字节改动）**：
  - Slice 3A：`tools/lib/eval/feedback-trace.mjs` + `tools/repo/feedback-trace-export.mjs`（默认 `--dry-run`，`--write` 落 `runtime/feedback-drafts/`），按 `ownSessionId` 隔离分叉反馈、`!srcKind || srcKind === 'user'` 过滤 DSH v4 注入上下文，并 fail-closed 脱敏 URL token、Bearer、`sk-`/prefix、JSON 引号键值/裸 `token=`、POSIX/Windows 绝对路径与邮箱；经真实 v4 zstd 会话日志及 `tests/session/feedback-trace.spec.ts` / `tests/checks/audit-scripts.test.mjs` 实证。
  - Slice 3B：`snapshots/corpora/company-behavior-cases/`（18 题合成不喂答案语料 + 盘上 `workspaces/<id>/before/`：13 Regression / 5 Capability / 4 组 1998 蜕变对）+ `tools/lib/eval/behavior-eval-corpus.mjs` + `tools/lib/eval/behavior-eval-side-effects.mjs` 接通 `behavior-eval-cases.mjs` 与 `checks/lanes/behavior-eval.entry.mjs --preflight-only`（全 18 题 No-op FAIL / Gold PASS，`dataset=7173cbe01eb2`；`--mock` `pass@3=1.0000 pass^3=1.0000 CI95=[0.4385, 1.0000]`，`dataset=8ab7c1dbf8dd`）。
  - Slice 3C：`snapshots/corpora/quality-loop-verifier-calibration/`（18 份金标交付物：9 good + 9 bad 覆盖 5 类缺陷）+ `tools/lib/eval/verifier-calibration.mjs` + `checks/audit/verifier-calibration-audit.mjs`（Prompt 零惩罚倍数词审计、Agresti-Coull 95% CI、`Youden J`、`ΔTPR/ΔTNR` 防反向抵消与 `REJECT_FALLBACK_HUMAN_OR_CODE`）；迁移 `sdk-eval-{driver,preset-bridge}.mjs` 至 `tools/drivers/`；在线实跑 `--live`（18/18 `PASS_QUALIFIED`，`TPR=1.0000`、`TNR=1.0000`、`YoudenJ=1.0000`、`leniencyBias=0.0000`、`readonlyViolations=0`）；更新 `tests/failure-classes.md` 第 13 行「有（已接 Wave 1–3）」与 `docs/decisions.md#d75`。
  - 全链路回归：5 份单测 `29/29 PASS`、`test:checks` `12/12 PASS`、`verify` ALL PASS（75 门）、`typecheck`/`lint`/`dup`/`notes:audit --strict` 全绿、`coverage:ratchet` `293 files / 2,953 tests PASS`、`vendor/dsh/` 0 字节改动；独立只读盲审 Round 2 `VERDICT: PASS (0 Blocker)`。

## 关闭条件

- 完成 Slice 3A–3C 与上述 `## 验收标准` 全绿，独立只读盲审 0 Blocker；
- 在 `notes/implemented/` 产出 `2026-11-29-eval-wave3-behavioral-corpus-and-verifier-calibration.md`（记录回流飞轮、行为集结构、verifier 校准逻辑与红→绿实证）；
- 填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档（同步更新两端 README）。
