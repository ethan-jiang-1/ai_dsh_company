---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1206：角色档案「近期参与动议」把 5 个 `全员五人` 历史动议算成 CMO 参与 → 8 条里 5 条是假的

> 严重级别：P1（用户可见事实错：CMO 的档案列了 5 条没参与的动议；台账的参与规则说 全员五人 只是 2026-11-05 前的五人）｜发现：2026-12-27｜状态：已修（9c3118a0）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 9c3118a0）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 角色档案分支
>
> **留痕**：commit 9c3118a05949d0671d1d8fbd1c761ec719134e29

## 症状

高管班子 → CMO → 查看档案 → 近期参与动议列出 8 条。按台账参与字段，CMO 真正参与的只有 `pengzhou-talent-2026`（全员六人）、`mindsleap-fundraising-bp`、`reconciliation-product` 三条；另外 5 条（`datacenter-cpu-gpu-2026`、`ai-transformation-2026-v2`、`nearshore-annual-quote-2026`、`role-boundary-diagnosis-2026`、`all-in-ai-2026`）都写 `全员五人`（历史五人制，CMO 还未入席）。CMO 档案却说它参与了。

## 运行面

client UI：HQ 高管班子 → 查看档案 → RoleProfileTab → 「近期参与动议」的 role 匹配。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1206/1207"
cd "$(git rev-parse --show-toplevel)" && PLAYWRIGHT_BROWSERS_PATH="$PWD/runtime/pw-browsers" npx tsx runtime/tmp/hunt-resources-role-evidence.ts
# rows where actual CMO participant: [pengzhou-talent-2026, mindsleap-fundraising-bp, reconciliation-product]
# rows shown but CMO not participant: [datacenter-cpu-gpu-2026 (全员五人), ai-transformation-2026-v2 (全员五人), nearshore-annual-quote-2026 (全员五人), role-boundary-diagnosis-2026 (全员五人), all-in-ai-2026 (全员五人)]
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:1444-1446`：`if (/全员|\ball\b/i.test(row.roles)) return true` —— 把 `全员五人` 当「全员」匹配给现在六个角色（含 CMO）。
- 台账参与规则（motion-ledger）说明：`全员五人` 是 2026-11-05 六人扩编前的历史五人集（ledger line 11）；`全员六人` 才是全员。
- 现有 BUG-416 的测试只加一行 `全员六人` 断言六个角色都含，没有 `全员五人` 的负例。

## 失败类与同类排查

失败类 9（client UI）/ 匹配过宽。同类：`/全员/` 在参与列的其它消费点（RoleProfileTab、摘要等）；归属应该是「全员N 与当前 org 人数」或直接按当前的六人 = 全员六人。去重：BUG-416/BUG-522（别名匹配）不同。

## 最低层下沉

最低层 = 纯函数（roles 参与匹配）单测 + 同 harness。可在 `tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

`全员五人` 只匹配当时的五人（CEO + 五 VP 里的五人集或按 date < 2026-11-05 也），不能匹配后来扩编的 CMO。至少：`/全员五人/` 不返回 true 对当前六 role；`全员六人` 才全匹配。补历史五人/当前六人两例。

## 已修判定

CMO 的近期参与动议只有 3 条（真参与）；`全员六人` 的 6 角色匹配保持（负控）。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`、`tests/client/ux/company-resources.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1206 的回归测试）运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ux/company-resources.spec.ts -t "BUG-1188|BUG-1205|BUG-1199|BUG-1204|BUG-1206|BUG-1207"` 实测 6 failed（BUG-1206：全员五人 被匹配给 CMO）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ux/company-resources.spec.ts -t "BUG-1188|BUG-1205|BUG-1199|BUG-1204|BUG-1206|BUG-1207"` 实测 6 passed；同批 6 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit ed4fb82da7070be253eb95c0ffa659238d85abd4

盲审 blocker 修复在 commit 9c3118a0（上列改动面在该提交仍被触及的路径）。
