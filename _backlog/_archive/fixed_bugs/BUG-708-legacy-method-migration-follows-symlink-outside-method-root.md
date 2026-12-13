---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-708：一次性旧方法层迁移跟随 symlink，把 `SKILL.md` 写到方法根之外（启动期 `migrateLegacyMethodLayers`）

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

启动期 `migrateLegacyMethodLayers` 迁移旧 `<profile>/company-cultivation/` 到公司级 `<DSH_HOME>/company/methods/`。当旧目录里的角色目录或 slug 目录是 symlink 时，迁移会跟随链接把 `SKILL.md` 复制到方法根之外的真实目录（实测：`copied:["ceo/legacy-a"]`，`outside/legacy-a/SKILL.md` 真被写出）。同模块的 `install`/`read`/`list`/`revoke` 都拒绝 symlink 组件，只有迁移写入面绕过安全阶梯。

## 运行面

host/cultivation-storage（启动期 `src/index.ts:160` 调用）+ 方法层文件系统。

## 复现

```sh
./node_modules/.bin/tsx runtime/tmp/e2e-2026-12-14/cultivation-hunt/repro.ts
```

关键输出（§1）：`copied:["ceo/legacy-a"]` 且 `outside/legacy-a/SKILL.md` 存在。

## 根因与证据

1. `cultivation-storage.ts:181-199` 的迁移分支直接 `mkdirSync(destDir)` + `copyFileSync`，未走 `ensureDirectory`/`resolveMethodDir` 的 symlink 拒绝阶梯。
2. 旧目录/角色目录/slug 目录任一是 symlink 都命中；启动期自动执行，无需用户操作。
3. 同类：BUG-149/497（方法层写入面安全阶梯），本处是唯一漏站点。

## 失败类与同类排查

- **失败类**：#5 安全边界（symlink 逃逸写）；#6 启动期写面。
- **同类排查**：`installMethod`/`readMethod`/`listMethods`/`revoke` 已拒绝 symlink；`applyBootstrap`/`backfillWorkspaceRoles` 也需核。

## 修复方案与范围

- **改动面**：`cultivation-storage.ts`：迁移前对每级组件用 `lstat` 拒绝 symlink（或走 `resolveMethodDir`），失败隔离到 `.legacy-invalid/` 并告警。
- **不改面**：合法旧目录迁移；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 启动期写出方法根之外。

## 已修判定

- 旧目录/角色/slug 任一是 symlink 时迁移拒绝并隔离，不在方法根外产生文件；合法迁移仍成功。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：把本卡的迁移 symlink/slug 文法/重复键收敛/归档跳过/跨角色 check 任一处退回 → 该 spec 对应断言红 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts` 全绿
- 提交：commit 2704e0a0
