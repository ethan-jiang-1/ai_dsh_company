---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1086：startup-watch.ts 监控多层缺失 wiki 目录时永远失明且 sameOptions 漏比 wikiTemplate

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（5f20993d）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 30f51018）— 修复全部 2 处 blocker（consult-http 读体前同步挂断连监听消除竞态、duty-shell/duty-agent 补超时中止与 watchOwnerAnswer TTL/上限淘汰及 toolNames 回收/上限断言）及高价值 NIT 后复验通过
>
> **留痕**：commit 5f20993d
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
配置 `wiki: "a/b/wiki"` 且仅 `<ws>` 存在时，创建 `a/` 触发的事件名 `'a'` 与 `basename(target)` (`'wiki'`) 不符被丢弃，后续建 `a/b/wiki` 永不刷新状态；且 `sameOptions()` 漏比较 `wikiTemplate`，迁移包后留存旧路径。

## 运行面
host（startup）

## 复现
```sh
sed -n '85,95p;152,165p' packages/company-pack/src/host/startup/startup-watch.ts
# 定位：:87-91 缺 wikiTemplate；:160 filename !== basename(target) 丢弃中间目录事件
```

## 根因与证据
`packages/company-pack/src/host/startup/startup-watch.ts`（行 87-91,154-162） 过滤条件假设 `parentDir === dirname(target)`。

## 失败类与同类排查
监听过滤失配 / 比较器缺字段（RE-31 Ch.07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
比对 `relative(parentDir, target)` 的首路径段，并在 `sameOptions()` 补齐 `wikiTemplate`。

## 已修判定
逐级创建 `a` → `a/b` → `a/b/wiki` 后状态自动由 `missing` 转为 `ok`；变更 `wikiTemplate` 触发落盘。

## 修复证据

- 改动面：`packages/company-pack/src/host/startup/startup-watch.ts`
- 红：修复前 `pnpm exec vitest run tests/host/startup/startup-watch.spec.ts tests/host/startup/startup-watch-coverage.spec.ts` BUG-1086 多层缺失 wiki 目录丢失中间事件且 sameOptions 漏比 wikiTemplate
- 绿：修复后 `pnpm exec vitest run tests/host/startup/startup-watch.spec.ts tests/host/startup/startup-watch-coverage.spec.ts` 按 relative(parentDir, target) 首段过滤并在 sameOptions 比较 wikiTemplate
- 提交：commit 5f20993d
