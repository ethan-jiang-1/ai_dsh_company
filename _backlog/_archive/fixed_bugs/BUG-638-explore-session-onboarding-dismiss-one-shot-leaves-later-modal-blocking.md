---
status: 已修
severity: P1
opened: 2026-12-08
---

# BUG-638：`openExplorationSession` 只在开页时关一次引导遮罩——新建会话后才弹出的 onboarding（「开始使用 / 添加 API Key / 登录」）会永久盖住页面，探索脚本的点击全部落在遮罩上

> 严重级别：P1（探索工具链：点击静默失效，且**不会报错**，最难察觉）｜发现：2026-12-08｜状态：已修｜审查：agent — 实例实测 + 四档车道
>
> **场景**：无凭据/隔离盘实例进公司会话，之后点「新会话」或切到工坊/培养弹层时，客户端晚弹 onboarding。

> **留痕**：commit `49ecfa7c`（onboarding 常驻自动关闭）

## 症状

探索脚本里出现"点了没反应"：例如 HQ「高管班子 → 开始记录一项工作」点不到、培养 compose 弹窗打不开、hero 里输入 `/req check` 回车无反馈；`document.querySelector('[role="dialog"]')` 实际是 onboarding（`开始使用 | 登录 DeepSeek 账号，或添加 API Key…`），脚本自己的断言不会失败——**只是后续所有点击都被遮罩吃掉**。

本轮我自己撞了 3 次（hero 斜杠命令"静默吞掉"、compose 打不开、上一轮 `J0/J1` 的假象），追到最后都是同一个遮罩。

## 运行面

`tools/drivers/explore-session.ts::openExplorationSession`（开页时 `dismissOnboardingOverlays` 一次性调用）、`tools/lib/probe/browser-audit.ts`（遮罩正则与判据）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep
# 用 openExplorationSession 连上该实例 → 点「新会话」→ 观察 [role="dialog"] 内容
```

## 根因与证据

`openExplorationSession` 契约写着「连接…挂接绊线并关闭引导遮罩」，实现是 **goto 后调用一次** `dismissOnboardingOverlays(page)`。

而 onboarding 是**客户端事件触发的晚弹**（新建会话 / 无凭据动作），不是首屏元素；一次性调用之后没有任何再清扫机制，晚弹的遮罩就一直挂着。`ui-scene` 车道自己在若干检查前手动补了 `await dismissOnboardingOverlays(seededPage)`，但**所有临时探索脚本**（RE-03 的"一次性容器"用法）都拿不到这层保护。

旁证：把遮罩关掉后重跑，同一批点击全部生效（hero 斜杠命令有回话、compose 弹窗正常打开）。

## 失败类与同类排查

- 失败类：#6 工具链/探索底座（前置状态没清干净 ⇒ 后续断言全在错误状态上取样）。
- 同类排查：`dismissOnboardingOverlays` 的按钮启发（Continue / aria-label Close / Skip|Later|稍后|Empty+svg / Escape）已覆盖四种形态，本轮只缺"**何时再调**"；`cdp-probe` 侧有独立 `closeGetStarted`（只处理首屏），不受本卡影响。

## 修复方案与范围

`browser-audit.ts` 新增纯脚本构建器 `buildOnboardingAutoDismissScript()`：在页面里挂 `MutationObserver`（+ 首帧扫描），一旦出现匹配 `ONBOARDING_DIALOG_RE` 的 `[role="dialog"]` 就点关闭控件、没有则派发 `Escape`；`explore-session.ts` 的 `openExplorationSession` 用 `page.addInitScript(...)` 安装（每次导航都生效），并保留原一次性调用作为兜底。零 `vendor/dsh/` 改动，不改变既有 `dismissOnboardingOverlays` 语义。

## 已修判定

- 新建会话后晚弹的 onboarding 在 ~1s 内被自动关闭（`window.__dshOnboardingAutoDismissed` 计数 ≥1），探索脚本的点击恢复正常；
- `dismissOnboardingOverlays` 的既有单测与 `browser-audit.spec.ts` 全绿；
- 真浏览器 `ui-scene --isolated --seeded` 仍 ALL PASS（没有把合法弹窗误关）。

## 修复证据

- 改动面：`tools/lib/probe/browser-audit.ts`、`tools/drivers/explore-session.ts`、`tests/tools/browser-audit.spec.ts`
- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded`
- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded`
- 提交：commit 49ecfa7c

红/绿的真浏览器判据：修复前 seed 实例里点「新会话」后 `[role="dialog"]` 持续为 onboarding（"开始使用 / 添加 API Key / 登录"），
`__dshOnboardingAutoDismissed` = 0，HQ「开始记录一项工作」点不到、hero 斜杠命令无回话；修复后同一步
`dismissed = 1`、`[role="dialog"]` 归零，compose/命令恢复正常。四档车道（`--seeded` / `--audit-layout --slash-check` /
`--evidence-shots` / `client-load`）全绿，`pnpm test` 342 文件 3561 用例与 typecheck/lint 全绿。
