---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-554：空白会话提交斜杠命令后清空输入框并在 Host 执行，但界面零回执静默吞结果

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 373a1240
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在刚新建的空白会话（`session.blank === true`）输入框键入 `/req check foo`（或 `/deliverables`、`/company-settings`、`/prd`、`/delivery`、`/cultivation`、`/company-diagnostics`）时，`CommandScopeHint` 会弹出「斜杠命令要等会话开始后才回话」。但用户随后按 `Enter` **并不会被拦截或阻止**：Host 实际执行了命令（向 `session.v4.jsonl.zstd` 写入 `command/run` + `command/done`，写命令甚至已修改磁盘），输入框被清空，提示条因草稿为空立刻消失，但**页面没有任何命令结果卡、错误横幅或 Toast 提示**——用户面对原封不动的空白 Hero 页面，误以为输入凭空丢失。

影响面：`host+client`（空白会话斜杠命令提交与结果呈现）。

## 运行面
`client`（`packages/company-pack/src/client/startup/CommandScopeHint.tsx`、`ux/register-s1-ux.ts` 消费 DSH `ui-commands` `'command/executed'` 事件与 `DefaultConversationViews` 契约）。

## 复现
在已启动的隔离观察窗（`source tools/dev/env.sh && pnpm window` 交付的 `<READY_URL>`）执行：

```sh
source tools/dev/env.sh && node --input-type=module -e "
import { launchCdpBrowser } from './tools/drivers/cdp-driver.mjs';
import { sleep } from './tools/lib/probe/probe-kit.mjs';
const p = await launchCdpBrowser({ url: '<READY_URL>', windowSize: '1440,900' });
try {
  await sleep(2200);
  await p.click('[aria-label=\"在“company-workspace”中新建会话\"]');
  await sleep(800);
  await p.evaluate('(() => { const ed = document.querySelector(\"[contenteditable=true]\"); ed.focus(); document.execCommand(\"insertText\", false, \"/req\"); })()');
  await sleep(400);
  await p.pressKey('Enter');
  await sleep(300);
  await p.evaluate('(() => { const ed = document.querySelector(\"[contenteditable=true]\"); ed.focus(); document.execCommand(\"insertText\", false, \" check foo\"); })()');
  await sleep(300);
  await p.pressKey('Enter');
  await sleep(1000);
  const res = await p.evaluate('({ editor: document.querySelector(\"[contenteditable=true]\")?.innerText?.trim() ?? \"\", cards: document.querySelectorAll(\"[data-company-commandview]\").length, alerts: [...document.querySelectorAll(\"[role=alert],[role=status]\")].map(e => e.innerText) })');
  console.log(JSON.stringify(res));
  if (res.editor === '' && res.cards === 0 && res.alerts.length === 0) process.exitCode = 1;
} finally { await p.settle(); process.exit(process.exitCode ?? 0); }
"
```

关键输出（exit 1）：
```json
{"editor":"","cards":0,"alerts":[]}
```
而对应 `session.v4.jsonl.zstd` 内 Host 实际已写入 `command/run` 与 `command/done`（`{"kind":"error","text":"缺需求文档：..."}`）。

## 根因与证据
1. 上游 `DefaultConversationViews.tsx:32` 在 `session.blank && conversationPhase(...) === 'blank'` 时返回 `null`，不渲染消息时间线（因此不会渲染 `CommandNodeView` / `CompanyCommandView`）。
2. 上游 `ui-commands/src/client/service.ts:423-438` 仍照常执行 `remote.commands.execute`、清空输入框并在 `ctx.events` 发射 `'command/executed'` `(sessionId, name, result)`。
3. 本包 `CommandScopeHint.tsx:64` 仅在 `!blank || !draft.startsWith('/')` 为假时被动显示一句输入提示，全包客户端未订阅 `'command/executed'` 为空白会话回显命令结果或阻断执行。

## 失败类与同类排查
- 失败类：#9 Client UI / Host-Client 命令回执契约（`tests/failure-classes.md`）。
- 同类排查：覆盖全部 7 条公司斜杠命令（`/req`、`/prd`、`/delivery`、`/deliverables`、`/company-settings`、`/cultivation`、`/company-diagnostics`）在 `session.blank === true` 时的回车执行路径。

## 修复方案与范围
- 在 `packages/company-pack/src/client/`（零改 `vendor/dsh/`）订阅 `ctx.events` `'command/executed'`，当 `sessions.list.getSnapshot().byId[sessionId]?.blank === true` 时通过全局 Toast（或空白页命令回执浮层/提示）清晰呈现该次斜杠命令的执行结果或错误原因（或引导其先发一条对话开启时间线）。
- 补真浏览器或 `createClientTest` 空白会话提交斜杠命令回归测试。

## 已修判定
在空白新会话按下 Enter 提交公司斜杠命令后，界面立即通过 Toast 或结果回执浮层可见命令执行结果/错误，不再清空草稿后静默无响应。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/register-s1-ux.ts`、`packages/company-pack/src/client/locales.ts`
- 红：`pnpm test tests/client/ux/register-s1-ux.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ux/register-s1-ux.spec.ts`（修复后同命令实跑通过）
- 提交：commit 373a1240
