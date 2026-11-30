---
status: 已修
severity: P1
opened: 2026-11-28
---

# BUG-415：已归档会话未过滤致点击清空主视图踢出 HQ、培养工坊受控角色/无 `cwd` 断链，且英文培养背景摘录硬编码中文 `用户：`/`分身：`

> 严重级别：P1（主视图误清空、状态失真、主按钮无响应与英文 UI 实盘中文泄漏：点击已归档会话触发上游 `clearArchivedCurrent` 踢出 HQ 并清空主视图；HQ 培养工坊切会话角色卡死、`cwd` 缺席时按钮点无反应；英文态展开创作表单肉眼露出中文 `用户：` 与 `分身：`）｜发现：2026-11-28｜状态：已修（`1a73a218`）｜审查：独立只读盲审两轮通过（`2c769f73-2aa5-4eab-b8f0-6e1e4f2ddab0`，0 阻断）｜留痕：[批次 Note](../../../notes/implemented/bug-fix/2026-11-28-round4-ux-and-runtime-bugfixes.md)

## 症状

1. **已归档会话全链路未过滤 + 运行中子代理高管误显「待命」**：
   - 在侧栏已归档公司会话点击 `...` 菜单「在总部查看 / 培养此角色」，或在 HQ「公司会话」列表点击已归档会话的「进入会话」，会触发上游 `clearArchivedCurrent()` 直接把用户踢出 HQ 并把主对话清空为空白；
   - HQ 高管墙把已归档会话染绿为「在线 / Active」，反将 CEO 正在委派运行中的 `origin === 'subagent'` 高管全部滤掉误显为「待命 / Ready」；且 `sessionList` 跨工作区混排并把内嵌培养会话也列入。
2. **HQ 培养工坊受控角色不复位、无 `cwd` 按钮静默失效与 `活动会话为 —`**：
   - 用户曾在培养工坊切至 `CFO` 只读后回到主对话切到 `VP-Eng` 会话，再从左侧导航进入 HQ 时，培养工坊死卡在 `CFO` 只读态（不会复位到新会话 `VP-Eng`）；
   - 当主会话 `cwd === undefined` 时界面仍展示「启动培养对话」主按钮，点击毫无反应也无报错；
   - 非公司角色主会话（`viewerRole === null`）点击任意角色药丸后，只读横幅显示 `活动会话为 —`（实拍 `runtime/tmp/ux-deep-hunt/zh/12c-390-hq-cultivation.png` 亲证）；且 `localStorage` 四处裸调缺 `try/catch`。
3. **英文模式培养创作表单背景摘录硬编码中文 `用户：`/`分身：`（实拍实证）**：
   - 真 Chromium 英文运行 `runtime/tmp/ux-deep-hunt/en/10a-hq-cultivation-compose.png`（`cjkCount: 2, cjkHits: ["用户", "分身"]`）中，展开「Start recording a piece of work」后，`Reference background (optional)` 卡片内赫然显示 **`用户：`** 与 **`分身：`**；同模块 `SECRET_PATTERNS` 亦硬编码中文 `私钥`/`云访问密钥`/`password/secret 赋值`。

## 运行面

