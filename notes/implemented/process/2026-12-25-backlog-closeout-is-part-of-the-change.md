# Agent Note: backlog 收束是交付的一部分：研究先行，issue 与 research 同变更归档

Status: implemented

> Owns: `_backlog/README.md#一件事怎么走`
> Pin: `checks/gates/backlog-liveness.ts`
> Supersedes: 无

> （2026-12-25；用户口述的流程要求，直接落地；改的就是卡的生命周期，不另立 issue 卡。）

## 问题

backlog 的「收尾」长期靠用户说「告一段落收口」才触发，带来四个漏口：

- 需要预研、调研或实验时，起手容易写成 issue，而不是先去 `_backlog/research/` 起题；研究已经「已定性」后也没有默认把它显性化成 issue。
- issue 到 notes 的加工要求散在 backlog 章程、issue→note 方法与 notes 规则之间；写卡时没把它当成交接材料准备。
- issue 落地、bug 修好、支撑它们的研究题还留在活跃区；「已完成但没归档」要等用户提醒。
- bug 逐张修；同根因的一组没有优先收进一个 change，重复走门禁与收尾。

## 决定

1. **研究先行。** 需要预研、调研、实验而心里没数的，缺省先在 [research](../../../_backlog/research/README.md) 起题（题目录 + 题名页）；`已定性` 且结论 = 做，才升格成 [issue](../../../_backlog/issues/README.md)（Feature 或流程要求），两边互链。research 不直接变 Note。
2. **issue 是 notes 的加工入口。** 写卡就按 [issue→note](../../../_backlog/methods/issue-to-note.md) 与 [notes 规则](../../README.md) 准备（问题、真实备选、验收、承载面、`去向`）；成 Note 要过三问，过不了走 `implementation` / `none`；落地按 notes 的 lifecycle 与格式。
3. **归档是同一次变更的收尾。** issue 到离场条件就同变更归档（`note` / `implementation` 连同落地证据、审查、索引）；它消费的 research 在最后一张活卡离开时同次整目录迁走。bug 修好同变更 `已修` 归档。「收口」只做全量兜底清扫，不是归档的启动条件。
4. **bug 按根因成组。** 一个 change 尽量承载同一根因能安全收下的最大一组；每张卡仍各有已修判定与修复证据；无关的卡不硬并。`修复就绪` 的 P1/P2 非材料性授权照旧不再请示。
5. **授权内不停。** 用户已点名或已批 RFC 的工作按原授权走完整链（research → issue → note → 落地 → 审 → 归档），不再逐门请示；只有真正的用户选择（`等人拍板`）才停。

落点 = [_backlog 章程](../../../_backlog/README.md)「一件事怎么走」与相关目录 README / 门牌；[dev-loop](../../../docs/guides/dev-loop.md) 与 [close-out 定义](../../../.agents/skills/close-out-definition/SKILL.md) 的完成检查同步；机械面 = `backlog-liveness` 新增的活跃 research 消费者链接全归档检查。

## 备选方案

- **把归档留到用户说「收口」再清扫**：把流程成本转嫁给用户，活跃区也不再是「未完成」的可靠视图。否。
- **再加一个「已完成」状态或完成门**：完成是语义判断，现有 `可关闭：是` ↔ 归档已由 `backlog-liveness` 钉住；再加一层是第二个真相。否。
- **每张 research 都变 issue 或 Note**：只有结论 = 做才升格 issue，Note 还要过三问；其余按 `none` / `rejected` 等离场。否。
- **bug 一张一 change**：同根因重复走门禁和收尾，成本高；按根因聚类更便宜。否。
- **只写 prose 不加门禁**：活跃 research 的消费者链接全落在归档区是纯形状、可机械判定；并入既有 `backlog-liveness` 收掉残留。否。

## 后果

- **买到**：研究先于 issue 的缺省路径显性化；issue → notes 的加工要求写进入口；issue / bug / research 的归档成为这次变更的收尾，而不是用户的提醒；同根因 bug 的组尽量装进一个 change。
- **代价**：改流程文本与一处既有门禁；`backlog-liveness` 多一条只对「消费者行写了链接」生效的判定。消费者只写「用户委托」不写链接时仍是语义面，靠本条 + close-out 检查。
- **边界**：`去向=rfc` 仍在定性出口离场，不要求等到实施；`待落地` 不是授权，授权内才不重复请示。

## 验证

- `backlog-liveness`：活跃 research 的 `> 消费者：` 链接全部落 `_backlog/_archive/` 或 `notes/archived/` → 红；有活链接或无链接 → 绿（[spec](../../../tests/tools/backlog-liveness.spec.ts)）。
- 形状门（`doc-budget` / `md-links` / `notes-format` / `notes-supersession` / `backlog-liveness`）全部在 `pnpm verify` 里检查。
