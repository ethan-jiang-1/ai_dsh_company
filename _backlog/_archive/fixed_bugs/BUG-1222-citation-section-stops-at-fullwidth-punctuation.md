---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1222：extractDraftCitations 的 section 不认全角「！」「？」，把后文吞成 section

> 严重级别：P2（边界文案：section 包含后文，随后摘录匹配错）｜发现：2026-12-27｜状态：已修（b487f1fc）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 b487f1fc → 71b54bc9 复验）— PASS（BLOCKER=0；首轮 4 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit b487f1fcb0bea5e7fa9a035d5a2df32483003a3c

## 症状

`CJK_STOP_CHARS` 有「。」但缺 `！`（0xff01）/`？`（0xff1f）。`见 drafts/cfo.md#毛利底线！后文` → section=`毛利底线！后文`（应为 `毛利底线`）；随后 findCitedExcerpt 找不到该节。

## 运行面

client 资源面板：extractDraftCitations（附卷引用解析）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1222" --reporter=verbose
# 修复前（红）：section 吞进 ！/？ 后文；修复后（绿）：section 恰为「毛利底线」。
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

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`、`tests/client/ux/company-resources.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1222 的回归测试）运行 `npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1222"` 实测 1 failed | 22 skipped (23)（citation section 吞进全角 ！/？ 后文）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1222"` 实测 1 passed | 22 skipped (23)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit b487f1fcb0bea5e7fa9a035d5a2df32483003a3c
