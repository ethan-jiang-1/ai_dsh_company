---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-561：`390px` 窄屏下对话流团队/委派/双签/命令卡长连续串撑破边界并把状态 Tag 与「收起」挤出屏幕

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 42b4f8f1
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在 `390px` 移动端视口（聊天气泡列宽 `~358px`），当工具调用、双签审批或 `/req` / `/prd` / `/delivery` 命令输出包含不可断长 URL、长交付物路径或流式未空格 `argsRaw` JSON 时：
1. `TeamToolCard`（`team_task_create`、`send_message`、`spawn_teammate` 等）中 `.wk-delegation-role` 横向撑爆 `.wk-delegation-trigger`，把状态 `<Tag>` 压扁至 `13px` 并将「收起/展开」完全挤出屏幕右侧（`teamCollapseRight: 528 > 390`）；
2. `DelegationCard`（`.wk-delegation-title`、`.wk-delegation-pre`）、`SignoffToolView`/`SignoffComposerCard`（`.wk-signoff-value`、`.wk-signoff-note`）与 `CompanyCommandView`（`.wk-cmd-card-summary`、`.wk-cmd-card-list`）内容横向溢破卡片边界（`scrollWidth: 384–490 > clientWidth: 298–334`）。

影响面：`client`（`TeamToolCard.tsx`、`DelegationCard.tsx`、`signoff-card.tsx`、`command-views.tsx`、`styles.ts`）。

## 运行面
`client`（`packages/company-pack/src/client/ui/styles.ts`）。

## 复现
在已启动的隔离观察窗（`source tools/dev/env.sh && pnpm window` 交付的 `<READY_URL>`）执行：

```sh
node --input-type=module -e "
import { loadChromium, launchChromium } from './tools/drivers/playwright.mjs';
const c = await loadChromium('.');
const b = await launchChromium(c);
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto('<READY_URL>', { waitUntil: 'networkidle' });
const res = await p.evaluate(() => {
  const url = 'https://example.com/very/long/unbreakable/path/to/deliverables/2026-12-05-enterprise-reconciliation-architecture-spec/final.md';
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;top:0;left:0;width:390px;padding:16px;box-sizing:border-box;z-index:9999;background:var(--dsw-alias-bg-base);';
  wrap.innerHTML = \`
    <div class=\"wk-delegation\" data-tool=\"team_task_create\" data-state=\"ok\">
      <div class=\"wk-delegation-head\">
        <div class=\"wk-delegation-trigger\" role=\"button\" aria-expanded=\"true\">
          <span class=\"wk-delegation-role\">创建任务 · \${url}</span>
          <span class=\"wk-tag-test\" style=\"padding:0 6px;flex:0 1 auto\">已完成</span>
          <span style=\"flex:1\"></span>
          <span class=\"wk-delegation-state\">收起</span>
        </div>
      </div>
    </div>
    <div class=\"wk-signoff-tool\" data-state=\"error\">
      <div class=\"wk-signoff-row\"><span class=\"wk-signoff-label\">签批线</span><span class=\"wk-signoff-value\">\${url}</span></div>
      <div class=\"wk-signoff-note\">Error: \${url}</div>
    </div>
    <div class=\"wk-cmd-card\">
      <div class=\"wk-cmd-card-summary\">\${url}</div>
    </div>\`;
  document.body.appendChild(wrap);
  const roleR = wrap.querySelector('.wk-delegation-role').getBoundingClientRect();
  const stateR = wrap.querySelector('.wk-delegation-state').getBoundingClientRect();
  const valR = wrap.querySelector('.wk-signoff-value').getBoundingClientRect();
  const cmd = wrap.querySelector('.wk-cmd-card-summary');
  const out = {
    viewport: 390,
    teamRoleRight: Math.round(roleR.right),
    teamCollapseRight: Math.round(stateR.right),
    signoffValueRight: Math.round(valR.right),
    cmdSummaryScrollW: cmd.scrollWidth,
    cmdSummaryClientW: cmd.clientWidth,
  };
  wrap.remove();
  return out;
});
console.log(res);
await b.close();
if (res.teamCollapseRight > res.viewport || res.cmdSummaryScrollW > res.cmdSummaryClientW) process.exit(1);
"
```

关键输出（exit 1）：
```text
{
  viewport: 390,
  teamRoleRight: 467,
  teamCollapseRight: 528,
  signoffValueRight: 468,
  cmdSummaryScrollW: 398,
  cmdSummaryClientW: 332
}
```

## 根因与证据
1. `packages/company-pack/src/client/ui/styles.ts:314-351`（`.wk-delegation-role`、`.wk-delegation-title`、`.wk-delegation-pre`）、`1038-1049`（`.wk-cmd-card-summary`、`.wk-cmd-card-list`）与 `1067-1095`（`.wk-signoff-value`、`.wk-signoff-note`）缺少 `min-width: 0; overflow-wrap: anywhere;`（`.wk-delegation-pre` 的 `white-space: pre-wrap` 不会断无空格长串）。
2. `TeamToolCard.tsx:247-264` 的 `.wk-delegation-trigger` 虽有 `display: flex; min-width: 0;`，但缺 `flex-wrap: wrap` 且 `.wk-delegation-role` 无 `min-width: 0; overflow-wrap: anywhere;`，致 `<Tag>` 与 `.wk-delegation-state` 被推离视口。

## 失败类与同类排查
- 失败类：#9 Client UI / 390px 窄屏溢出（D6 维度）。
- 同类排查：对比 `.wk-cmd-card-raw`（`styles.ts:1059`）与 `.wk-signoff-detail`（`styles.ts:1098`）已带断词规则，上述 7 处卡片文本类遗漏。

## 修复方案与范围
- 在 `packages/company-pack/src/client/ui/styles.ts` 为 `.wk-delegation-role`、`.wk-delegation-title`、`.wk-delegation-pre`、`.wk-signoff-value`、`.wk-signoff-note`、`.wk-cmd-card-summary`、`.wk-cmd-card-list` 补齐 `min-width: 0; overflow-wrap: anywhere;`，并为 `.wk-delegation-trigger` 补 `flex-wrap: wrap;` 与 `<Tag>`/`.wk-delegation-state` 防挤压规则。
- 在 `tests/client/ui/client-css.spec.ts` / `cdp-probe.mjs` 补长不可断串不溢出回归断言。
- 不改 `vendor/dsh/`。

## 已修判定
在 `390px` 移动端下注入长路径/URL/无空格流式 JSON，4 类对话流卡片全部在卡片宽内正常折行，状态 `Tag` 与「收起/展开」完整可见且零横向溢出。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/styles.ts`
- 红：`pnpm test tests/client/ui/client-css.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/ui/client-css.spec.ts`（修复后同命令实跑通过）
- 提交：commit 42b4f8f1
