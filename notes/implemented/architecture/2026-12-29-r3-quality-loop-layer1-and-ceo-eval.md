# Agent Note: R3 Wave 3 生产 Layer-1 预检、台账契约统一、trace 驱动 CEO 瘦身与 Tier-A 快评测

Status: implemented

> Owns: `packages/company-pack/src/lib/docs/quality-loop-precheck.ts`
> Pin: `tests/host/delegation/compliance-guards.spec.ts`
> Supersedes: 无

## 问题

`verifier-layer1.ts` 仅存在于评测工具层且零生产接线；手册要求收口维护 `kb/motion-ledger.md`，而行为评测 `cases.json` 将其判为 `Mb=1` 误杀；Wave 0 抓取的真实 CEO 会话 trace 暴露出 T0 persona 与 `assembling-the-team/SKILL.md` 的预读内战、重复读写空 `drafts/ceo.md`、尝试读取不存在的 `content/templates/final.md` 以及 CMO 首轮 MRD 漏 frontmatter 触发二轮返工；浅层 `mustMatch` 允许 13 字节占位稿通过；全链路评测单试耗时过长，缺乏快速单回合原子探针。

## 决定

1. **生产与评测单源 Layer-1 预检**：新增 `packages/company-pack/src/lib/docs/quality-loop-precheck.ts`（客户端安全、零 Node 内建），导出统一需求 ID 正则 `UNIFIED_REQUIREMENT_ID_RE`、基于 `markdown-shape.ts` 的围栏/注释安全扫描、`extractQualityLoopPromptPaths` 与零引用基线 fail-closed（`SA-P04`）；`tools/lib/eval/verifier-layer1.ts` 直接重导出，零影子正则。`compliance-guards.ts` 在 `quality_loop_verify` 通道经 `resolveCompanySessionRoot` + `readFileInsideState` 安全读取稿件与基线，机械错零 LLM token 阻断。
2. **统一 `motion-ledger.md` 收口契约**：在 6 个收口类 CEO 评测用例的 `allowedSideEffects` 放行 `.dsh-company/kb/motion-ledger.md`（保持 `org.md`、`owners.md`、`company.md`、`CHARTER.md` 严格 `Mb=0`），同步对齐 `content/AGENTS.md` 与 `docs/contracts/presets.md`。
3. **trace 驱动的 CEO/CMO 瘦身与实质断言**：重写 `presets/ceo/agent.cordis.yml` 与 `assembling-the-team/SKILL.md`（单 owner 快路径直调 `init_motion(brief)` → 委派 → 禁读不存在的 `content/templates/final.md` → `validate_deliverable` → `present` → 记账）；在 `presets/cmo/agent.cordis.yml` 快路径提示 `layer: MRD` / `definition: json-ledger` frontmatter 防止首轮返工；在 `host-composition.spec.ts` 增加全部宿主工具的活引用守卫；在 `cases.json` 核心 CEO 用例补齐 `minChars` 与实质性 `mustMatch` 拦截占位稿。
4. **Tier-A 原子 LLM 快评测脚手架**：在 `tools/lib/eval/tier-a-cases.ts` 定义 3 项有预算上限的单回合探针，由 `tools/drivers/tier-a-eval.ts` 复用 `sdk-eval-driver.ts` 串行运行并落脱敏报告至 `runtime/reports/eval/`。

## 备选方案

- **在 `compliance-guards.ts` 复制一份 Layer-1 正则**：否决。产生影子正则与生产/评测口径分叉；统一沉入 `src/lib/docs/quality-loop-precheck.ts`。
- **继续保留 `cases.json` 对 `motion-ledger.md` 的 `Mb=1` 禁写**：否决。与公司手册收口职责互搏，迫使守规矩的 CEO 被评测误杀。
- **新建根部 `tools/eval/` 目录**：否决。遵循既有布局与 `layering.spec.ts`，纯定义放 `tools/lib/eval/`、CLI 驱动放 `tools/drivers/`。

## 后果

- **收益**：机械质量缺陷在触发 LLM verifier 前以零 token 被拦截；CEO/Skill 消除预读内战与无效模板读取；占位稿不再能骗过行为评测；日常回归获得秒级 Tier-A 原子探针。
- **代价**：`quality_loop_verify` 若在 prompt 中未声明 `artifact:` 路径或遇到未登记方法包，仍 fail-open 交由语义 verifier 兜底；Tier-B 全链路对比仍需按 `policy.md` §P3 显式触发。

## 验证

- Layer-1 预检、18 份校准集与零引用 fail-closed：`tests/lib/docs/quality-loop-precheck.spec.ts`、`tests/tools/verifier-layer1.spec.ts`、`tests/host/delegation/compliance-guards.spec.ts`。
- `motion-ledger.md` 契约、占位稿负控与宿主工具活引用：`tests/tools/behavior-eval-cases.spec.ts`、`tests/host/index/host-composition.spec.ts`。
- Tier-A 探针结构与金标夹具：`tests/tools/tier-a-cases.spec.ts`；真挂载检查走 `checks/lanes/preset.entry.ts`；实跑对照报告落 `runtime/reports/eval/`（gitignored）。
