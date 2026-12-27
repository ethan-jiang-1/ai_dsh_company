---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1216：present 完成通知的 label 永远解析不到（还按旧参数形状读 title/slug/path）

> 严重级别：P2（完成通知失名：真实 present 参数只有 files[] → 一律退回 “Deliverable”）｜发现：2026-12-27｜状态：已修（09b64109）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 09b64109 / delta 3440e8cc）— PASS（BLOCKER=0；首轮 6 条非阻断、首帧 loading 已补修并复验）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 09b641099b1d4da050e4a6012151a3931b89d95b

## 症状

`presentLabel` 读 `arguments` 顶层的 `title` / `slug` / `path`；而 DSH `present` 的真实参数形状是 `{ files: [{ path, description? }] }`（vendor tool-present index.ts:44-46,64-76；本仓 prd-gate.ts:249-256 也按 `.files[].path` 解析）。于是真实 present 调用的完成通知 label 永远是 null，what/whatToken 都回退 「Deliverable」。

## 运行面

lib attention：`presentLabel` → `streamAttention` 的 completion 项 / HQ 完成提示。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx tsx _backlog/research/user-story-e2e-round3/probes/hunt-hq/present-label.ts
# what:"Deliverable", whatToken 的 label 为 null（输入为 vendor 形状的 files 参数）
```

## 根因与证据

- `packages/company-pack/src/lib/presence/attention.ts:141-155`（presentLabel 顶层字段），`:270-280`（streamAttention 调用）。
- 真实契约：`vendor/dsh/packages/deliverables/tool-present/src/index.ts`（L44-46, L64-76） 的 `files:[{path,description?}]`。

## 失败类与同类排查

失败类 1 / 6（事件字段形状读错）。同族：很多「参数形状」旧假设（BUG-432 等）。去重：无。

## 最低层下沉

lib 纯函数（streamAttention / presentLabel）。载体：`tests/lib/presence/attention*.spec.ts`。

## 修复方案与范围

presentLabel 读 `files[].path`（取最后一段文件名）或 `description`；保留旧形状兼容；补 vendor 形状回归。

## 已修判定

vendor 形状的 present arguments → completion 的 label 不再为 null，what 含真实文件名。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`、`tests/client/wiring/attention-round3.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1216 的回归测试）运行 `npx vitest run tests/client/wiring/attention-round3.spec.ts -t "BUG-1216"` 实测 2 failed | 1 skipped (3)（vendor files[] 形状 label 为 null；description 兜底缺失）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/wiring/attention-round3.spec.ts -t "BUG-1216"` 实测 2 passed | 1 skipped (3)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit 09b641099b1d4da050e4a6012151a3931b89d95b
