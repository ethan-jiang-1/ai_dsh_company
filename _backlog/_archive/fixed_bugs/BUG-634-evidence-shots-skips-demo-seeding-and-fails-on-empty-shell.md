---
status: 已修
severity: P1
opened: 2026-12-08
---

# BUG-634：`--evidence-shots` 隐式开启布局审计，但截图档在隔离盘上缺少审计所需的前置现场 ⇒ 文档化组合 `ui-scene --isolated --evidence-shots` 必红

> 严重级别：P1（升级后新增的取证档不可用）｜发现：2026-12-08｜状态：已修｜审查：agent — 车道实跑 + 具名守卫
>
> **场景**：DSH 0.2.2 二轮探索工具升级给 `ui-scene`/`cdp-probe` 加了 `--evidence-shots <dir>`（多视口 × 双主题截图取证）。

> **留痕**：commit `b8539a53`（Phase B 前置卫生）

## 症状

```text
tsx checks/lanes/ui-scene.entry.ts --isolated --evidence-shots /tmp/ev-shots   # exit 1
```

失败项：

```text
active-chat: failed to open an active non-blank conversation
vendor-dom-hook: missing [data-dockkit-strip-tabs]
vendor-dom-hook: missing [data-row-key]
vendor-dom-hook: missing [data-shortcut-modal="settings"]
```

截图仍产出 3 张（hero/HQ/dark），但整档判 FAIL——想"只要几张截图"的使用者拿到的是红车道。

## 运行面

`checks/lanes/ui-scene.entry.ts`（隔离盘 seeding 分支 + cdp-probe 子进程参数）、`probes/browser-visual/cdp-probe.ts:398`。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --evidence-shots /tmp/ev-shots
```

对照（同为空壳盘、但走 demo 会话 seeding 的档）：

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check   # ALL PASS
```

## 根因与证据

已实测确认的三条事实（本次只报不修，第 3 条是"修法未闭合"的证据）：

1. `probes/browser-visual/cdp-probe.ts:398`：`const auditLayout = flag('--audit-layout') || evidenceShotsDir !== undefined`
   ⇒ **只要要截图就整档跑布局审计**（hero/HQ/warroom 截图取自审计各步），参数语义是隐式耦合的。
2. `checks/lanes/ui-scene.entry.ts` 的隔离盘 seeding 条件 = `AUDIT_LAYOUT || SLASH_CHECK || SEEDED`，
   **不含 `EVIDENCE_SHOTS`** ⇒ 该组合起在空壳盘（无 demo 会话、无成品/台账样本）。
3. 实验（2026-12-08，临时把 `EVIDENCE_SHOTS` 并入 seeding 条件后重跑）：demo 会话**确实**被种下
   （HQ 决策档案能读到 15 份成品、侧栏有 REQ-001 会话），但该档**仍然**红在同一组断言
   （`active-chat: failed to open an active non-blank conversation` + 三条 `vendor-dom-hook: missing …`），
   而同参数的 `--isolated --audit-layout`（无 `--evidence-shots`）当次 **PASS**。
   ⇒ 截图档与审计前置之间**还有一个未定位的差异**（不是单靠 seeding 能补齐的），需要单独排查
   `--evidence-shots` 在 cdp-probe 内部改变了哪一步的页面状态（截图发生在审计步骤之间）。

未确认、不写进结论的部分：截图步骤是否把侧栏折叠/导航状态改掉、`vendor-dom-hook` 三条缺失是否只是
`active-chat` 失败后的连锁（同一函数里的后续接管）。

## 失败类与同类排查

- 失败类：#6 工具链/参数语义（隐式耦合 + 前置 seeding 未覆盖）。
- 同类排查：`ui-scene` 其余参数组合逐档实跑——`--isolated --seeded`（PASS）、`--isolated --seeded --lang en`（PASS）、`--isolated --audit-layout --slash-check`（PASS，除 BUG-633 外）、`--isolated --expected`（PASS，金样一致）、`--isolated --seeded --audit-layout`（PASS，除 BUG-633 外）；守护条件（`--seeded/--expected/--lang en` 必须配 `--isolated`、`--steps` 与 `--slash-check` 互斥）均在参数解析期 fail-closed，无同族洞。

## 修复方案与范围（候选，未实施）

- 必做：在入口层把"截图 ⇒ 审计"的隐式耦合显性化（`checks/lanes/ui-scene.entry.ts` 在 `EVIDENCE_SHOTS` 存在时同步传 `--audit-layout` 并按其前置 seeding），让参数语义自解释；
- 必做：定位第 3 条实验里仍未补齐的前置差异（建议先在 cdp-probe 的截图步骤前后各打一次页面状态快照，比较 `[data-dockkit-strip-tabs]`/`[data-row-key]`/侧栏折叠位）；
- 可选：`cdp-probe` 侧把"截图"与"审计判红"解耦（截图模式只取证不判红），需先确认快照不复用审计步骤。

零 `vendor/dsh/` 改动。

## 已修判定

- `pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --evidence-shots /tmp/ev-shots` ALL PASS 且产出多视口/双主题截图；
- 其余四档组合（`--seeded` / `--seeded --lang en` / `--audit-layout --slash-check` / `--expected`）仍全 PASS；
- 截图目录里的 hero/HQ/dark 三张仍在（取证能力不变）。

## 修复证据

- 改动面：`probes/browser-visual/cdp-probe.ts`、`tests/tools/cdp-probe-phase-b-preflight.spec.ts`
- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --evidence-shots /tmp/ev-shots`
- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --evidence-shots /tmp/ev-shots`
- 提交：commit b8539a53

红 = 2/2 稳定失败在 `active-chat: failed to open an active non-blank conversation` + 三条 `vendor-dom-hook: missing …`；
绿 = 同档 2/2 ALL PASS 并产出 4 张截图（01-hero / 02-chat-warroom / 03-hq-executives / 04-hq-dark）。
根因是"截图档多跑几次 Page.captureScreenshot 往返"改变了 Phase B 起点的页面状态：窄屏块把左栏收进抽屉后没恢复，
`[data-row-key]` 实测 0（同参 `--audit-layout` 同刻 = 7）。修法 = Phase B 前置卫生（关弹层 + 清草稿 + UI 自愈展开侧栏），
reload 仅兜底（先试 reload 的版本会把重连浮层盖到页签条上，反而让 `hub-subtabs` 命中测试假红）。
