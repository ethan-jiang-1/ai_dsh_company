# Agent Note: W5 第十一刀——四桶视图派生抽到 collaboration-inbox-view.ts（>1000 行降到 1 份）

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/lib/company/collaboration-inbox-view.ts#deriveFourBuckets`
> Pin: `tests/lib/company/collaboration-inbox.spec.ts`
> Supersedes: 无

## 问题

`lib/company/collaboration-inbox.ts` 1101 行（>1000），其中 230+ 行是「Things for me」四桶视图派生 `deriveFourBuckets` 与它专属的条目类型/视图类型，却和 notice 编解码、inbox 解析/裁剪/写入全挤在一起；W5 要求 `src` >1000 行文件 ≤1。

## 决定

新建 `lib/company/collaboration-inbox-view.ts`（240 行）：搬 `deriveFourBuckets` + 13 个条目/视图类型（`DutyAnsweredEntry` … `CollaborationInboxSnapshot`、`PendingAttention*`、`FourBucketsView`）；collaboration-inbox import + re-export（`company-hq`、`hq-*-sections`、tests 原 import 路径不变）。删掉 inbox 侧不再用的 `isRoleId`/`RoleId`/`ViewerSeatsMode` import。**collaboration-inbox.ts 1101 → 903 行**。

**W5「>1,000 行上帝文件 ≤1」达成**：此前 6 份 → 现在仅 `host/cultivation/cultivation.ts`（1609）一份。

## 备选方案

- **拆 660–980 行的 parser**：需要连带搬 asObj 等 helper 和 9 个类型，面更大；视图派生自洽。
- **让 inbox 继续定义类型、view 只 import**：会形成 type 循环 import → src-layering 实测会红；把类型也搬走。

## 后果

- **买到**：>1000 行文件计数 6→1（W5 达标）；collaboration-inbox 降 198 行。
- **付出**：新 240 行文件 + 13 个类型 re-export；`deriveFourBuckets` import 仍走原路径。
- **未覆盖**：cultivation 1609（允许剩的 1）；cultivation-copy 695 未退役；`company-hq.spec.ts` 7093 未瘦身；16+ 补丁测试文件未清。

## 验证

- `tests/lib/company/collaboration-inbox.spec.ts` + `first-shot-invariants.spec.ts` 26 绿；`tests/client/` 1305 绿；`pnpm dup` 0 clones；typecheck/lint/verify 全绿。

## 附：W5 文档同步（同轮）

- `docs/contracts/client-ui.md` 双语行从 `locales.ts` 更新为 `locales.zh.ts` / `locales.en.ts`（`locales.ts` 出口）——压字后 doc-budget 留白回到 ≥5%。
- `packages/company-pack/src/README.md`：顶层装配行补 locales 出口说明；`ux/` 清单补 company-resources 的 4 个新拆模块与 company-hq 的 `company-hq-slots` / `hq-section-store`。

相关：W5 [company-hq.spec 抽 harness/拆 Round 3](2026-12-29-r2-w5-company-hq-spec-harness-split.md)。
