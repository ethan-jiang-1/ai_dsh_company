---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-553：`CultivationAdopted` 在 `recordsProblem !== null` 时永久卡死在「正在读取已采纳的方法…」

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit d5df99ea
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在无 `.dsh-company/` 的非公司工作区或 `.dsh-company/cultivation/records` 不可读（`dir-denied` / `read-denied`）时打开培养面板（HQ 培养工坊或 `CultivationTab`）：`需要我处理`（`CultivationInbox`）明确提示「培养记录读不到…（不算 0 条）」，`工作笔记素材`（`CultivationJournal`）提示「目录不可达」，但**「已采纳的方法」（`CultivationAdopted`）却永久停留在「正在读取已采纳的方法…」 / «Reading adopted methods…»**，在读取早已失败的情况下持续误导用户以为仍在加载中。

影响面：`client`（`CultivationBoardSections.tsx` / `CultivationBoard.tsx`）。

## 运行面
`client`（`packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx` + `CultivationBoard.tsx`）。

## 复现
```sh
node --import tsx/esm -e "
import { registerHooks } from 'node:module';
registerHooks({ load(url, ctx, next) { return url.endsWith('.css') ? { shortCircuit: true, format: 'module', source: 'export default {}' } : next(url, ctx); } });
const React = (await import('react')).default;
globalThis.React = React;
const { renderToStaticMarkup } = await import('react-dom/server');
const { CultivationBoard } = await import('./packages/company-pack/src/client/cultivation/CultivationBoard.tsx');
const html = renderToStaticMarkup(React.createElement(CultivationBoard, {
  viewerRole: 'ceo', viewerLabel: 'CEO',
  journalRows: [{ role: 'ceo', label: 'CEO', count: 0, reach: 'unreachable', entries: [] }],
  records: null,
  recordsProblem: { kind: 'read', path: '.dsh-company/cultivation/records', reason: 'not-company' },
  feedback: null, feedbackReachable: false, language: 'en',
}));
const adopted = html.match(/aria-label=\"Adopted methods\".*?<\/div><\/div>/)?.[0];
console.log(adopted);
if (adopted?.includes('Reading adopted methods…')) process.exit(1);
"
```

关键输出（exit 1）：
```html
aria-label="Adopted methods"><strong>Adopted methods</strong><div class="wk-meta">Reading adopted methods…</div></div>
```

## 根因与证据
1. `packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx:164-170` 的 `CultivationAdopted` 仅判断 `records === null ? <div className="wk-meta">{CULTIVATION_COPY.adoptedLoading}</div> : ...`，未接收也未判断 `recordsProblem`。
2. 对比同组 `CultivationInbox`（`CultivationInbox.tsx:102-105`）已分支处理 `recordsProblem === null ? inboxLoading : inboxUnread(...)`，唯独 `CultivationAdopted` 与 `CultivationBoard.tsx` 漏传/漏判 `recordsProblem`。

## 失败类与同类排查
- 失败类：#9 Client UI / 读态诚实降级（`tests/failure-classes.md`）。
- 同类排查：`CultivationInbox`（已处理）、`CultivationJournal`（已处理 `unreachable`）、`CultivationMine`（`records === null` 返回 `null`），仅 `CultivationAdopted` 遗漏。

## 修复方案与范围
- 从 `CultivationBoard.tsx` 向 `CultivationAdopted` 传入 `recordsProblem`，当 `records === null && recordsProblem !== null` 时渲染不可读/不可用提示（而非 `adoptedLoading`）。
- 在 `tests/client/cultivation/` 补充 `recordsProblem !== null` 渲染断言。
- 不改 `vendor/dsh/`。

## 已修判定
当培养记录目录缺失或不可读（`recordsProblem !== null`）时，「已采纳的方法」区块显示明确的不可读/未就绪状态，不再永久停留加载文案。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx`、`packages/company-pack/src/client/cultivation/CultivationBoard.tsx`、`packages/company-pack/src/client/cultivation/cultivation-copy.ts`
- 红：`pnpm test tests/client/cultivation/cultivation-board.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/cultivation/cultivation-board.spec.ts`（修复后同命令实跑通过）
- 提交：commit d5df99ea
