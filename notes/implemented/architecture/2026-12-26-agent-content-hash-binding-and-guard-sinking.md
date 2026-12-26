# Agent Note: 智能体三工件向后兼容内容哈希绑定、零误杀守卫下沉与定向 Skill 瘦身

Status: implemented

> Owns: `packages/company-pack/src/lib/docs/verdict-hash.ts#verdictArtifactSha256`
> Pin: `tests/tools/quality-loop.spec.ts`
> Supersedes: 无

## 问题

公司角色运行面存在三处结构性不对称：

1. **内容身份绑定缺口**：仅有 `verdict-r<N>.md` 绑定了自身正文的 `body-sha256`，而 `presented-ledger` 只记路径布尔位、`signoffs/<role>.md` 只记路径与摘要、质量环裁决头未绑定被评产物摘要，无法在机械层面发现呈交、双签或裁决之后的静默篡改。
2. **自定义工具缺少稳定机读错误码**：`quality_loop_verdict_hash` 与 `cultivation_propose` 把多类失败全部压入自然语言 `note`，调用方与审计层只能做脆弱文本匹配。
3. **纸面硬闸空转与考古散文膨胀**：`content/templates/meta.md` 仍在教无 `tool-bash` 的模型跑 `grep -c "to-fill"`，`delegation-policy/SKILL.md` 残留旧版 `session id` 寻址，CEO 两份 skill 夹杂大量历史事故日期与 BUG 编号注记，而可零误杀机械拦截的模板占位符、质量环裁决完整性、`wait_agent` 超时上限及 `quality_loop` 方法声明/串行次序尚未下沉到宿主守卫。

## 决定

在不新增产品工具、不改任何工具参数 schema 与 `SKILL.md` frontmatter `description`（守住已封存 replay 快照）的前提下，分三步落地确定性加固与定向瘦身：

1. **三工件向后兼容内容哈希绑定与机读 `errorCode`**：
   - `presented-ledger` 在无环 `presented-schema.ts` 新增可选 `finalSha256`（null 原型字典，`__proto__` 安全），经 `parsePresentedLedgerRecord`、`mergePresented`、`applyAuditToLedger`、`presentedFromEvent` 与 `presentedFromSessions` 全链路透传；旧账本无此字段保持合法并由 `presentedFinalDrift` 判为 `untracked`；人工 `audit false` 同步清除陈旧摘要。
   - `signoff.ts` 与 `signoff-tool.ts` 新增可选 `artifactSha256`，仅在有效 `deliverableSlug` 且 `final.md` 或 `drafts/<role>.md` 在盘可读时输出 `- artifactSha256: <hex64>`，缺省或不落稿时不阻断签批且逐字节保持旧格式。
   - `verdict-r<N>.md` 三份受 parity 单测强守的孪生解析器（`packages/company-pack/src/lib/docs/verdict-hash.ts`、`packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs`、`tools/lib/company/quality-loop.ts`）同步支持可选 `artifact-sha256`（共享 `BRIEF_ARTIFACT_PATH_RE` 识别中英文 `产物路径` / `Artifact path`，旧裁决缺该字段豁免）；`verdict-hash-tool.ts` 仅解析单一权威产物目标（绝不在显式目标缺失或越界时静默回退 `final.md`），并与 `cultivation.ts`（`cultivation_propose`）一起为全部失败分支输出稳定 `errorCode` 枚举（保持 `parameters` 与 `description` 逐字节不变）。
2. **零误杀机械守卫下沉至 Host**：
   - `prd-gate.ts` 在 `numbering` 早退前拦截 `meta.md` 残留 `to-fill` 与模板尖括号占位符（忽略多行 HTML 注释、围栏代码、安全标签与 URL，不强检全量业务字段）；当 `quality-loop/` 存在 `verdict-r*.md` 时，全轮校验 `body-sha256`、最新轮校验 `artifact-sha256`（含 `deliverables/<slug>/` 逃逸围栏与缺产物 fail-closed）并跨轮累计校验最新轮 blocker 已通过 `fixed`/`rebut` 处置。
   - `compliance-guards.ts` 拦截 `wait_agent` 超出 `180000ms`（或非有限数）调用；在既有冒名公司职能校验之后拦截 `quality_loop_produce`/`quality_loop_verify` 缺少 `method: <pack>@<version>`；通过 `sameStepProduceCallers`（在 `step/end`/`turn/end`/销毁时释放，绝不阻死单轮串行 `produce → wait_agent → verify`）与惰性求值的 `busyProducers`（避开 `agent/created` 早于 `SubagentRuntime.resident.set` 导致 `rootOf()` 抛错，热重载既有驻留 producer 通过 `preExistingAgents` 免误标）阻断同步或 producer 在途期的并发 `quality_loop_verify`。
