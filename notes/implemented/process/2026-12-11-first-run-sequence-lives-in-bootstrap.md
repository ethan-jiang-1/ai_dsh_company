# Agent Note: fresh clone 首跑序列只写在 bootstrap

Status: implemented

> Owns: `docs/guides/bootstrap.md#一fresh-clone-一条龙可直接执行`
> Pin: `tests/repo/docs/first-run-authority.spec.ts`
> Supersedes: 无

## 问题

首跑命令曾同时写在 AGENTS 命令表、bootstrap 与 repo-handoff。三处用词略有差别，接手时要猜哪一份能直接执行。

## 决定

可执行的首跑序列只出现在 `docs/guides/bootstrap.md` 第一节的代码块。其他入口只留一句指针。`docs/reference/commands.md` 按命令名索引，不算序列。

## 备选方案

- **三处各写一遍，靠人同步。** 否。已经出现过用词分歧。
- **把序列放进 AGENTS 命令表。** 否。命令表是索引，写成可执行块会再变成第二份权威。

## 后果

付出：改首跑步骤时只改 bootstrap，其他文件不能把同一串命令放进代码块。买到：接手只有一条可执行序列。

## 验证

`tests/repo/docs/first-run-authority.spec.ts`。在 AGENTS.md 或 `docs/` 下其他文件的代码块里写上 `pnpm bundle:init` 或 `git submodule update --init` → 点名该文件行；删掉 → 绿。bootstrap 自身的代码块为空 → 同样红。
