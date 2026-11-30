# Agent Note: `snapshots/` 正名：冻结附件区，不搬树

Status: implemented

> Owns: `snapshots/README.md`
> Pin: `snapshot-index`
> Supersedes: 无

> （2026-11-30 落地）

上游 = 用户 2026-11-30「snapshots/ 底下的安排不知道合理还是不合理，先到 vendor/dsh 挖掘、充分理解意义之后安排恰当，再教育一下怎么充分利用」；
授权 = 用户在 A 正名不搬树 / B 搬 corpora / C 再改 probes 名 三档里选 A。

## 问题

[snapshots/README](../../../snapshots/README.md) 自称「合成回放 fixture」，[docs/testing.md](../../../docs/testing.md) 又把 DSH `docs/testing.md` 列为思想源头——
读者会按 vendor 定义预期。但 vendor 的 [snapshots/AGENTS.md](../../../vendor/dsh/snapshots/AGENTS.md) 一句话封死范围：
「只收会话 JSONL 既是回放输入又是期望输出的测试」，非会话驱动的期望输出归 owner-local，证据归档不进树。
本仓四桶里只有 `replay/` 符合；`visual/`（UI 金样）、`probes/`（真模型证据归档）、`corpora/`（评估语料）都是 vendor
明确不放的东西。实质上本仓把 `snapshots/` 当成了「有预算、有索引的冻结附件区」——本地定义自洽，但没说出来。

另三处实锤缺陷：① [docs/architecture.md](../../../docs/architecture.md) 与 [runtime/README.md](../../../runtime/README.md)
指向 README 里已不存在的「Run trace 引用合同」节（`orient --scenario` 只把 README 当场景清单用）；② `SNAPSHOT_KINDS` 在
[repository-layout.mjs](../../../tools/lib/core/repository-layout.mjs) 与 [snapshot-index.mjs](../../../checks/lib/snapshot-index.mjs) 各手抄一份；
③ `snapshots/probes/`（探针产物）与顶层 `probes/`（探针脚本）同名异义。

## 决定

1. **正名不搬树**：README 改为「冻结测试资产」，按四类资产分层，每类写明与 vendor `snapshots/` 的关系
   （✅ 同概念 / ⚠ vendor 归 owner-local / ❌ vendor 不放）与各自守卫门。
2. **明写 `replay/` 与 vendor 的四处有意识分叉**（布局、manifest 字段、workspace 种子、新鲜度门）。vendor manifest 是封闭
   schema（`exactKeys` 拒未知字段），本仓加的 `agentPreset` / `replayEligible` 等会被拒；本仓自解析 + 自算 sidecar，
   永远不能直接套 `defineXxxSnapshotSuite`——写出来，下次想「直接用 vendor 的 suite」的人不至于撞墙。
3. **悬空指针改指真家**：run trace 四件套的定义与用法唯一家 = [docs/guides/orient.md](../../../docs/guides/orient.md)；
   architecture / runtime README 两处改指它，并把 `snapshots/README` 降为「可算场景清单」。
4. **`SNAPSHOT_KINDS` 收单源**：唯一家 = [repository-layout.mjs](../../../tools/lib/core/repository-layout.mjs)，
   [snapshot-index.mjs](../../../checks/lib/snapshot-index.mjs) 只 re-export（场景发现与索引覆盖读同一张表）。
5. **[docs/testing.md](../../../docs/testing.md) §4「证据三分法」改为只指向 README**——不枚举、不写死计数（D28），不留第二本账。

## 备选方案

- **B · 搬 `corpora/` 到 `tests/fixtures/`**：性质上更对（eval 输入 fixture），但要改 5 个消费者路径 + notes 链接 +
  `retired-path` 回溯；收益只是「更像 vendor」，而 vendor 本来就没有 corpora 这个概念——搬了也不算对齐。
- **C · 再把 `probes/` 改名 `evidence/`**：能消撞名，但 `entry-probe` / `human-loop-e2e` / `attention-e2e` / `harvest-probe`
  四条车道 + `repository-layout.spec` + 历史 Note 全要跟；先用 README 一句警示顶着，等真有人踩坑再升格（policy P2）。
- **全面对齐 vendor（扁平等布局、去掉 `replayEligible`、套 vendor suite 工厂）**：会丢掉两处填补真空的本地发明——
  三态 + 带日期理由、静态新鲜度门。vendor 不需要它们是因为 vendor 的 snapshot lane 在 CI 跑；本仓的 replay 是手动第三档。
