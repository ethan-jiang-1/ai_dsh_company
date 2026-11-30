---
status: 已修
severity: P2
opened: 2026-11-28
---

# BUG-411：动议卷宗草稿按钮缺少可点视觉暗示，且高管档案「近期参与动议」三列硬挤截断

> 严重级别：P2（可读性与交互辨识缺陷：动议卷宗草稿文件呈无框纯文本难以识别可点击；高管档案近期动议复用定宽 `11rem` flex 造成大块留白与窄列截断；满数据 HQ 列表长审批文案将「进入会话」按钮压成两行竖折；且此前 16 页实拍未覆盖无遮挡 Hero 与有数据多成员/待办/看板/DAG/待拍板双签场景）｜发现：2026-11-28｜状态：已修（`acbeb827` / `a586b619`）｜审查：独立只读盲审两轮通过（`cb8cce44-b1f2-40a6-84de-e920b6427d70`，0 阻断）｜留痕：Note [2026-11-28-flagship-ux-ui-dsh-showcase.md](../../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)

## 症状

1. 实图 `runtime/tmp/gap-audit-after/r09-resource-motion.png` 中，「草稿文档（2）」下的 `cfo-margin-audit.md` 与 `eng-feasibility-req001.md` 使用 `variant="ghost"` 按钮，静止态无边框、无底色、无文档图标，肉眼看起来像两段悬空纯文本。
2. 实图 `runtime/tmp/gap-audit-after/r10-resource-role.png` 中，「近期参与动议」每行复用通用 `.wk-row.wk-row-button`（横向 flex 且 `.wk-row-name` 固定 `11rem`），导致 slug 右侧留大块空白、日期悬浮中间、右侧结论被挤成极窄一列且两行截断。
3. 实图 `runtime/tmp/gap-audit-after/r11-hq-overview.png` 满数据回放时，HQ「待处理审批与问询」行内长审批文案把 `.wk-hq-row` 右侧「进入会话」按钮挤成两行竖折（`进入\n会话`），原因是 `.wk-hq-row-label` 为 `flex: 1 1 auto` 且同排 Tag/Button 缺少 `flex: none; white-space: nowrap`。
4. 此前实拍脚本 `r01` 被迟来「开始使用」弹窗遮挡、`r03`–`r06` 均为空/单人态，未对有数据的多成员/待办/看板/DAG/待拍板双签做真 Chromium 复验。

## 运行面

- **面 = client**：
  - [company-resources.tsx](../../../packages/company-pack/src/client/ux/company-resources.tsx#L275-L292,L398-L412)
  - [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts)

## 复现

```sh
pnpm test tests/client/ux/company-resources.spec.ts tests/client/ui/client-css.spec.ts
```

`MotionDossierTab` 草稿按钮渲染为无外框 `ghost` 按钮且无文档图标标识；`RoleProfileTab` 近期动议列表无专属两行堆叠布局类（`.wk-role-motions` / `.wk-role-motion-row`）。

## 根因与证据

- [company-resources.tsx](../../../packages/company-pack/src/client/ux/company-resources.tsx#L280-L288) 草稿入口使用无边框 `variant="ghost"`；
- [company-resources.tsx](../../../packages/company-pack/src/client/ux/company-resources.tsx#L398-L411) 近期动议列表直接复用横向 `.wk-row`，吃到 [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts#L175-L182) 的 `display: flex` + `.wk-row-name { flex: 0 0 11rem }`；
- [styles.ts](../../../packages/company-pack/src/client/ui/styles.ts#L1229-L1245) 中 `.wk-hq-row-label` 为 `flex: 1 1 auto` 且 `.wk-hq-row` 同排 Tag/Button 未锁 `flex: none; white-space: nowrap`，长文案触发 flex 压缩时把「进入会话」折成两行。

## 失败类与同类排查

- **失败类**：窄右栏容器内误复用宽表横向 flex 行样式与低辨识 `ghost` 按钮。
- **同类排查**：核查同右栏 `LedgerTab`（已用 `.wk-ledger-list .wk-row` 纵向 grid）与 `DeliverablesTab`（已用 `.wk-deliverable-list .wk-row` 纵向 grid），仅 `RoleProfileTab` 近期动议、`MotionDossierTab` 草稿按钮与 `.wk-hq-row` 动作按钮遗留问题；CSS 改动严格遵守纯 `--dsw-*` 令牌与标准圆角令牌。

## 已修判定

- 同一条命令 `pnpm test tests/client/ux/company-resources.spec.ts tests/client/ui/client-css.spec.ts` 修前红、修后绿；
- 草稿入口使用 `variant="outline"` + 紧凑文档图标与可辨识按钮样式；高管档案近期动议改用 `.wk-role-motions` 两行堆叠布局（首行 slug 粗体 + 右齐日期，次行通栏结论摘要）；`.wk-hq-row > :not(.wk-hq-row-label)` 固定 `flex: none; white-space: nowrap` 且 `.wk-hq-row-label` 用 `flex: 1 1 0` 保证「进入会话」单行不换行；同步补跑无遮挡 `r01` 与满数据多成员/待办/看板/DAG/待拍板双签/委派轨迹的真 Chromium 端到端实拍并逐张目视核验。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`、`packages/company-pack/src/client/ui/styles.ts`、`tests/client/ux/company-resources.spec.ts`、`tests/client/ui/client-css.spec.ts`。
- 红：先加 `BUG-411` 用例后实跑 `pnpm test tests/client/ux/company-resources.spec.ts tests/client/ui/client-css.spec.ts` → `2 failed | 22 passed (24)`（草稿按钮缺图标与 `.wk-resource-draft-btn`，近期动议缺 `.wk-role-motion-row`）；补充 `.wk-hq-row` 与 `.wk-role-motion-head > .wk-meta` 守卫后实跑 `pnpm test tests/client/ui/client-css.spec.ts` → 分别 `1 failed | 18 passed (19)`。
- 绿：补齐草稿 `outline` 芯片与文档图标、`.wk-role-motions` 纵向两行堆叠（含 `.wk-role-motion-head > .wk-meta` 防日期折行）与 `.wk-hq-row` 单行不换行样式并补草稿 `outline` 类断言后复跑 `pnpm test tests/client/ux/company-resources.spec.ts tests/client/ui/client-css.spec.ts` → `24 passed (24)`、`pnpm test tests/client/ui/client-css.spec.ts` → `19 passed (19)`（首修 `acbeb827`，N3/N4 加固 `a586b619`）；满数据 16 页真 Chromium 实拍 `r01`/`r03`/`r04`/`r05`/`r06`/`r09`/`r10`/`r11` 逐张核验通过（`r01DialogCount=0`、`presenceMetrics.errorCount=0`、`hqRowButtonHeights` 全 `28px` 单行、`consoleProblems=[]`）。
- 提交：commit a586b619
