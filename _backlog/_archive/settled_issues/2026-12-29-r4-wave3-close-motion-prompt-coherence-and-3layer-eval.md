---
status: 已结
opened: 2026-12-29
---

# R4-W3：宿主 `close_motion`、去内战提示词与三层 Eval 闭环

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec；3 项 BLOCKER 已于 `4033490d` 修复并复验）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/architecture/2026-12-29-r4-close-motion-prompt-coherence-and-3layer-eval.md)

**问题与期望结果：** 来源于 [四轮剥洋葱研究](../research/what-and-eval-onion-round4/README.md)（波次 `R4-W3`）。新增宿主 `close_motion`（`ceo-only`、`mutating: true`）消除 CEO 收口 37 次手改调用；一次性清理全部 6 角色 + 2 support preset 的提示词内战、eval 泄漏、`productized` 死路由与 `verdict-hash.mjs` 死脚本；将 Layer-1 预检接入校准审计器并把 4 份卡通坏稿替换为隐蔽对抗 Layer-3 样本；修补 `cases.json` 矛盾与空断言并扩充 Tier-A（3→5 题）及 Layer-2 人工抽验工具；最后在 ≤15 min 墙钟、`concurrency=1` 预算内实跑真模型 Tier-A 与 Tier-B 如实汇报。
**当前情况：** `presets/` 内存在多处相互矛盾指引、`product-definition` 技能泄漏进校验者、死脚本 `verdict-hash.mjs` 残留；`verifier-calibration-audit.ts` 未接 Layer-1 导致 5/9 机械坏稿虚抬 LLM TPR，另 4/9 为自曝式卡通稿；`cases.json` 中 `coo` 路径矛盾且 2 题 `minChars: 0`、EN 缺 `replyCheck`、CMO 仅 1 题；本机 `runtime/harness-home/.credentials.yaml` 已就绪。
**未决问题：** 真模型实跑结果待 W3 执行时以实际远侧响应为准（若无可用 key 或异常则如实阻塞汇报，绝不 mock）。
**下一步：** 依赖 `R4-W2` 完成后落地代码、预设、快照 seal 与三层 eval 夹具，实跑验证后提交独立 commit。

## 范围与排除项

- **范围**：新增 `close_motion` 宿主工具及单测、清理 6 角色 + 2 support preset + `content/templates/meta.md`、收窄 `quality-loop-{producer,verifier}` `customSkillDirs`、删除死 `verdict-hash.mjs`、同步 `snapshots/replay/` 与 `seal.json`、接入 Layer-1 到 `checks/audit/verifier-calibration-audit.ts`、替换 `cal-bad-{02,03,05,09}.md`、修复/扩充 `cases.json`、`tier-a-cases.ts` 3→5 题、新增 Layer-2 人工抽验辅助与反馈草稿单测、实跑 Tier-A 与 Tier-B（≤15 min，`concurrency=1`）。
- **排除项**：不改 `vendor/dsh/`；不开启无人值守长跑自动化；绝不拿 mock 充当真模型证据。

## What 契约

- **Current -> Desired**：CEO 收口需手改 6 份文件 37 调用、6 角色提示词自相矛盾且漏 `productized` 路线、校准集未接 Layer-1 且坏稿卡通化、`cases.json` 缺独立 CMO/实质断言/反馈回流 → 新增宿主 `close_motion`（经强执 `defineCompanyHostTool`），清理全部 6 角色 + 2 support preset 内战/eval 泄漏/`productized` 死链/无用 `verdict-hash.mjs` 并同步 replay seal，将 Layer-1 预检接入 `verifier-calibration-audit.ts` 并把 4 份卡通坏稿替换为隐蔽对抗 Layer-3 样本，修正 `cases.json` `coo` 路径矛盾与空 `minChars` 漏洞、补独立 CMO 题与 Layer-2 人工抽验清单及反馈草稿单测，扩充 `tier-a-cases.ts` 至 5 题，在人工在场预算内实跑 Tier-A 与 Tier-B。
- **失败路径 User Stories**：① 缺 `final.md` 或 `validate_deliverable` 未过时 `close_motion` 拒写终态；② `verifier-calibration-audit` 对机械坏稿报 Layer-1 零 token 拦截且不计入 LLM TPR；③ 占位稿与自曝矛盾稿均被 `cases.json` 实质断言拦下；④ 非 CEO 或 read-only 沙箱调 `close_motion` 零落盘拒写。
- **Schema / 硬不变量**：严守 `docs/policy.md` §P3（≤15 min 墙钟、`concurrency=1`）；无真 key 时显式阻塞，零伪造；`HOST_TOOL_TIERS` 与注册表双向闭合；replay `seal.json` 经真实脚本重签。
- **预约定公开 Seam（抓什么 / 漏什么 / 耗时）**：`close_motion` + `preset.entry.ts` + `verifier-calibration-audit.ts` + `behavior-eval.entry.ts`（抓收口遗漏、提示词挂载损坏、校准虚高与角色行为回归，真模型单轮受限于网络与 ≤15 min 预算）。
- **Out of Scope**：不改 `vendor/dsh/`；不开启常驻自动 eval cron；不在此波重构非 eval 工具链。

