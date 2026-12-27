---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1240：wiki 目录名字面量叫 “auto” 永远存不进去（host 把 auto 解析成 null）

> 严重级别：P2（边界值冲突：同名字面路径与「自动」哨兵共用一个词）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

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
