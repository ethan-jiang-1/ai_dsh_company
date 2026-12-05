---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-567：HQ「试用此场景」静默覆盖当前会话里未发送的草稿，无确认、无回执、无撤销

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 070c0a00
>
> 审查：agent — 随本批独立只读复审（policy §P5）

## 症状

1. 用户在一个空白公司会话里输入了一段还没发送的草稿（例如 `DRAFT-HQ-KEEP-9f2`），然后从侧栏进入「梦之队总部」，在总部总览点击任意一张示范卡片的「试用此场景」。
2. 回到会话后，原有草稿被整段替换成场景 prompt（「请以 CEO 身份牵头一次新产品立项…」），**没有任何确认、Toast 或撤销入口**；会话也没有换成新会话（仍是原来那个空白会话）。
3. 用户输入的原文无法找回；若用户没注意直接回车，会把场景 prompt 误当成自己的请求发出。

影响面：`client`（HQ 总览「快速发起示范场景」→ `startStarterMotion`）。

## 运行面

`client`（`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`）。

## 复现

起始：已选 `company-workspace`，停在空白会话；composer 非空。

```text
1. 在空白会话 composer 输入 `DRAFT-HQ-KEEP-9f2`（不要发送）。
2. 侧栏点「梦之队总部」→ 总部总览 → 点第一张卡片「试用此场景」。
3. 观察 composer：原草稿被替换为「请以 CEO 身份牵头一次新产品立项：…」。
实际：草稿静默丢失，会话不变，无确认/Toast/撤销。
期望：保留草稿并询问是否覆盖/追加；或新建一个会话承接场景，原草稿不动；至少给出可撤销回执。
```

证据脚本与截图（本机、未入库）：`runtime/uxprobe/hq-12-draft.mjs`；`runtime/uxprobe/shots/hq-001-draft-typed.png`、`hq-002-draft-after-back.png`、`hq-003-draft-after-trial.png`。

## 根因与证据

1. `packages/company-pack/src/client/ux/register-s3-ux.ts` 的 `startStarterMotion`：
   ```ts
   startStarterMotion: (roleId: RoleId, prompt: string) => {
     scoped.layout.selectPanel(null)
     void scoped.uiWorkspace.startSession(undefined, { agentPreset: roleId, prompt, whenDraftExists: 'replace' })
   },
   ```
   `whenDraftExists: 'replace'` 明确要求上游用场景 prompt 覆盖空白会话的草稿；HQ 在调用前即关闭，用户看不到任何确认。
2. 实景验证（agent + 主代理两次独立复现）：有草稿时点击后 composer 内容变为场景 prompt，`localStorage['dsh.conversation.session-<id>']` 的 `draft.text` 被覆盖；返回 HQ 前后草稿仍在，证明不是 HQ 关闭导致的丢失，而是这条调用本身。
3. 同函数另一条缺陷 `BUG-566`（零工作区时先关 HQ 再报错）说明该入口缺统一的前置守卫；本条是同一入口的数据丢失面。

## 失败类与同类排查

- 失败类：Client 组合接线 —— 破坏性动作无确认/无回执，静默覆盖用户输入（与「先关面板再失败」同族，但后果是数据丢失）。
- 同类扫描：`register-s3-ux.ts` 中所有 `startSession` 调用——`startRoleSession`（无 prompt，不覆盖草稿）、`startStarterMotion`（本条，带 `whenDraftExists: 'replace'`）。其余 `startSession` 在 `index.ts`（角色侧的“以此角色开会”）也不带 prompt。结论：只有示范场景入口会覆盖草稿。
- 未覆盖轴：场景 prompt 长度/多场景连点时的行为；`whenDraftExists` 其它模式（append/ask）是否存在——本次未验。

## 修复方案与范围

- 默认不覆盖：向 `startSession` 传“保留现有草稿”的模式（若上游支持）；或先读 composer/store 判断草稿非空，非空时用确认对话框（覆盖 / 追加 / 取消）。
- 若产品确实要求“一键把场景填进当前会话”，至少提供 Toast + 撤销（恢复原文），并在 HQ 关闭前完成判断。
- 补 `tests/client/ux/company-hq.spec.ts`：草稿非空时点击 starter 不得静默覆盖（断言 `whenDraftExists` 不是 `replace` 或弹了确认）。
- 不改 `vendor/dsh/`。

## 已修判定

有未发送草稿时点击「试用此场景」：草稿被保留，用户得到“覆盖/追加/取消”的明确选择（或场景进入新会话），且任何覆盖都可撤销；无草稿时仍能一键把场景填入 composer。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/locales.ts`
- 红：`pnpm test tests/client/ux/company-hq.spec.ts`（回退 `startStarterMotion` 草稿守卫后实跑：`expected undefined to be 'draft-blocked'`）
- 绿：`pnpm test tests/client/ux/company-hq.spec.ts`（修复后同命令通过）
- 提交：commit 070c0a00