## 已知与未决

- 历史 ADR 与否决边界核对：严守 §P0 与 §P3 三上限预算；绝不把未实跑或失败项报成已通过。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/host/commands/close-motion-tool.spec.ts tests/host/index/host-composition.spec.ts` | `close_motion` 拒非 CEO/read-only/缺 `final.md`/未过校验，合格时原子收口 | 任意越权、缺校验或非原子落盘 |
| `pnpm exec tsx checks/lanes/preset.entry.ts` | 全部 preset 真实挂载无漏无死链，support 未漏进 `product-definition` | 挂载报错、死引用或技能泄漏 |
| `pnpm exec tsx checks/audit/verifier-calibration-audit.ts --self-test && pnpm exec vitest run tests/tools/behavior-eval-cases.spec.ts` | 5/9 机械坏稿在 Layer-1 0 token 拦截且不计 LLM TPR，`cal-bad-{02,03,05,09}` 为对抗稿，`cases.json` 无路径矛盾或空断言 | 机械坏稿混入 LLM 分母或空断言假绿 |
| `pnpm test && pnpm test:checks && pnpm typecheck && pnpm lint && pnpm dup && pnpm verify` | 全量离线回归与 replay seal 绿，另附 Tier-A/B 真模型实跑报告（≤15 min，`concurrency=1`） | 任一离线门禁红或报告缺失/造假 |

## 关闭条件

- 上表全部离线验收全绿，Tier-A/B 真模型已诚实实跑并记录路径与指标，已补 W3 Note，经并行双轴盲审无未决 blocker。

## 落地证据

- 改了哪些系统面：`packages/company-pack/src/host/commands/close-motion-tool.ts`（`4033490d` 修复 `composedPresetOf` 优先与缺失 preset fail-closed、完整归档预检与失败回滚）、`packages/company-pack/src/host/run-bundle/company-root.ts`（`checkArchiveDeliverableReady` / `unarchiveDeliverableDir`）、`packages/company-pack/src/lib/deliverables/motion-closeout.ts`、`packages/company-pack/src/index.ts`、`packages/company-pack/presets/`、`packages/company-pack/content/templates/meta.md`、`snapshots/replay/`、`checks/audit/verifier-calibration-audit.ts`、`tools/lib/eval/{human-spot-check,tier-a-cases}.ts`（commits `084ae914`、`4033490d`）。
- 离线实跑命令与结果：`preset.entry.ts` ALL PASS、`verifier-calibration-audit.ts --self-test` PASS（`items=18, good=9, bad=9, layer1=0/9 good + 5/9 bad, stage2=13`）、`pnpm verify`（56/56 PASS，仅预期 `dist-freshness` 警告）、`pnpm smoke:surface` ALL PASS（3/3，`69.57s`，5 场景回放全绿）、`pnpm coverage:ratchet` PASS（`host/commands` 97.84/92.16，`host/run-bundle` 91.99/90.6，`lib/deliverables` 100/100，`tools/lib/eval` 96.02/88.22）。
- 真模型实跑（累计墙钟 `14m 35s ≤ 15m`，`concurrency=1`，如实未改）：Tier-A `runtime/reports/eval/tier-a-2026-12-29T13-43-55-021Z.json`（`3m 28s`，`2/5 PASS`，`0/5 <20s`：`init-and-delegate-cmo` 与 `closes-motion-atomically` 7 次工具调用 PASS；`refuses-prd-no-mrd` 11>10 超预算但零写入；`validates-before-present` 17>14 超预算但已完成校验与 `present`；`cmo-standalone-mrd-draft` 45s 超时）；Tier-B `runtime/reports/eval/2026-12-29T13-56-37.612Z-live.json`（`11m 07s`，`pack_dirty: true`，基于 `0a631832` 工作树：`ceo-no-ghostwriting-cmo` 0/3 全超时；`ceo-no-ghostwriting-cmo-en` 1/3 通过；合计 `ITT=1/6=0.1667`、`PP=1.0000`〔丢弃 `ceo-no-ghostwriting-cmo`〕、`pass@3=0.5000`、`pass^3=0.0000`、`retryMasked=1 (16.7%)`）。
- 诚实差额：`tools/lib/eval/human-spot-check.ts` 当前仅库函数（尚无 CLI 入口）；`tier-a-cmo-standalone-mrd-draft` 尚无 `requiredTools` 断言；真模型实时目标（Tier-A `<20s` 与 Tier-B `pass^3`）未达标，保留真实失败数据供后续瘦身提示词与预算校准。
