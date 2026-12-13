# Agent Note: TS 对齐三卡落地后的审计清扫：数字回写、后缀守卫补洞与 CI 门禁顺序修正

Status: implemented

> Owns: `checks/gates/pack-shape.ts#findDtsMissingExtensionSpecifiers`
> Pin: `pack-shape`
> Supersedes: 无

## 问题

三卡（[Phase 1](2026-12-08-ts-align-phase1-toolchain-lint-guards.md) · [Phase 2](../architecture/2026-12-08-ts-align-phase2-client-css-modules-and-domain-graph.md) · [Phase 3](2026-12-08-ts-align-phase3-scripts-convergence-and-tier-a-closure.md)）落地后做独立审计（复跑全链 + 11 项守卫真树造红 + 数字复算），发现四类问题：

1. **数字未随实测回写**：`as unknown` 基线卡文写 275 处/105 文件、实际冻结 240/97；Tier B 分层表 `126+81+14+4=225 ≠ 227`（漏 2 个「分支已满、仅语句未满」件）；覆盖率 rename 键 88、实际 90；同一卡两处用例总数 3551/3552；卡 3 标题的 249 是「248 + 永久例外」。
2. **按后缀扫描的守卫判据过期**：`tests/repo/structure/surface-exceptions.spec.ts` 的 probe fixture 判据仍只认 `index.mjs` / `-probe.mjs`。P5 盲审复核出更准确的事实：该面自 2026-11-29 探针瘦身（`f3bd3bdd`）起就**已无 fixture**，因此这是「判据只保未来正确性」，不是「迁移后变空转」；它漏掉同族规则的另一半（面非空断言），见「明确不做」⑤。
3. **`pack-shape` 的 NodeNext 导出守卫在 CI 上是哑弹**：它读 `packages/company-pack` 的 `lib/types/**.d.ts` 构建输出，而 `lib/` 是 gitignored 构建产物；CI 里 `pnpm verify` 排在 `tsc -b` **之前** ⇒ fresh clone 上该守卫静默跳过，只在开发者已构建的机器上跑（本地绿掩盖 CI 漏检）。
4. **验收表有一行不可执行**：卡 3 把 `pnpm release:check` 列为必绿，但 tracked 的预发布哨兵 `market-index.staged.json` 让 READY 在 0.12.0 发布前必然被拒；归档时既未实跑、也从未为绿。真正的判据是 `pnpm release --verify`（8 项检查）。

## 决定

1. **回写数字 + 落勘误，但不改归档卡**：`_backlog/_archive/` 按 `link-debt` 冻结口径「正文零改动、出链允许腐烂」，因此数字校正只落**活 Note 与活索引**（Phase 1/3 Note + `_backlog/issues/README.md` + `_backlog/_archive/README.md`），归档卡保持原样，在校准段说明与卡面的差异。
2. **补洞后缀守卫**：`surface-exceptions.spec.ts` 的 fixture 判据与 probe 名归一全部放宽为 `index.(mjs|ts)` / `-probe\.(mjs|ts)$`；造红方式 = 临时放一个 `probes/<域>/<fixture>/index.ts`（旧判据命中 0 仍绿，新判据红），删除后复绿。
3. **CI 顺序修正而非把守卫改成 fail-closed**：`packages/company-pack` 构建输出目录（`lib/types`）缺失时若直接判红，会破坏文档化的 fresh-clone 最小路径（只需 vendor install 即可跑 `pnpm verify`）。改为 CI 在构建之后跑 `pnpm verify`——守卫在 CI 上真执行，本地冷树仍按「无产物不判」的既有语义。**不做 fail-closed**，因为那会把「还没构建」误判成「导出契约坏了」。
4. **清扫旧跑器与旧文件名的活指针**：`node:test` 文案（`tests/AGENTS.md`、`asset-lanes.ts` 的 pre-push `why`）、`checks/lib/ci-security-gates/README.md` 的 4 处 `.mjs` 运行面指针（同 diff 抬 MANIFEST blob 指纹）、`prepack-check.mjs` 注释提示、`.gitignore`、`RoleBadge.module.css` 注释、8 个以已删 `styles.ts` 作主语的 `it()` 标题、`tests/README.md` 域枚举八组→九组、`docs/testing.md` 的 mock 白名单现况、hero Note 的样式指针；以及活跃 `notes/implemented/**` 中 158 处「标签写 `.mjs`、目标已 `.ts`」的链接标签（按 `notes/AGENTS.md`「路径随改动就地改新」）。
5. **明确不做**（记在这里防重复提议）：① 死码删除（`probes/lib/probe-window.ts` 与钉在其内容上的 BUG-287 守卫、无生产 importer 的 `CultivationView.tsx`、`contract/tab-icons.tsx` 的 33 个零引用别名）——需要「删/接线」判断，且会改 `coverage-baseline` 键集，另立减法卡；② 把 `R6b:export-jsdoc` 扩到脚本面（611 个导出函数 114 个无 JSDoc，成本高收益低）——改为在校准段如实声明「R6b 只管 `src`」；③ 把 `guard-red-record` 扩到 `tests/checks/*.test.ts`（门禁语义变更，须单独造红与迁移存量红证）；④ `pack-shape` 本地 fail-closed（见决定 3）；⑤ probe fixture 面非空断言——该面设计上允许 0 个 fixture（当前确实 0），断言非空只会造假红；⑥ CI 验证顺序的机械护栏——`policy §P2` 准入要求「具体错误复发过」，本次是一次性审计发现，把两行挪回去不会红，风险登记于此。