- **面 = client + lib**：
  - [company-hq.tsx](../../../packages/company-pack/src/client/ux/company-hq.tsx#L196-L216,L284-L358,L436-L468,L527-L540,L729-L764)
  - [session-chrome.tsx](../../../packages/company-pack/src/client/ux/session-chrome.tsx#L44-L157)
  - [cultivation-context.ts](../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts#L349-L371,L432-L475)
  - [cultivation-context-data.ts](../../../packages/company-pack/src/client/cultivation/cultivation-context-data.ts)

## 复现

```sh
pnpm test tests/client/ux/company-hq.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/cultivation/cultivation-context.spec.ts
```

真 Chromium 英文实拍：`node runtime/tmp/ux-deep-hunt/hunt.mjs --lang en` → `10a-hq-cultivation-compose` 实测 `cjkHits: ["用户", "分身"]`；对照上游 `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts`（L413、L484–L498，`clearArchivedCurrent`）与 `PinSession.tsx:18-34`（已归档直接返回 `null`）。

## 根因与证据

1. `sessionSummaryList`（`company-hq.tsx:196-216`）与 `session-chrome.tsx` 均未对照工作区 `archivedSessionIds` 过滤，导致已归档会话混入菜单、悬停、HQ 列表与 `primarySession` 候选；`roleStatusMap`（`:528-540`）复用了过滤掉 `origin === 'subagent'` 的 `sessionList`，漏统计运行中子代理。
2. `HqCultivationWorkshop`（`company-hq.tsx:304-307`）在 `mainSessionId` 变更时仅调用 `setLocalRole(null)` 未通知受控 `onSelectRole?.(null)`；第 437 行仅判 `mainSessionId === undefined` 未判 `cwd === undefined`；第 301/338/348/356 行裸调 `localStorage`；只读横幅在 `viewerRole === null` 时把 `—` 拼入「活动会话为 {active}」。
3. [cultivation-context.ts](../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts#L469-L472) `pickSessionTurn` 硬编码 `` `用户：...` `` 与 `` `分身：...` ``，且 [L349-L357](../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts#L349-L357) `SECRET_PATTERNS` 仅含中文 `label`，未接受 `lang: ContextLang` 参数按当前语言输出。

## 失败类与同类排查

- **失败类**：跨会话/归档生命周期未对齐上游工作区归档契约；受控状态复位漏回调；共享 `lib/` 文本拼接遗漏双语透传。
- **同类排查**：检查 `cultivation-context.ts` 其余导出函数（`decodeContextCommand`/`parseContextPayload`/`contextSummaryPair` 均已于 `BUG-338`/`BUG-405` 双语化），仅剩 `pickSessionTurn` 与 `secretLikeFindings` 漏网。

## 已修判定

- `session-chrome.tsx` 与 `CompanyHqPage` 统一排除 `archivedSessionIds`（已归档会话隐藏 HQ/培养菜单与列表入口、不污染 `primarySession` 与高管状态），高管墙 `roleStatusMap` 纳入当前工作区运行中子代理状态；
- `HqCultivationWorkshop` 切 `mainSessionId` 同步复位受控 `onSelectRole(null)`、`cwd === undefined` 明确展示等待/缺失提示不挂死按钮、`viewerRole === null` 使用专属无角色只读提示（不出现 `活动会话为 —`）、全部 `localStorage` 操作加安全降级包装，并在跨角色只读时于右侧工坊明示当前工坊归属角色；
- `pickSessionTurn` 与 `secretLikeFindings` 支持 `lang: ContextLang`（默认 `'zh'` 向后兼容，`'en'` 输出 `User:` / `Double:` 与英文密钥类别），客户端按当前语言传入；英文实拍 `10a-hq-cultivation-compose` 达 `cjkCount === 0`；
- 对应 spec 全部先红后绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/session-chrome.tsx` · `packages/company-pack/src/client/ux/company-hq.tsx` · `packages/company-pack/src/lib/cultivation/cultivation-context.ts` · `packages/company-pack/src/client/cultivation/cultivation-context-data.ts` · `packages/company-pack/src/client/cultivation/CultivationCompose.tsx` · `packages/company-pack/src/client/locales.ts` · `tests/client/ux/company-hq.spec.ts` · `tests/client/ux/session-chrome.spec.ts` · `tests/client/cultivation/cultivation-context.spec.ts`
- 红：`pnpm -s exec vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/cultivation/cultivation-context.spec.ts` 失败（已归档会话仍渲染且污染高管态与菜单、运行中子代理未置 `'running'`、切会话不复位受控角色、`cwd` 缺失仍挂死按钮、无角色只读露出 `活动会话为 —`、英文摘录含中文 `用户：`/`分身：`）。
- 绿：`pnpm -s exec vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/session-chrome.spec.ts tests/client/cultivation/cultivation-context.spec.ts` 64/64 通过（18 + 2 + 44），`pnpm typecheck` / `pnpm lint` / `pnpm dup` 均通过。
- 提交：commit 1a73a218
