---
status: 调查中
severity: P2
opened: 2026-12-27
---

# BUG-1222：extractDraftCitations 的 section 不认全角「！」「？」，把后文吞成 section

> 严重级别：P2（边界文案：section 包含后文，随后摘录匹配错）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`CJK_STOP_CHARS` 有「。」但缺 `！`（0xff01）/`？`（0xff1f）。`见 drafts/cfo.md#毛利底线！后文` → section=`毛利底线！后文`（应为 `毛利底线`）；随后 findCitedExcerpt 找不到该节。

## 运行面

client 资源面板：extractDraftCitations（附卷引用解析）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-resources/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-resources/citation-fullwidth-stop.spec.ts --reporter=verbose
# received section '毛利底线！后文' expected '毛利底线'
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:200`：`CJK_STOP_CHARS` 缺 0xff01 / 0xff1f。

## 失败类与同类排查

失败类 1（标点边界）。去重：无。

## 最低层下沉

client 纯函数。载体：`tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

补全角 ! ? 至 stop 表，补用例。

## 已修判定

`#毛利底线！后文` → section 恰为「毛利底线」。