3. **定向 Skill 瘦身与脆锁升级**：删除 `content/templates/meta.md` 失效 `grep -c` 与过程散文，修正 `delegation-policy/SKILL.md` 旧 `session id` 寻址，剥离 CEO 两份 skill 中的历史事故考古注记与已下沉的 `wait_agent` 长等事故段落（frontmatter `description` 与判断逻辑零改动），并将 `tests/presets/presets.spec.ts` 对应的脆措辞锁升级为宿主守卫行为断言。

## 技术落点

- 三工件与错误码：`packages/company-pack/src/host/ledger/presented-schema.ts`、`packages/company-pack/src/host/ledger/presented-ledger.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/host/commands/signoff-tool.ts`、`packages/company-pack/src/lib/docs/verdict-hash.ts`、`packages/company-pack/presets/_shared/skills/quality-loop/scripts/verdict-hash.mjs`、`tools/lib/company/quality-loop.ts`、`packages/company-pack/src/host/commands/verdict-hash-tool.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`。
- 宿主守卫：`packages/company-pack/src/host/commands/prd-gate.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`。
- 模板与技能：`packages/company-pack/content/templates/meta.md`、`packages/company-pack/presets/_shared/delegation/skills/delegation-policy/SKILL.md`、`packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md`、`packages/company-pack/presets/ceo/skills/chairing-staff-meeting/SKILL.md`。

## 备选方案

1. **在 `prd-gate.ts` 强检 `meta.md` 全量业务必填字段，或在 `compliance-guards.ts` 用正则拦 `drafts/ceo.md` 先行**：放弃。全量必填校验会打破大量既有极简测试夹具与已封存 replay；基于 prompt 文本正则拦截前置文件会误杀已有交付物复审与历史参考，因此仅下沉零误杀的占位符、质量环裁决、`wait_agent` 上限与 `method:`/串行守卫。
2. **为 `quality_loop_verdict_hash` 新增 `artifactPath` 参数或新建独立记账工具**：放弃。改动既有工具 `parameters` 会直接破坏已封存 `tool-schemas.expected.json` 回放基线并抬高高管常驻工具 schema token；改为从单一权威源（头行 `artifact=` → `brief.md` 产物路径 → `final.md`）无参解析并在 `output.schema` 增加 `errorCode`，零参数膨胀且与回放完全兼容。
3. **在 `registerComplianceGuards` 中用 `sameTurnProduceTrees` 按 `turn/end` 释放并发锁**：放弃。DSH 单轮内会顺序执行多步工具调用（`step/end` 在步尾触发，而 `turn/end` 只在整轮结束触发），按 `turn/end` 释放会锁死正常的单轮串行 `produce → wait_agent → verify`；改用按 caller 追踪且在 `step/end`/`turn/end` 释放的 `sameStepProduceCallers` 与惰性求 `treeKey` 的 `busyProducers`。

## 后果

- **买到**：呈交、双签与质量环裁决后对在盘产物的静默篡改均可被机械检出且 100% 兼容旧盘；两个自定义工具具备稳定机读 `errorCode`；模板占位符、损坏裁决/未处置 blocker、超长 `wait_agent` 与并发/缺方法质量环在宿主层确定性拦截；CEO 技能去除考古噪声且零影响已封存回放与判断语义。
- **付出**：`verdict-r<N>.md` 仍需维护三份受 parity 单测锁定的孪生解析器；`prd-gate.ts` 新增的英文 deny 文案为满足宿主 CJK 棘轮未额外加中文常量。

## 验证

- `tests/tools/quality-loop.spec.ts`、`tests/host/commands/verdict-hash-tool.spec.ts`、`tests/host/ledger/presented-domain.spec.ts`、`tests/host/commands/signoff-file.spec.ts`、`tests/host/cultivation/cultivation-command-edges.spec.ts`：三解析器 `artifact-sha256` 任一失步、显式目标缺失静默回退 `final.md`、呈交后篡改漏检、旧账本误判 corrupt 或失败缺 `errorCode` 即红。
- `tests/host/commands/prd-gate.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`、`tests/presets/presets.spec.ts`：残留占位符、多轮质量环误拦、产物路径越界、单轮串行 `produce → wait_agent → verify` 被误锁、同步并发 `verify` 逃逸、或 `wait_agent > 180s` 放行即红。
- `checks/lanes/preset.entry.ts` 与 `checks/lanes/replay.e2e.ts`：工具参数 schema 漂移、skill frontmatter `description` 变化或真实挂载回归即红。
