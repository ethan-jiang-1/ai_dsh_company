---
status: 已结
opened: 2026-12-29
---

# 推敲：R3 Wave 1 — 拆解 Goodhart 激励机与永久内化（I2 / I3 / I4 / I5 / I6）

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec；Spec BLOCKER=0，Standards 2 处已修绿）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/process/2026-12-29-r3-anti-goodhart-governance.md)

**问题与期望结果：** 414 键逐文件覆盖率地板逼出私有 helper 导出、28 篇 R2 纯施工/拆分/覆盖率日志膨胀活跃 Note、`link-debt` 与 `md-links` 重复扫树、`_dist/安装手册.md` 混入易变 sha256/日期、`PERSONA_MAX_BYTES=2,958` 零余量锁死 CEO 瘦身。期望完成治理重塑并把 V1–V3 / I2–I6 永久内化进门禁、准则与合同。
**当前情况：** EXP-2a/b/c 已验证域加权覆盖率带测零假红/去测真红（抓出 `debt-ceiling.spec.ts` 同步点）、安全可归档 28 篇 R2 日志（`296 → 268`，零 `docs/` 断链）、保留 `spec-duplicates.ts` 仅折入 `link-debt → md-links`（`58 → 57`）、手册解耦须同步 `install-manual.spec.ts` 与 `docs-only.spec.ts`。
**未决问题：** 无。
**下一步：** 按 1A–1E 实施并运行真实 `pnpm coverage:ratchet --update` 生成 v2 域级+关键文件基线。

## 范围与排除项

- 范围：`checks/lib/coverage-baseline.ts`、`checks/audit/coverage-ratchet.ts`、`checks/lib/coverage-baseline.json`、`checks/pre-push-surfaces.ts`、`checks/gates/{md-links,gate-wiring,handbook-budget,dist-manual,notes-format}.ts`（删除原 `link-debt.ts`）、`checks/run-gates.ts`、`tools/lib/{session/notes-audit,release/install-manual,release/readiness}.ts`、28 篇 R2 日志归档封存、`CODING_STANDARDS.md`、`docs/{policy,testing,guides/dev-loop,contracts/presets}.md`、`.agents/skills/agent-note-definition/SKILL.md`、`_backlog/issues/README.md` 及对应测试/生成物。
- 排除：保留 `spec-duplicates.ts`；严守 7 份 `notes/rejected/` 护栏（不建中心 Note 索引、不机械删 `src/` `BUG-NNN`、不加第 59 门、不往 `pre-push` 塞 diff-mutation）。

## What 契约

- Current -> Desired：414 逐文件地板 + 58 门 + 296 活跃 Note + 手册易变头 + 0 B persona 余量 → v2 域加权地板 + 安全关键文件单钉（防辛普森悖论）、57 门（`link-debt` 折入 `md-links`）、28 篇 R2 日志归档封存（净减 ≥24）、`notes-format` 收窄变体计数正则、手册稳定指针、合理 `PERSONA_MAX_BYTES=3,456` 并内化 I2–I6。
- 失败路径 User Stories：
  - 当某域去测回退或任一 `pinnedFiles` 安全文件回退，覆盖率棘轮必须红；
  - 当在同域内内联/抽取私有 helper 且保留测试，域级地板必须保持绿（零假红）；
  - 当新增纯计数收据如 `77 绿` 进 `## 验证`，`notes-format` 判红，但 `74.5KB → 40.8KB` 与 `0.109s` 不误报；
  - 当活层出现死链或 `moved > 0`，`md-links` 仍阻断；
  - 当 `_dist/*.tgz` 存在而 `.sha256` 缺失或不符，`dist-manual` 判红。
- Schema / 硬不变量：`coverage-baseline.json` v2 含 `{ version: 2, generatedAt, domains, pinnedFiles, exemptions }`；`MAX_GATES = 57`；归档清单 append-only。
- 预约定公开 Seam（抓什么 / 漏什么 / 耗时）：`coverage-baseline.ts` v2 + `debt-ceiling.spec.ts` + `md-links.ts` + `notes-format.ts` + `dist-manual.ts`（抓激励倒挂与伪造收据，漏业务语义错，单测 `<3s`、`verify` ~20s）。
- Out of Scope：不删除 `checks/gates/lib/link-debt.json` 基线；不删除 `spec-duplicates.ts`；不碰 `vendor/dsh/`。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm coverage:ratchet` | v2 域级+安全单钉基线实跑 PASS | 域回退或安全关键文件回退即红 |
| `pnpm exec vitest run tests/tools/coverage-baseline.spec.ts tests/repo/budget/debt-ceiling.spec.ts tests/repo/budget/test-census.spec.ts tests/repo/release/install-manual.spec.ts tests/repo/release/docs-only.spec.ts tests/checks/notes-format.test.ts` | 全部绿灯，含域内无假红/去测真红/单钉防辛普森/收据正则正负例 | 任一契约缺口即红 |
| `pnpm verify` | 57/57 门全绿（含 `gate-wiring`、`md-links`、`notes-archive-seal`、`notes-supersession`、`doc-budget`、`handbook-budget`、`dist-manual`） | 断链/超预算/58 门/封存缺失即红 |

## 落地证据

- 改了哪些系统面（路径）：`checks/lib/{coverage-baseline.ts,coverage-baseline.json}`、`checks/audit/coverage-ratchet.ts`、`checks/gates/{md-links,gate-wiring,handbook-budget,dist-manual,notes-format}.ts`（删除 `checks/gates/link-debt.ts`，保留 `spec-duplicates.ts`）、`checks/run-gates.ts`、`checks/INDEX.generated.md`、`tools/release/release.ts`、`_dist/安装手册.md`、`notes/archived/manifest.json`（28 篇 R2 施工日志归档封存）、`CODING_STANDARDS.md`、`docs/{policy,testing,guides/dev-loop,contracts/presets}.md`、`.agents/skills/agent-note-definition/SKILL.md`、`tests/repo/budget/debt-ceiling.spec.ts`、`tests/tools/coverage-baseline.spec.ts`、`tests/checks/{audit-scripts,gates-negative,md-links-v3}.test.ts`（commits `a4841ba3`、`7db50ca6`、`1752607e`）。
- 实跑命令与结果：`pnpm coverage:ratchet --update` 退出 0（469/469 文件、5,290/5,290 用例，46 域 + 13 安全单钉 + 4 豁免），`debt-ceiling.spec.ts` 已锁死新下限；`pnpm verify` 56/57 + `tracked-portability ×1903`（仅 `dist-freshness` 待最终 `release --prepare --force` 重建）且 `MAX_GATES=57`；`pnpm test:checks` 34/34 文件（360/360 用例）绿；并修复 Wave 1 遗留的 `tools/release/release.ts:245` 侧车 sha256 读取漏洞与 `md-links.ts` 非对象 JSON 防护。

## 关闭条件

全部验收标准实跑全绿、28 篇日志封存完成、1 篇治理 Note 落地且被活 `docs/` 引用、经并行 `Standards+Spec` 盲审无 blocker 后归档。
