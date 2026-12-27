---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1240：wiki 目录名字面量叫 “auto” 永远存不进去（host 把 auto 解析成 null）

> 严重级别：P2（边界值冲突：同名字面路径与「自动」哨兵共用一个词）｜发现：2026-12-27｜状态：已修（0a743349）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 0a743349）— PASS（BLOCKER=0；1241 按证伪+护栏收口，独立复验确认原诊断前提不成立）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7

## 症状

`startup-handlers.ts:72` 拼 `/company-settings set wiki ${value}`；host `settings-command.ts:80` 把 `raw === 'auto' ? null : raw`。用户确实有一个名叫 auto 的 wiki 目录 → 输入后 blur，命令把 auto 存成 null，reload 显示「自动」。没有转义/引号路径。

## 运行面

client startup handlers → host settings command（wiki 字段）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/startup/startup-handlers.spec.ts tests/host/commands/settings-command.spec.ts -t "BUG-1240" --reporter=verbose
# 修复前（红）：wiki 字面目录名 auto 被清空哨兵吞掉；修复后（绿）：client 引号化 "auto"，host 解析成字面值，裸 auto 仍是清空。
```

## 根因与证据

- `packages/company-pack/src/client/startup/startup-handlers.ts:72` 直接拼命令。
- `packages/company-pack/src/host/commands/settings-command.ts:80` 把 auto 当清空哨兵。

## 失败类与同类排查

失败类 9（哨兵值与字面值冲突）。去重：无。

## 最低层下沉

client handler + host command 单测。载体：`tests/client/startup/*.spec.ts`、`tests/host/commands/*.spec.ts`。

## 修复方案与范围

改用不可冲突的表达（例如显式 clear 子命令 / --clear 标志），或对含空格/特殊字面量引用。

## 已修判定

wiki=auto 能存为目录 auto；清空仍可用。

## 修复证据

- 改动面：`packages/company-pack/src/client/startup/startup-handlers.ts`、`packages/company-pack/src/host/commands/settings-command.ts`、`docs/contracts/profile.md`、`tests/client/startup/startup-handlers.spec.ts`、`tests/host/commands/settings-command.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1240 的回归测试）运行 `npx vitest run tests/client/startup/startup-handlers.spec.ts tests/host/commands/settings-command.spec.ts -t "BUG-1240"` 实测 2 failed | 35 skipped (37)（wiki 字面 auto 与清空哨兵冲突）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/startup/startup-handlers.spec.ts tests/host/commands/settings-command.spec.ts -t "BUG-1240"` 实测 2 passed | 35 skipped (37)；同批受影响 spec 与 typecheck/lint/dup 绿、全量 pnpm test 之后跑。
- 提交：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7
