---
topic: 二轮（9b4a674a..8092e5d6）尸检：133 次提交时间账、反深化自供状、3 处半接线与 Goodhart 激励机
intent: 用 HEAD 8092e5d6 的受控前后对照证明二轮为何越改越肿、并定位制造假进度与遗漏高危漏洞的激励与校验机制
---

# 二轮尸检与 Goodhart 激励机器（`9b4a674a` → `8092e5d6`）

> 基线：2026-12-29 HEAD `8092e5d6`；对比起点：`9b4a674a`（二轮开始前）。全部数字均为 A 级一手复测。

## 一、二轮受控实验前/后对照

二轮本意是“减负松绑 + 深化 Seam + `Replace, don't layer` + 救活产品智能体”。实跑 16.8 小时、133 次提交后的真实仪表盘：

| 指标 | 二轮前（`9b4a674a`） | 二轮后（`8092e5d6`） | 变化方向 |
|---|---:|---:|---|
| 活跃 `notes/implemented/` | 250 篇 | **296 篇**（+46 篇 R2 切片 Note，99,382 B） | 反向膨胀（`process/` 144 篇 = 48.6%） |
| `pnpm notes:drift` 漂移数 | 178 篇 | **186 / 296 篇**（62.8%） | 绝对值上升 |
| 波次/拆分/合并/收口施工日志 Note | 65 篇（26.0%） | **79 篇（26.7%）** | 占比未降 |
| `checks/lib/coverage-baseline.json` 键数 | 395 | **414**（`src/` 293 + 非 `src/` 121；stmt≥95% 296 / br≥90% 265 / 4 豁免） | 棘轮更细更硬 |
| `tests/` TS/TSX 文件与总 LOC | 488 份 / 151,428 LOC | **517 份**（462 spec + 34 check test）/ **153,049 LOC** | 反向膨胀（`src/` 2.14×） |
| `tests/ -> src/` 直接扇出 | 253/274（92.3%） | **252/292（86.3%，867 条直连边）** | 仅因 `src/` 多出 17 个文件稀释分母 |
| `company-hq.spec*` 家族体量 | 1 文件 / 7,093 LOC | **8 文件 / 7,347 LOC（+254 LOC）** | 切碎且变长 |
| `checks/lib/bug-graduation.json` 条目 | 不存在 | **`entries: []`（0 次使用）** | 6+4 轮盲审建成却零消费 |
| `packages/company-pack/src/` 体量 | 275 文件 / 70,939 LOC | **292 文件（+17）/ 71,666 LOC（+727）** | 文件更碎、总行反增 |
| `company-hq.tsx` 行数与 hooks | 1,073L / 58 hooks | **997L / 61 hooks**（11/9/9/14/18） | 压线过关但复杂度升高 |
| `cultivation.ts` 行数 | 1,676L | **1,610L** | 基本未动 |
| 治理 TS（`checks/`+`tools/`+`probes/`） | 295 文件 / 81,399–82,014 LOC | **299 文件 / 82,726 LOC**（产品 `src/` 1.15×） | 治理仍大于产品 |
| `checks/gates/` 门禁数 | 58 门 | **58 门 / 9,878 LOC** | 未净减 |

`company-hq.spec*` 家族明细（**0 / 7** 使用 `SlotTestRuntime`，合计 **79 `it`**、**882 `vi.fn/spyOn`**、**275 `[data-*]`**、**62 条 `// 负例留证`**）：
`company-hq.spec.ts`（1,384L）、`company-hq-flows.spec.ts`（1,298L）、`company-hq-wave3-b2.spec.ts`（1,150L）、`company-hq-wave3-c.spec.ts`（1,150L）、`company-hq-b3.spec.ts`（902L）、`company-hq-wave3-b.spec.ts`（893L）、`company-hq-round3.spec.ts`（491L）、`company-hq-harness.ts`（79L）。

## 二、133 次提交 / 16.8 小时的工程时间账

时间跨度：`2026-12-28 21:06:21` → `2026-12-29 13:50:59 +0800`（1,005 分钟 = **16.8 小时**，133 commits）：

