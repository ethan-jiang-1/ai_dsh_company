# Agent Note: 常驻 persona 只留稳定指针，字节棘轮跟实测峰值

Status: implemented

> Owns: `packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md`
> Pin: `checks/gates/handbook-budget.ts`
> Supersedes: 无

## 问题

CEO 常驻 prefix 里曾经写着任务板、永久命名和唤醒的操作步骤。这些步骤每次开场都占 token，并且和 skill 正文重复。prefix 字节若再立一本独立上限，瘦身之后两本账会各说各的。prefix 里一旦出现日期、时刻、UUID 或模板插值，每一轮都会击穿前缀缓存。

## 决定

操作步骤住 `assembling-the-team`，prefix 只点名五职能并指向该 skill。prefix 字节只有 handbook-budget 的 persona-budget 棘轮：上限等于当前实测峰值，变长即红，先瘦身再考虑抬高。每轮会变的字符串由同一门禁的 persona-stability 判，不另立字节账。

## 备选方案

- **把步骤留在 prefix 里并抬高字节上限。** 否。上限跟着变长走，就不再是棘轮。
- **在 persona-budget 助手里再守一份 prefix 字节。** 否。两本账会在瘦身之后互相矛盾。
- **允许 prefix 带当天日期。** 否。前缀缓存每轮失效。

## 后果

付出：组队纪律的改动要改 skill，并同 diff 更新回放快照里仍由 skill 注入的那一段。买到：常驻面更短、可缓存，变长和每轮变化都会在门禁里点名。

相关：[角色能力指引不进 prefix](../feature/2026-12-13-shared-executive-role-tuning-skill.md)。

## 验证

`checks/gates/handbook-budget.ts` 的 persona-budget / persona-stability。向 ceo prefix 追加 1 字节 → persona-budget 红；注入 ISO 日期 → persona-stability 红。`tests/presets/presets.spec.ts` 锁住步骤不在 prefix、仍在该 skill。
