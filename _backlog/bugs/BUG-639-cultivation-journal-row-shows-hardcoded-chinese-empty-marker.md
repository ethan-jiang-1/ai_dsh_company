---
status: 调查中
severity: P2
opened: 2026-12-09
---

# BUG-639：培养面板的 journal 行在非中文语言下会显示硬编码中文「（空）」

> 严重级别：P2（信息卫生 / 多语泄漏；只在"条目首段为空"的窄条件下命中）｜发现：2026-12-09｜状态：调查中
>
> **不计入本批 P0/P1 目标**；登记以免丢失。

## 症状

中文环境里，HQ「高管班子 → 工作笔记素材」的某条行尾会出现 `（空）`；同一条在 `--lang en` 下仍显示中文 `（空）`（应显示本地化标记，如 `(empty)`）。

## 运行面

`packages/company-pack/src/lib/cultivation/cultivation-inbox.ts` 的 `journalTitle`（返回硬编码 `'（空）'`）、`src/lib/cultivation/cultivation-record.ts`（`title: journalTitle(body)`）、客户端 `client/cultivation/CultivationBoardSections.tsx`（journal 行渲染 `entry.title`）。

## 复现

1. 真浏览器（种子实例）→ HQ → 高管班子 → 采纳一条培养记录、或让 journal 里出现首段为空的条目；
2. 观察行尾文本 `（空）`（DOM 取证：`[data-company-hq] .wk-row-task` 的 leaf 文本恰为 `（空）`，祖先链 `wk-row-task → wk-row → wk-list → wk-activity-block → wk-hq-cultivation-board`）。

## 根因与证据

`journalTitle` 在"无标题行且无非空行"时 `return '（空）'`——这是 lib 层的中文字面量，客户端直接渲染，没有经过 `cultivation-copy` 的 zh/en 字典：

```ts
// lib/cultivation/cultivation-inbox.ts:63
return '（空）'
```

旁证：同一文件的注释自己写着"空文本给「（空）」"，说明是有意占位，只是没走本地化通道；仓库里同类占位词（`attention.escalationEmpty`、`presence.activity.messageEmpty`）都已有 zh/en 词条。

## 待定（修法）

- 方案 A（推荐）：`journalTitle(text, emptyMarker)` 增可选参数，lib 保持语言无关；客户端调用处用 `CULTIVATION_COPY.journalEmpty`（zh `（空）` / en `(empty)`）传入；host 侧沿用默认值。
- 方案 B：客户端在渲染前把 `'（空）'` 映射成本地化词（脆，依赖字面量相等）。
- 判据：`--lang en` 下同一行渲染 `(empty)`；zh 仍 `（空）`；`tests/lib/cultivation/*` 与 `tests/client/cultivation/*` 全绿。