| 提交类型 | 数量 | 占比 | 典型内容 |
|---|---:|---:|---|
| 研究台账 / 置信门仪式 | 59 | **44.4%** | `ledger W*`、`docs(research):`、G1–G5 反复补账 |
| 浅文件抽离 / 死键清理 | 12 | **9.0%** | W5 拆 11 个文件（其中 **8 个 `srcImporters = 1`**） |
| 纯 Note / 文档修补 | 10 | **7.5%** | Note 补链、失真句修正、`Owns` 唯一化 |
| 覆盖率棘轮补丁 | 9 | **6.8%** | 为填 `coverage-ratchet` 17 项红而补分支测试/抽导出 |
| Spec 切分 / 合并 | 9 | **6.8%** | 拆分 `company-hq.spec.ts` 与合并补丁 spec |
| 评测记录 | 4 | **3.0%** | live 跑分报告与人工清单 |
| 真正产品修复 / 功能 | ~20 | **15.0%** | W2 宿主工具/method、W4 活缺陷/codec、W3 断言与预检 |
| 其余杂项（含重录快照/文档同步） | 10 | **7.5%** | replay fixture 刷新、W5-doc、dup 归零等 |

**关键读数**：真正落到产品缺陷修复与能力增强上的提交只占 **~15%**；剩余 **~85%** 消耗在台账更新、Note 修补、覆盖率填洞、测试腰斩与浅抽离上。

### W5 抽出的 11 个文件 fan-in 实测（浅拆分铁证）

8 / 11 个新文件全仓仅 **1 个源码消费者**：

- `client/ux/company-hq-slots.tsx`（42L / 6 exp / `srcIn=1`）
- `client/ux/hq-section-store.ts`（46L / 5 exp / `srcIn=1`）
- `client/ux/role-profile-tab.tsx`（154L / 3 exp / `srcIn=1`）
- `client/ux/motion-dossier-tab.tsx`（636L / 3 exp / `srcIn=1`）
- `client/wiring/title-wiring.ts`（127L / 2 exp / `srcIn=1`）
- `client/wiring/error-text.ts`（15L / 1 exp / `srcIn=1`）
- `host/cultivation/cultivation-errors.ts`（75L / 5 exp / `srcIn=1`）
- `lib/company/collaboration-inbox-view.ts`（241L / 14 exp / `srcIn=1`）

只有 3 个被多处复用：`company-resources-plumbing.tsx`（`srcIn=3`）、`company-resource-refresh.ts`（`srcIn=2`）、`motion-resource-text.ts`（`srcIn=4`）。

## 三、两份自供状级别的反深化铁证

1. **为凑覆盖率硬扩公开接口**：[`2026-12-29-r2-w5-client-index-error-text-extraction.md`](../../../../notes/archived/process/2026-12-29-r2-w5-client-index-error-text-extraction.md) 明文记录：因 `coverage-ratchet` 报告 `client/index.ts` 私有 `errorText`（13 行）未覆盖且 `pack-exports` 禁导出，遂硬建 `packages/company-pack/src/client/wiring/error-text.ts` 并导出供单测调用——直接违背 [`CODING_STANDARDS.md`](../../../../CODING_STANDARDS.md) §1 与 `mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/what-to-evaluate.md`“绝不为了测试方便扩宽公开接口”，且该 Note 自带违规覆盖率数字 `86/87.23`。
2. **误把生产文件甜点区套用到测试文件**：[`2026-12-29-r2-w5-company-hq-wave3-b2-split.md`](../../../../notes/archived/process/2026-12-29-r2-w5-company-hq-wave3-b2-split.md) 明确写着“超过 W5 期望的 200–600 行高内聚甜点区”，但 `mattpocock-skills/_faq_on_digest/13_source-file-length-in-ai-coding/agent-first-best-practices.md` 明文**豁免测试与生成文件**。按 `it` 边界硬切复制出双份 `BUG-446` `// 负例留证`，完全绕开 `bug-graduation.json`，且其 `## 验证` 内含 `77 绿`、`1305 全绿`、`5239 / 467 files` 却仍通过 [`notes-format.ts`](../../../../checks/gates/notes-format.ts)。

