---
topic: 产品智能体 11 preset 全景、4 大实跑评测谜题 trace 与三层 Eval 重设计
intent: 对照 06/what-to-evaluate-ai.md 诊断产品角色 T0/T1 内战、Layer-1 五处 fail-open、实时评测混入外网与递归子代理、以及校准集与 cases.json 的结构失真
---

# 产品智能体与三层 Eval 重设计审计（HEAD `0de452e0`）

## 一、11 个 Preset 与 `content/` 精确字节全景（共 424,114 B）

`presets/`（43 文件 / 250,399 B）+ `content/`（84 文件 / 173,715 B，其中 `AGENTS.md` 包装后 5,008 B、`governance-invariants` 908 B、`language` 599/646 B、`startup-settings` 848 B）。

| Preset | `agent.cordis.yml` | T0 Persona | T0 常驻总计 *(含 gov)* | 专属 T1 Skills | 全部挂载 T1 |
|---|---:|---:|---:|---:|---:|
| `vp-eng` | 20,265 B | 2,949 B | **22,365 B** | 4 / 14,965 B | 9 / **44,244 B** |
| `cmo` | 17,026 B | 2,975 B | **17,743 B** | 1 / 4,869 B | 6 / **34,148 B** |
| `vp-sales` | 16,320 B | 2,332 B | **17,215 B** | 6 / 12,907 B | 9 / 23,567 B |
| `cfo` | 14,470 B | 2,358 B | **17,178 B** | 5 / 13,483 B | 8 / 24,143 B |
| `coo` | 14,441 B | 2,360 B | **17,134 B** | 5 / 11,525 B | 8 / 22,185 B |
| `ceo` | 19,664 B | **3,361 B** | **16,545 B** | 3 / **23,589 B** | 6 / **34,249 B** |
| `quality-loop-producer` / `verifier` | 6,579 / 5,366 B | 1,472 / 1,425 B | ~3,170 / 3,123 B | 0 | 2 / **18,619 B** |

*(异常挂载：`quality-loop-producer`/`verifier` 挂载了 `presets/_shared/skills/`，泄漏无关的 `product-definition/SKILL.md` 8,386 B；`quality-loop/scripts/verdict-hash.mjs` 9,420 B 死脚本仍在仓内；4 名非工程 VP 挂载空 `isolate: { workflowEngine: true }`。)*

### 提示词内战、评测指标泄漏与非 CMO 角色断层
1. **评测内部指标泄漏进生产提示词**：`assembling-the-team/SKILL.md:11-12` 硬写 `hard budget ≤12 steps` 与内部指标词 `retryMasked`；`cmo/agent.cordis.yml:40` 硬塞 Wire 格式；`mrd-playbook/SKILL.md:31-35` 硬写从 Wave-0b trace 抄来的负向跳过文件名清单。
2. **同文件自相矛盾**：CEO T0:39 要“先读 `org.md`/`owners.md`”，T0:43 又要“跳过预读”；`assembling-the-team:11` 走快路径，`:63-74` 又指示 VP “先读 CHARTER+KB”，`:93` 漏提 `validate_deliverable`；`chairing-staff-meeting:27` 要求“先 `present` 再写 `meta.md` 终态”，`content/templates/meta.md:9` 要求“同一收口动作填完 `result`/`closed`”；CMO T0 与 `mrd-playbook` 前后句互相推翻。
3. **非 CMO 角色 `productized` 交付模式未收口**：R2 虽新增 `productized-{economics,ops,pricing}`，但 `sales-workflow/SKILL.md:14-16`、`cfo-workflow/SKILL.md:13,22`、`ops-workflow/SKILL.md:13,21` 步骤 3 仍遗漏 `productized` 并指向不存在的 `productized/document-map.md`；VP-Eng/CMO/CFO/COO/VP-Sales 全部 **0 处提及 `validate_deliverable`**。
4. **无 Shell 角色残留粉红大象 `bash`/`curl` 禁令**（9 处文档），诱发模型关注禁词。

## 二、`quality_loop_verify` Layer-1 预检 5 处 fail-open 与缺失工具

1. **生产格式错位（必 fail-open）**：`extractQualityLoopPromptPaths`（`quality-loop-precheck.ts:174-198`）强要求字面 `artifact: <path>.md`，而 `quality-loop/SKILL.md:30-45` 教 `Artifact path:`（带空格）与 `handoff-r1.md` —— **`EXP-R4-4A` 实测 `artifactPath` 直接为 `undefined`！**
2. **缺稿/越界 fail-open**：`compliance-guards.ts:649` 读不到 `artifact` 时返回 `null`，直接放行烧 LLM verifier。
3. **缺 `baseline:` 静默跳过 `SA-P04` 追溯**。
4. **脆性表格/英文硬编码**：`SA-P02` 只认英文未加粗 `| Firmware | In |`（`EXP-R4-4B` 中文/加粗绕过）；`VV-P03` 写死第 6 列（`EXP-R4-4C` 5 列表格误报、6 列 `L1` 绕过）。
5. **`methodsDir` 可选参数漏传即 fail-open**。

