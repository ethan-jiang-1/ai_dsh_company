---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-507：`bootstrap` 的 `planBootstrap` 用 `existsSync` 规划导致文件/外部 symlink 冒充目录或种子，`planRoleBackfill` 遇目录占坑抛未捕获 `EISDIR` 并读出外部 symlink

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 43c802c8

## 症状

[bootstrap.ts](../../../packages/company-pack/src/host/run-bundle/bootstrap.ts#L104-L156,L477-L486) 存在两处绕过路径安全守卫与无异常承诺的问题：
1. **`planBootstrap`（第 148-156 行）与 `readProductType`（第 104-112 行）**：只调用 `existsSync(...)`（穿透 symlink 且不区分普通文件与目录），导致任何无子种子的公司目录（如 `.dsh-company/deliverables`、`.dsh-company/deliverables-archive`、`.dsh-company/cultivation`、`.dsh-company/logs`、`.dsh-company/exports`）若被普通文件或指向工作区外的 symlink 占坑，或任意种子文件（如 `kb/company.md`）是指向外部的 symlink 时，`planBootstrap` 直接产出 `action: 'skip'`，`applyBootstrap` 也因跳过 `skip` 项而彻底绕过自身的 `lstatSync` 检查、零警告静默放行；`readProductType` 同样会顺着 symlink 读出工作区外的 `company.md`。
2. **`planRoleBackfill`（第 477-486 行，在 `index.ts:238, 383` 被 `ensureRunBundle` 与次工作区同步调用）**：仅用 `lstatSync(kb)` 检查叶目录，不检 `.dsh-company` 是否为 symlink，且对 `orgPath`/`ownersPath` 直接 `existsSync` + `readFileSync`。若 `.dsh-company/kb/org.md` 或 `owners.md` 被目录占用，直接抛出未捕获 `EISDIR`，中断 `ensureRunBundle` 后续 `bundle.json` 与 home 身份备份逻辑；若为 symlink，则从工作区外读入文件内容。

## 运行面

`host`（`packages/company-pack/src/host/run-bundle/bootstrap.ts`、`packages/company-pack/src/index.ts`）。

## 复现

```sh
sed -n '104,156p;477,487p' packages/company-pack/src/host/run-bundle/bootstrap.ts
```

1. 创建空白目录 `ws`，建立 `.dsh-company/kb/org.md/` 目录（而非文件），调 `ensureRunBundle` → `planRoleBackfill` 在第 485 行 `readFileSync(orgPath, 'utf8')` 抛 `EISDIR` 中断装配。
2. 将 `ws/.dsh-company/deliverables` 设为指向 `/tmp/outside` 的 symlink 或空文件，调 `planBootstrap(contentDir, ws)` → 第 149 行 `existsSync` 为真并生成 `action: 'skip'`，第 282-285 行 `applyBootstrap` 跳过检查与报错。

## 根因与证据

`applyBootstrap` 已改用 `lstatSync` 校验路径成分，但上游规划函数 `planBootstrap`、`readProductType` 与 `planRoleBackfill` 仍沿用穿透 symlink 且吞类型信息的 `existsSync` + 裸 `readFileSync`（单测 `bootstrap.spec.ts` 只直接给 `applyBootstrap` 喂手造 `create` 计划而漏测 `planBootstrap` 跳过的场景）。

## 失败类与同类排查

- 失败类：**安全边界在 plan/apply 之间断链 + 无异常导出函数的裸 I/O 未捕获 `EISDIR`/symlink**。
- 同类排查：`company-root.ts` 的 `readCompanyFile` 已做逐级 `lstatSync` 防穿透，应与 `bootstrap.ts` 对齐收口。

## 修复方案与范围

- `planBootstrap` 与 `readProductType`、`planRoleBackfill` 对 `.dsh-company` 及子节点改用 `lstat` 类型检查与工作区边界解析（遇到 symlink/类型冲突按约定报错或记录 `error`/拒绝跟随），并用 `readFileIfPlainFile` 安全读取避免 `EISDIR` 逃逸。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/bootstrap.ts`
- 红：`planBootstrap` 用 `existsSync` 把 symlink 标成 `skip` 且 `planRoleBackfill` 遇占坑目录抛 `EISDIR`；运行 `npx vitest run tests/host/run-bundle/bootstrap.spec.ts` 中 `BUG-507` 相关断言红
- 绿：改用不跟随 symlink 的 `lstatSync` 检查并在 `planRoleBackfill` 遇异常占坑转报 `warnings`；同一命令 `npx vitest run tests/host/run-bundle/bootstrap.spec.ts` 全绿
- 提交：commit 43c802c8
