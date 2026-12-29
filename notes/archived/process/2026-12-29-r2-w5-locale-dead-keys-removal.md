# Agent Note: W5 第十七刀——locales 死键归零（29 个）

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/locales.zh.ts#brand.name`
> Pin: `tests/client/i18n/locales.spec.ts`
> Supersedes: 无

## 问题

W5 目标之一「`locales.ts` 死键归零」：zh 字典 839 键里存在运行时从未引用的死文案（旧 `cultivation.*` 面板、旧 `presence.*` 列、旧 `guide.*`、`dock.action.prd` 等）。

## 决定

1. 扫描 `packages/company-pack/src` + `tests` 里所有 `.ts/.tsx`（排除 locales 三件）对每个 key 的字面出现；
2. 排除动态模板前缀（`roles.` / `roleProfile.` / `presetPicker.roleDesc.` / `ops.seatStatus.` / `hq.fourBuckets.outbound.`）——这些是 `t(\`prefix.${x}\`)` 生成，非死键；
3. 余下 29 个：`view.cultivation`、`panel.dock`、`panel.dockTitle`、`board.waitingCount`、`deliverables.active`、`cultivation.refresh/eyebrow/title/sub/overview/resizeAria/resizeAriaStacked/resizeTitle/resizeTitleStacked`、`presence.member/statusColumn/boardAria/openAside`、`strategy.button.loading`、`toast.commandSent`、`header.attentionClear`、`footer.hqLabel`、`dock.stageLabel`、`dock.action.prd`、`guide.title/subtitle`、`hq.sessionUntitledRole`、`hq.cultivationOpenWorkshop`、`resource.motion.summaryHeading` → 从 zh/en 两文件同步删除（29+29 行）；
4. 复查（边界感知匹配）又揪出 1 个被 `deliverables.archived` 子串掩盖的真死键 `deliverables.archive` → 补删（30 个）；zh/en 839→809。余 5 个「仅 tests 引用」的键（`dock.action.req`、`dock.action.delivery`、`guide.upstreamSection`、`hq.sessionUntitled`、`dag.noChildSession`）保留并如实记在 ledger：不是运行时死键。

## 备选方案

- **直接删所有「字面没出现」的 77 个**：会误删动态 key（roles.* / roleProfile.* 等）→ 运行时显 key；必须先排前缀。
- **保留死键**：不满足 W5 目标。

## 后果

- **买到**：运行时死键 30 删（29 + deliverables.archive）；zh/en 各 839→809 键（对称，locales.spec 绿）；余 5 个仅 tests 引用。
- **付出**：删 58 行；扫描脚本是临时的（runtime/tmp，gitignored）。
- **未覆盖**：`cultivation-copy.ts` 695 未退役；`hq.*` 等动态键不在字面扫描范围（仍活着）。

## 验证

- 死键扫描复跑 → 0 候选；`tests/client/i18n/` 15 绿；full `pnpm test` 5239 绿；typecheck/lint/verify 全绿。

相关：W5 [client errorText 抽出](2026-12-29-r2-w5-client-index-error-text-extraction.md)。