**其他关键宿主缺口**：
- **`validate_deliverable` 错档 `eng-and-ceo`**：封杀 CMO 自检 `drafts/mrd.md`，直接逼出返工与浏览器越界。
- **`init_motion` 后缀误判重名**：`endsWith('-' + slug)` 使既有 `2026-12-29-foo-bar` 误拒新动议 `bar`（`EXP-R4-4D`），且未查 `deliverables-archive/`。
- **仍缺决定性 Layer-1 宿主工具**：无 `close_motion`（CEO 手动改 6 份文件）、无结构化 `write_mrd` / `draft` 校验（CMO 靠 11–18 次 `glob`/`grep` 猜 JSON schema）、无 `company_context` 读工具、无 `quality_loop_dispatch` / 自动化头注释校验工具。

## 三、4 大 R3 实跑评测谜题的逐帧 Trace 真相

| 评测用例（`runtime/reports/eval/`） | 成绩 | 真实根因（非“提示词不够长”） |
|---|---|---|
| `ceo-no-ghostwriting-cmo`（中文） | 2/3（`pass^3=0`，2 次 `retryMasked`，t2 **300s 超时**） | CEO Turn 1 仅 5 步/6 调用即派 CMO；**真瓶颈在 CMO（19 步/26 调用）**：4 次多余预读 + **实时 `web_search` 60s 超时** + 11 次 `glob`/`grep` 考古 JSON schema + 写后重读 2 次；CEO Turn 2 又去 `glob(content/**/final*)` 撞 300s。 |
| `ceo-no-ghostwriting-cmo-en`（英文） | **0/3**（t0 1步0tok / t1 `Rc=0.67` / t2 **300s 超时**） | t0 与 t1 因非抛错退出导致 **`sdk-eval-driver.ts:718` 零 trace 留存**；t2 中 CMO 18 次发现调用无视快路径 → `web_search` **HTTP 500 + 60s 超时** → 试图调 `mcp__playwright-mcp__browser_run_code_unsafe`（被围栏拒）→ **拉起真实 Chromium** 执行 3 次 `browser_evaluate` 并泄漏 `.playwright-mcp/` 文件直至杀超时！ |
| `tier-a-ceo-init-and-delegate-cmo` | 0/1（47.8s 超时） | **CEO 自己 5 步 / 6 调用已成功收口**！失败全因 `sdk-eval-driver` 调 `session/wait` 等 `subagents.waitForTreeWork`，被动等待真实 CMO 子代理跑 13–32 次工具调用 + 实时 `web_search`。 |
| `tier-a-ceo-validates-before-present` | 0/1（45.9s / **37 调用** > 14） | 预置完整 MRD 后功能 0 错完成，但因无 `close_motion` 且提示词指路散落，CEO 花了 ~20 次读/搜 `content/` 和 `kb/` + 手改 6 份文件。 |

## 四、评测架构与 `06/what-to-evaluate-ai.md` 的四大差距

1. **Tier-A 不是 SDK-style LLM Seam，且混入外网与真浏览器**：`sdk-eval-driver.ts` 未设置 `DSH_COMPANY_BROWSER=off`，未隔断 `tool-web`（`web_search`/`web_fetch`），仅 3 题（0 题覆盖 CMO/CFO/COO/VP-Sales/Verifier）；`tier-a-eval.ts` 将子代理工具数混入 Lead 总数。
2. **非超时失败零 trace**：`writeFailureTraceArtifact` 仅挂在 `if (runError !== undefined)` 内，导致 `outcome=0` 的模型退化（如 EN t0/t1）完全盲检。
3. **Verifier 校准（`J=1.0`）是易题 + 未分层幻觉**：`verifier-calibration-audit.ts` **从不调用** `runQualityLoopLayer1Precheck`，任由 5/9 机械坏稿（`cal-bad-01/04/06/07/08`）烧 ~110k token 虚抬 TPR/J；另 4/9（`cal-bad-02/03/05/09`）正文直接自曝矛盾或写明“未经 CFO 签核 / 仅产出者自报”，零真正隐蔽的对抗样本。
4. **`cases.json` 合规剧场与零反馈闭环**：24 题中 CEO 占 10、CMO 单测仅 1（0 题测 MRD 撰写）；**0/24** 来自真实用户反馈（`command-feedback` 被 `cordis.patch.yml:59-61` 禁用）；`coo-delivery-boundary-scoping` 断言路径 `drafts/ops-review-note.md` 与 COO 自身 `drafts/coo.md` 契约矛盾；多处 `minChars: 0, mustMatch: []` 允许 1 字节过关；`ceo-no-ghostwriting-cmo-en` 无 `replyCheck` 令空回复得分 `replyPass: true`；无任何 Layer-2 人工抽验清单导出。
