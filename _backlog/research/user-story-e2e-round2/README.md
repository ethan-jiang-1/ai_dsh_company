---
status: 已定性
opened: 2026-12-27
---

# 研究：界面调整后的多样端到端探索（用户故事第二轮）与 E2E 工具投资裁决

> 问题：RE-61 的 Story Charter 方法在本仓界面调整（两页签汇流 + HQ 四空间 + C2 删旧页签）之后还能否挖出真缺陷？围绕「启动 → 模拟 → 留痕 → 日志 → 截屏 → 还原场景」还需要投资什么工具，还是 DSH 原生面已经够了？
> 消费者：用户 2026-12-27「看看刚才提交的界面调整 → 拟订多样端到端测试 → 开始敲打这个插件 → 至少 20 个 P0/P1 bug」委托；研究产出直接服务活跃缺陷卡（见下行）。
> 结论：不是再买一套 E2E 框架——补回执身份与具名种子两处薄缝；本轮 28 条 Story Charter 实跑新增 28 张缺陷卡（22 P1 + 6 P2），主因是判据分裂、局部漏检与跨 scope 残留。
> 产出的卡：[BUG-1184](../../_archive/fixed_bugs/BUG-1184-attention-tab-skips-current-lead-session-history.md) · [BUG-1185](../../_archive/fixed_bugs/BUG-1185-seat-terminal-unavailable-shown-as-done.md) · [BUG-1186](../../_archive/fixed_bugs/BUG-1186-attention-false-all-clear-during-history-scan.md) · [BUG-1187](../../_archive/fixed_bugs/BUG-1187-attention-events-window-copy-1000-vs-follow-50.md) · [BUG-1188](../../_archive/fixed_bugs/BUG-1188-catalog-ledgered-misses-dated-slug-basename-match.md) · [BUG-1189](../../_archive/fixed_bugs/BUG-1189-hq-multinode-inbox-stale-after-workspace-switch.md) · [BUG-1190](../../_archive/fixed_bugs/BUG-1190-company-charter-truncation-silent.md) · [BUG-1191](../../_archive/fixed_bugs/BUG-1191-hq-bucket1-fromseat-raw-role-id.md) · [BUG-1192](../../_archive/fixed_bugs/BUG-1192-strategy-wiki-blur-swallows-next-click.md) · [BUG-1193](../../_archive/fixed_bugs/BUG-1193-signoff-empty-localized-reason-shadows-english.md) · [BUG-1194](../../_archive/fixed_bugs/BUG-1194-multinode-suggest-signoff-runs-in-main-session-not-self-seat.md) · [BUG-1195](../../_archive/fixed_bugs/BUG-1195-corrupt-collaboration-inbox-silently-renders-empty-buckets.md) · [BUG-1196](../../_archive/fixed_bugs/BUG-1196-attention-badge-drops-catalog-only-subagent-todo.md) · [BUG-1197](../../_archive/fixed_bugs/BUG-1197-hq-unknown-workspace-boundary-collapses-to-exact-zero.md) · [BUG-1198](../../_archive/fixed_bugs/BUG-1198-hq-rules-role-filter-survives-scope-switch.md) · [BUG-1199](../../_archive/fixed_bugs/BUG-1199-deliverables-highlight-rescrolls-on-every-render.md) · [BUG-1200](../../_archive/fixed_bugs/BUG-1200-attention-rows-leak-request-signoff-markup-and-ignore-displayreason.md) · [BUG-1201](../../_archive/fixed_bugs/BUG-1201-board-decision-card-breaks-recommended-option-contract.md) · [BUG-1202](../../_archive/fixed_bugs/BUG-1202-board-decision-card-has-no-skip-path-for-question-batches.md) · [BUG-1203](../../_archive/fixed_bugs/BUG-1203-signoff-empty-line-leading-colon-in-summary.md) · [BUG-1204](../../_archive/fixed_bugs/BUG-1204-motion-dossier-citations-drop-after-240-line-preview.md) · [BUG-1205](../../_archive/fixed_bugs/BUG-1205-list-form-meta-parses-to-zero-fields.md) · [BUG-1206](../../_archive/fixed_bugs/BUG-1206-role-profile-recent-motions-claims-nonparticipants.md) · [BUG-1207](../../_archive/fixed_bugs/BUG-1207-role-profile-recent-motions-uses-file-order-not-date.md) · [BUG-1208](../../_archive/fixed_bugs/BUG-1208-preset-chip-silently-drops-selection-on-selectable-session.md) · [BUG-1209](../../_archive/fixed_bugs/BUG-1209-empty-curated-roster-renders-blank-settings-section.md) · [BUG-1210](../../_archive/fixed_bugs/BUG-1210-missing-agentpresets-composed-fallback-hides-role-chip.md) · [BUG-1211](../../_archive/fixed_bugs/BUG-1211-strategy-wiki-save-aba-guard-unlocks-new-save.md)

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-27-story-charters.md](2026-12-27-story-charters.md) | 28 条 Story Charter（前置 / 跨步动作 / 可见 Oracle / 只读真值 / 对抗变体 / no_claim） | 2026-12-27 |
| [2026-12-27-exploration-log.md](2026-12-27-exploration-log.md) | 实跑命令、结果、证据路径与证伪留痕 | 2026-12-27 |
| [2026-12-27-e2e-tooling-investment.md](2026-12-27-e2e-tooling-investment.md) | E2E 能力版图 × 缺口 × 投资裁决（含不投资清单与 journey 薄格式提案） | 2026-12-27 |
| [2026-12-27-defect-tally.md](2026-12-27-defect-tally.md) | 28 张缺陷总表（22 P1 + 6 P2）与聚类 | 2026-12-27 |
| [2026-12-27-round2-fix-plan.md](2026-12-27-round2-fix-plan.md) | 用户 2026-12-27 授权分批修复后的 28 卡盘点、5 批根因聚类、红→绿→独立盲审→归档闭环判据与执行台账 | 2026-12-27 |

