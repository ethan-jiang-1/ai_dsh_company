---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-481：`cultivation` `companyScopeOf` 强绑唯一启动主盘 `bootWorkspace`，次工作区 HQ 培养采纳/拒绝/提案全部被拒

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 7de4815d

## 症状

尽管 `BUG-465`/`BUG-466`/`BUG-471`（`f0c9d520`）已打通次工作区（`ws-beta`）的命令、账本与策略可选项，但当 DSH 以项目 A（`ws-alpha`）启动、用户在同窗口内打开项目 B（`ws-beta`）的 HQ →「培养工坊」或会话，并点击「采纳 / 拒绝 / 撤回 / 验证」或触发 `cultivate_propose` 时：
Host 一律拒绝执行，返回错误 `"公司数据只写 bundle 的公司盘根（ws-alpha）；当前会话 cwd 是 ws-beta。请在侧栏以公司盘根开新会话，不要在子目录/盘外会话里培养。"`。导致多工作区切换后只有启动主盘能够真正完成培养闭环。

## 运行面

`host`（`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/index.ts`）。

## 复现

```sh
git grep -n -C 8 "companyScopeOf\|registerCultivation" packages/company-pack/src/host/cultivation/cultivation.ts packages/company-pack/src/index.ts
```

1. 核对 `packages/company-pack/src/index.ts:153-164`：`registerCultivation` 只传入单一启动 `workspace`（`ws-alpha`）。
2. 核对 `packages/company-pack/src/host/cultivation/cultivation.ts:137-147`：
   `if (cwd === root) return { root }` —— 只要 `cwd !== bootWorkspace`，无论该工作区本身是否是合法初始化过的公司盘根（如含 `.dsh-company/kb` 或已登记次工作区），都直接拒绝写入。

## 根因与证据

`companyScopeOf` 将「防止在同一公司盘子目录内分叉写入培养账本」误写成「全 Host 进程只认唯一的启动盘路径」，没有在合法且已初始化为公司盘根的次工作区根目录上放行。

## 失败类与同类排查

- 失败类：**单工作区启动闭包假设阻塞多工作区次盘写入能力**（继 `BUG-465`/`BUG-466`/`BUG-471` 之后 `/cultivation` 唯一残留的单盘硬锁）。
- 同类排查：`/req`、`/prd`、`/delivery`、`/deliverables`、`/company-settings` 与 live `deliverables/presented` 已支持次工作区；`/cultivation` 与 `cultivate_propose` 仍被 `companyScopeOf` 卡死。

## 修复方案与范围

- `companyScopeOf` 在保留「拒绝启动公司盘子目录与危险根（`isDangerousRoot`）」前提下，若会话 `cwd` 本身为已初始化的公司盘根（具备合法 `.dsh-company/` 根或通过工作区判定）且处于全局可写态，应允许将培养记录写在该公司盘根内（仍受写闸门 `assertCompanyWritesAllowed` 保护）。
- 零改 `vendor/dsh/`。

## 已修判定

- DSH 以 `ws-alpha` 启动后，在合法初始化的次工作区 `ws-beta` 会话内执行 `cultivate_propose` 与 `/cultivation adopt`，记录正常写入 `ws-beta/.dsh-company/cultivation/records/`；而在 `ws-alpha/subdir` 子目录内仍被准确拒绝。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：`companyScopeOf` 死绑启动单主盘导致次工作区 `/cultivation` 写命令全被拒绝；运行 `npx vitest run tests/host/cultivation/cultivation-command.spec.ts` 中 `BUG-481` 相关断言红
- 绿：改为解析目标工作区合法 `.dsh-company` 根，允许任意合法公司盘运行培养命令；同一命令 `npx vitest run tests/host/cultivation/cultivation-command.spec.ts` 全绿
- 提交：commit 7de4815d
