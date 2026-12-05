---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-571：390px 下设置弹窗两栏不塌，正文列只剩 154px，权限/语言/字号一字一行

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：Note notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md
>
> 审查：agent — 独立只读盲审两轮（首轮 8 阻断 + 复审 4 阻断，全部修复后归档）
>
> 运行面：**vendor**（DSH `ui-settings-general` 弹窗布局）；公司包不能修，只能提上游或做入口降级。

## 症状

1. 390×844（移动/窄窗）打开「更多 → 设置 → 通用设置」：对话框本身 342×796 在屏内、关闭键可见，但左侧导航固定 164px，右侧内容滚动列只剩 **154px** 宽（`x=212 y=78 w=154 h=742`，`scrollHeight=3918`）。
2. 视觉上权限说明、语言下拉、字号说明全部**一字一行**换行；「外观」三选一（浅色/深色/跟随系统）被纵向堆成三整行。760px 时同列宽 524、1440px 时 612，说明窄屏断点缺失而非内容问题。
3. 不是“内容不可达”（可滚），而是**明显不可读**，在这块屏上改设置的成本极高。

## 运行面

`vendor`：DSH Web 设置弹窗（`ui-settings-general` / `ui-settings` 布局）。

## 复现

```text
1. 390×844（isMobile 也可）冷启动 → 选 company-workspace → 左下「更多」→「设置」→「通用设置」。
2. 量取 [role="dialog"] 与右侧内容列：dialog 342×796；内容列宽 154、scrollHeight 3918。
3. 对照 760×900：内容列 524、scrollHeight 1092；1440×900：612 / 946。
```

截图：`runtime/uxprobe/shots/adaptive-001-settings-390.png`（问题可见）、`adaptive-001-settings-760.png`（正常对照）。

## 根因与证据

- 两栏 grid 在窄屏没有单列断点：左导航固定 164px 挤压内容列。
- 实测 772→760 正常、390 崩，属断点缺省；不是字体或长文本导致。
- `aria-modal=true`、焦点陷阱 30 次不逃逸、Esc 关闭回焦点均正常（不是键盘问题）。

## 失败类与同类排查

- 失败类：窄屏布局断点缺失（两栏未塌成单列）。
- 同类：设置弹窗在 900×700 下为 800×652，仍在视口内；其他原生弹层（模型/工作区/CEO）在 390 下均在屏内，本项唯一。
- 未覆盖轴：其他语言（en 同构）、深色主题、200% 缩放。

## 修复方案与范围

- **上游提案**：设置弹窗在 `< ~480px` 改单列（导航折叠为下拉或横向 tab），内容列 ≥280px。
- 包内不重造设置弹窗；仅记录上游提案，避免在 `company-pack` 内改 vendor 组件。
- 不改 `vendor/dsh/` 任何字节。

**本批落法（2026-12-05，包内降级）**：`packages/company-pack/src/client/ui/styles.ts` 加 `@media (max-width: 480px)` 块，对准设置弹窗唯一稳定接缝 `[data-shortcut-modal='settings']`：弹窗改纵向、导航压到顶部成横向条、正文列吃满面板（390px 下内容列 342px、正文内宽 310px）。上游建议（留在本卡）：`ui-settings-general` 应在窄视口改单列并保持正文列 ≥ 280px。退役条件见 `notes/implemented/bug-fix/2026-12-05-vendor-client-gap-degradations.md` 的「后果」节。

## 已修判定

390px 下设置弹窗为单列、正文列 ≥280px；权限/语言/字号可正常成句阅读。外观三选一仍按 vendor 的纵向选项行呈现（可读可点；属上游呈现形态，非本卡判据，残余登记在 Note）。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`
- 红：`pnpm test tests/client/ui/settings-narrow-layout.spec.ts`（把媒体查询断点改成 479px 后实跑：2 failed，480px 块与单列声明两条断言红）
- 绿：`pnpm test tests/client/ui/settings-narrow-layout.spec.ts`（修复后 2 passed）
- 提交：commit 41cf4183
- 真浏览器：390×844 打开「设置 → 通用设置」→ 内容滚动列 342px（修前 154px）、正文内宽 310px、导航成顶部横条；截图 `runtime/uxprobe/shots/ux-001-settings-390.png`