- **只修指针、README 不动**：标签错位正是用户最初困惑的根源，不修等于没回答。

## 状态事实与载体

- 定位、四类、vendor 分叉表：唯一家 = [snapshots/README](../../../snapshots/README.md)；[docs/testing.md](../../../docs/testing.md) §4 只指向它。
- run trace 四件套：定义 = [docs/guides/orient.md](../../../docs/guides/orient.md)；[docs/architecture.md](../../../docs/architecture.md) §2
  与 [runtime/README.md](../../../runtime/README.md) §四 都指 orient.md。
- `SNAPSHOT_KINDS`：唯一家 = [repository-layout.mjs](../../../tools/lib/core/repository-layout.mjs)；[snapshot-index.mjs](../../../checks/lib/snapshot-index.mjs) re-export。
- 不动：目录结构、任何场景内容、门禁判据、`SNAPSHOT_KINDS` 的值（含 `archive`，留给 `convergenceSlices` 记账）。

## 未覆盖轴

- [policy] `visual/` 按 vendor 该 owner-local；本仓无 `apps/web` 且需真浏览器 + 真 web app，没有比这里更好的 tracked 家，留此并在 README 标 ⚠ 而非 ✅ → `snapshots/README.md`
- [policy] `snapshots/probes/` 与顶层 `probes/` 撞名只加警示未改名，等真踩坑再按 P2 升格 → `snapshots/README.md`
- [covered] `replay/raw/lead.jsonl`（38K）入库与 vendor「不留原始录制」不一致；本仓留它是为了能重跑 `--prepare`，README 分叉表「布局」行已登记，不另立规矩 → `checks/lanes/replay.e2e.mjs`
- [environment-gap] `docs/testing.md` headroom 余量 <200B，下次再改它要先搬内容再写 → `checks/gates/doc-budget.mjs`

## 验证

红（修前 / 修中）：
```text
grep -n "Run trace\|四件套\|引用合同" snapshots/README.md
#   （零命中——而 docs/architecture.md:45 与 runtime/README.md:52 都指向这一节：悬空实锤）
grep -rn "SNAPSHOT_KINDS\s*=" tools checks --include=*.mjs
#   tools/lib/core/repository-layout.mjs:67 + checks/lib/snapshot-index.mjs:8（两份手抄）
pnpm verify   # 首版 README 把 vendor 的 owner-local 目录写成一个本仓与 vendor 根都没有的裸路径：
#   FAIL bare-path: snapshots/README.md:5 → 该裸路径不存在（双树均无）
#   FAIL bare-path: snapshots/README.md:14 → 该裸路径不存在
#   ⇒ 改为 vendor 真实目录 `apps/web/tests/expected/`（双树查命中 vendor/dsh/）——门禁抓到了我自己的错，是好门禁
```

绿（修后）：
```text
pnpm verify
#   PASS doc-budget docs/architecture.md (7504/8448B) · docs/testing.md (10393/11136B)
#   PASS snapshot-index ×10 · nav-count-claims ×120 · retired-path ×310 · bare-path 本改动面零命中
#   ⚠ 全树其余红（本轮观察 25 → 21 → 11，随并发迁移推进递减）= 并发 run 目录退役迁移（env.sh 正迁入 tools/ 某组、目标仍在变；
#     link / notes-link / bare-path / link-debt / notes-archived-links / retired-path 对 run/* 的引用、run-ops.md headroom、
#     script-index 散件、dev-product-parity）+ test:checks 的 gate-wiring 75 > 74 封顶（该迁移新加门禁）——
#     归该迁移 owner，本 Note 不动；修前基线 verify: ALL PASS（74 门）
pnpm exec vitest run tests/repo/budget/snapshot-index.spec.ts tests/repo/structure/repository-layout.spec.ts
#   2 files / 12 passed（re-export 不改纯逻辑 spec）
pnpm exec vitest run tests/repo/
#   310 passed / 3 failed——3 条全是 run/（runtime-layout / checks-index / typecheck-coverage-claim）
grep -rn "SNAPSHOT_KINDS\s*=" tools checks --include=*.mjs
#   仅 tools/lib/core/repository-layout.mjs:67（单源）
```

未验：`pnpm orient --scenario replay/foundation-workspace` 未重跑（本轮只改它读的 README 的框，不改为它供数的 manifest）。
