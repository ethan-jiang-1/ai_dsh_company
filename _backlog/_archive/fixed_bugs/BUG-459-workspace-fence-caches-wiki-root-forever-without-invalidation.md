---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-459：`workspace-fence` 进程级永久缓存 `wikiRootFor(cwd)`，修改 `startup.json` 的外部 wiki 后读新目录被拒直到重启 Host

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent — 0 阻断
>
> **留痕**：commit 96a1a2b1

## 症状

在工作区配置外部 `wiki` 目录并在当前 Host 进程内让公司高管读取过旧 wiki 文件后，若用户通过 `/company-settings` 或 HQ →「项目策略」把 `.dsh-company/startup.json` 的 `wiki` 字段改指到新目录（或清空为 `null`）：
- 下一轮 `startup-prompt.ts` 会重新读盘并将新 wiki 路径注入系统提示词指导模型阅读；
- 但文件围栏 `workspace-fence.ts` 依然命中进程级缓存返回旧 wiki 根目录，导致模型按系统指令去读新 wiki 时被围栏报错拒绝（而旧目录仍被放行），必须重启整个 DSH Host 进程才生效。

## 运行面

`host`（`packages/company-pack/src/host/fs/workspace-fence.ts`）。

## 复现

```sh
git grep -n -C 8 "wikiCache" packages/company-pack/src/host/fs/workspace-fence.ts
```

1. 核对 `packages/company-pack/src/host/fs/workspace-fence.ts:87-111`：`wikiCache` 为模块级 `Map<string, string>`，命中后在第 89-90 行无条件直接返回，没有任何失效机制（既不监听写入、也不校验 `startup.json` 的 mtime/内容）。
2. 对照 `packages/company-pack/src/host/startup/startup-prompt.ts:184-196`：每轮系统提示词装配均重新读取 `.dsh-company/startup.json`，二者生命周期严重不一致。

## 根因与证据

`wikiCache` 以性能优化名义永久缓存了 `cwd -> wikiRoot` 映射，而 `/company-settings`、`StrategyPanel` 与手动修改 `.dsh-company/startup.json` 均支持运行期热改策略配置且不失效该缓存。

## 失败类与同类排查

- 失败类：**只写不淘汰的无界进程缓存导致安全策略与真实配置脱节**。
- 同类排查：`startup-prompt.ts` 每次实时读盘；`workspace-fence.ts` 为唯一的进程级配置路径缓存。

## 修复方案与范围

- 移除永久无失效缓存，改为按 `startup.json` 文件存在性/stat（`mtimeMs` / `size`）校验缓存或在每次解析时重读/随配置写入接口失效缓存；当 `wiki` 改为新路径或 `null` 时立即切换围栏白名单。
- 零改 `vendor/dsh/`。

## 已修判定

- 同进程内把 `startup.json` `wiki` 从 `wiki-v1` 改为 `wiki-v2`（或 `null`）后，紧接的下一次读工具校验立即放行 `wiki-v2` 并拒绝已取消的 `wiki-v1`；单测红→绿通过。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence.ts`
- 红：`wikiCache` 无条件返回初次解析结果导致运行期修改 `startup.json` 或移除外部 `wiki` 不生效，运行 `npx vitest run tests/host/fs/workspace-fence.spec.ts` 中 `BUG-459` 用例红
- 绿：用 `lstat(startup.json)` 指纹与 `existsSync(cached.root)` 失效校验更新缓存，同一命令 `npx vitest run tests/host/fs/workspace-fence.spec.ts` 全绿
- 提交：commit 96a1a2b1