## 备选方案

- **直接改归档卡把数字改对**：违反 `_backlog/_archive/` 冻结口径（`link-debt.json` 与 `markdown-links.ts` 同一句「归档件封存后正文零改动」），且会让「归档即封存」的机械判据失效，予以否决。
- **`pack-shape` 在缺 `lib/types` 时判红**：把「未构建」与「契约破坏」混为一谈，且破坏 fresh-clone 最小验证路径（[bootstrap](../../../docs/guides/bootstrap.md)），予以否决。
- **`pnpm verify` 在 CI 跑两遍（构建前 + 构建后）**：同一判据双跑，输出噪音与维护双份绿，违反「一个判据一个家」，予以否决。
- **把 158 处链接标签当历史原文保留**：`notes/AGENTS.md` 明确「路径、符号、默认值随改动就地改新」，标签与目标同句矛盾会被下一次考古当成两条事实，予以否决。

## 后果

- **买到**：活跃面上「卡文数字 = 实测数字」；后缀扫描守卫对未来 `probes/**/index.ts` fixture 生效；NodeNext 导出守卫在 CI 上真执行（本地冷树语义不变）；旧跑器名、旧文件名不再从 pre-push 输出/README/测试标题里误导读者；MANIFEST 与 `ci-security-gates/README.md` 重新对齐。
- **付出**：`pnpm verify` 在 CI 里晚于构建（首跳慢反馈减少一点）；`_dist` 需同版重打——真因是 `sourceFingerprint` 变了（本提交改了 `packages/company-pack/src/**` 的一行 CSS 注释），而 `pipelineFingerprint` 的输入只有 `tools/release/`、`tools/lib/release/`、`tools/lib/core/pack-source.ts`、`tools/lib/core/pin.ts`，`ci.yml` 与 `checks/` 都不在其中；归档卡与活 Note 之间靠勘误段对账，读卡的人必须读 Note 的校准段（卡面不再独自成立）。
- **仍存的口径差**：卡 3 的 `release:check` 行在 0.12.0 发布前不可能绿——发布后删 `market-index.staged.json` 并跑 `pnpm market:hosted` 即可闭合；在那之前以 `release --verify` 为准。
- **仍存的史述旧名**：`_backlog/issues/README.md`、`_backlog/bugs/README.md` 的已结卡摘要仍写当年的 `.mjs` 文件名与 `node:test`——它们是冻结层的史述（`retired-path` 对 `_backlog/**.md` 按 FROZEN_MD 跳过），不按活指针改写；本次清扫只覆盖活面。

## 验证

- **后缀守卫**：向 `probes/<域>/<fixture>/` 放一个未登记的 `index.ts` → `tests/repo/structure/surface-exceptions.spec.ts` 红（「probe fixture 未登记进 surface-exceptions」）；登记进例外表 → 绿。
- **CI 顺序（可观测配方）**：向已构建的 lib 类型目录里任一 `.d.ts` 追加一行无扩展名相对引用 → `pnpm verify` 的 `pack-files` 红（「NodeNext .d.ts 相对引用缺扩展名」）；还原 → 绿。构建前跑看不到这条红（`lib/types` 不存在 ⇒ 哑弹形态），故 CI 必须先构建。
- **安全闸指纹**：改 `checks/lib/ci-security-gates/README.md` 任一字节而不抬 `MANIFEST.json` → `security-scan` 红（「挂载件与冻结清单漂移」）；同 diff 抬指纹 → 绿。
- **指针**：把活 Note 的链接目标改成不存在的家 → `md-links` 红；新 Note 无入链 → `notes-supersession` / `notes:audit --strict` 红；活索引写死不存在的仓内路径 → `bare-path` 红。
- **数字无机械门禁（残余风险）**：Note/索引里的分桶数与 `coverage-baseline.json` 之间**没有**对账门禁（`notes:audit` 只把「数字+验证词」列为收据候选，不做口径交叉校验）；这些数字靠复算命令维护，写错不会红。
- **发布面**：`market-index.staged.json` 在场时 `pnpm release --check` 红（预发布哨兵）；发布就绪判据 = `pnpm release --verify`，重打后用 `--check --allow-pre-publish-index` 复核。