## 结论（草案）

- **该做的不是新框架，是两处薄修补**：① 预测回执（receipt）现在缺 argv/git sha/seed/steps 指纹，且还会把 token URL 写进 scene.json；② `--seeded` 与 `--steps` 只是 flag + TS builder，没有具名可复用的场景身份。两者都只需在 `ui-scene.entry.ts`/`cdp-probe.ts` 上加字段，不需要新 runner、DSL、日志栈或新门禁。
- **已够用、不再投资**：启动（`pnpm window --detach` / `ui-scene --isolated` 真 profile + 真 tarball 安装）、模拟（`seed-session.ts` 真 v4 持久化）、步骤（`--steps` 9 动作）、证据（verdict/body/console/client-errors/page.png）、日志（`company-host.log` + `company-client-errors.log` + `pnpm diagnose`）、会话级重放（`replay.e2e`）。这些证明边界够用；再补一层通用 E2E 框架只会多一份维护债。
- **

## 范围与排除项

- 范围：用户可见界面的 Story Charter 探索（HQ 四空间、右栏 作战室/档案室、会话/工作区、bottom chrome、双语文案），以真浏览器为准；E2E 工具面的只读盘点与投资裁决。
- 排除：不改 `vendor/dsh/`；不新增 gate / lane / CI 层；不复刻 RE-61 五层重型体系（既有 2026-12-25 裁决已否决）；不在阻塞 CI 放运行时 LLM。探索阶段只报不修；2026-12-27 用户授权后按 [修复计划](2026-12-27-round2-fix-plan.md) 分批落地（见该材料 §5 执行台账）。
- `derived_from_sut_code: false` 只对「期望」成立；本轮允许**灰盒找路**（用 diff / 热点选下一站），但 `user_visible_oracle` / 只读真值均取自 README / docs / 界面承诺 / 盘上事实，不是从实现反写的。