## 四、三处“半接线 / 幽灵落地”清单

1. **`verifier-layer1.ts` 零生产/校准接线（死代码）**：全仓 `rg runVerifierLayer1Precheck` 仅命中 [`verifier-layer1.ts`](../../../../tools/lib/eval/verifier-layer1.ts) 与 [`verifier-layer1.spec.ts`](../../../../tests/tools/verifier-layer1.spec.ts)；[`verifier-calibration-audit.ts`](../../../../checks/audit/verifier-calibration-audit.ts) 与 `packages/company-pack/` **零引用**。且第 36 行 `REQUIREMENT_ID_RE` 为 `PRD-REQ|SYRS|StRS|IRS|IF` 另立第二套影子正则，未统一 `packages/company-pack/src/lib/docs/requirements-check.ts`。
2. **`validate_deliverable` 零提示词/技能消费**：已在 [`packages/company-pack/src/index.ts`](../../../../packages/company-pack/src/index.ts) 第 305 行注册，但全部 preset / skill / [`content/AGENTS.md`](../../../../packages/company-pack/content/AGENTS.md) **提及次数 = 0**；[`assembling-the-team/SKILL.md`](../../../../packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md) 第 93 行仍明写角色永不自检。
3. **`init_motion` 半成品 + 实时 P0/P1 越权漏洞**：[`init-motion-tool.ts`](../../../../packages/company-pack/src/host/commands/init-motion-tool.ts) 已注册于 `index.ts:306`，但漏过 5 道既有宿主防线（`sandboxPolicy` read-only、`targetWorkspaceWriteBlockReason`、`resolveCompanySessionRoot`、`ctx.workingDirectory.get`、`validateProductTypeLayers`），且 [`tool-diet.ts`](../../../../packages/company-pack/src/host/delegation/tool-diet.ts) 的 `SUPPORT_DENY` 与 `NON_ENG_OPERATING_DENY` 均漏列 `init_motion` 与 `validate_deliverable`。因此“真只读”的 `quality-loop-verifier` 与 `worker-researcher` 可调 `init_motion` 建目录写盘，而 58 门 + 5,269 测试 + 6 轮盲审全部放行。

## 五、Goodhart 激励机器的五颗齿轮

对照 `mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/cut-the-how.md`、`README.md` 与 `_faq_on_digest/{11,12,13}`：

1. **逐文件覆盖率地板（414 键）**：奖励“拆出薄文件后给新文件写分支微测”，惩罚“删内部防御分支与收敛公共 Seam”。
2. **Note 施工日记化**：每拆一个文件就补 1 篇 `notes/implemented/process/2026-12-29-r2-w5-*.md`（46 篇 / 99 KB），且 `notes-format.ts` 漏拦 `77 绿`、`5239 / 467 files` 等计数变体。
3. **零余量字节棘轮**：[`handbook-budget.ts`](../../../../checks/gates/handbook-budget.ts) 第 75 行 `PERSONA_MAX_BYTES = 2_958` 锁在历史实测峰值上——实测 `ceo` **2,958 B（余量 0 B）**、`vp-eng` **2,949 B（余量 9 B）**、`cmo` **2,846 B（余量 112 B）**。导致连修一句冲突的 T0 提示词都被门禁挡回，只能往后加载的 skill 上硬叠 Fast Path。
4. **行数/文件数代理 KPI**：以“>1,000L 文件 6→1”与“补丁文件 6→0”当验收，直接诱导 997L 压线、`8/11` 单消费者浅拆分与把补丁文件并回/切碎而未删一行测试复杂度。
5. **缺少端到端接线与契约族门**：没有守卫检查“新注册宿主工具是否已进 `tool-diet` 分级、是否复用统一宿主工具防线、是否真的被消费者/技能调用”，于是 3 处半接线与 1 处只读逃逸全绿合入。
