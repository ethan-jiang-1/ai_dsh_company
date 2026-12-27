---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1224：一键外发业务摘要仍泄漏内部 drafts 路径 / 锚点（sanitize 只剥 .dsh-company 前缀）

> 严重级别：P2（内部路径泄漏：`drafts/cfo.md#毛利底线` 原样进可外发文本）｜发现：2026-12-27｜状态：已修（71b54bc9）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 b487f1fc → 71b54bc9 复验）— PASS（BLOCKER=0；首轮 4 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 71b54bc905da6ab98d936a7066a9398a28af7366

## 症状

`formatBusinessBrief` 自称输出「纯业务摘要」，但只清 `.dsh-company/...` 前缀路径；`drafts/cfo.md#毛利底线` 既不在 bundlePathRe 也不在 REQ 规则内，原样留在外发文本里。

## 运行面

client 资源面板：一键复制业务摘要（formatBusinessBrief）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1224" --reporter=verbose
# 修复前（红）：drafts/cfo.md#毛利底线 等相对引用原样进 brief；修复后（绿）：不再含 drafts/ 与 .md#。
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:269-280`：sanitize 只覆盖 bundle 路径；drafts 相对路径 / 锚点未覆盖。
- 文案承诺：doc 写「去除内部路径…纯业务摘要」。

## 失败类与同类排查

失败类 9（sanitize 漏面）。去重：与 1221 同函数不同机制。

## 最低层下沉

client 纯函数。载体：`tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

补 drafts / deliverable 相对路径与 #锚点 的清理（或统一路径识别），补用例。

## 已修判定

示例 brief 不再含 `drafts/`、`.md#` 等内部引用。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`、`tests/client/ux/company-resources.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1224 的回归测试）运行 `npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1224"` 实测 1 failed | 22 skipped (23)（drafts 相对引用与 .md# 锚原样泄漏）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1224"` 实测 1 passed | 22 skipped (23)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit 71b54bc905da6ab98d936a7066a9398a28af7366
