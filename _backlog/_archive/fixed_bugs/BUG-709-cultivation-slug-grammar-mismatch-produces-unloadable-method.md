---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-709：`SLUG_RE` 放行的 slug 产出角色 loader 拒收的 `SKILL.md`：adopt 回执成功、check「一致」，分身实际加载不到

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

`/cultivation adopt … as <slug>` 接受 `123`、`true`、`trailing-`、`double--hyphen` 等 slug：回执 `kind:"success"`，`methodSkillProblem` 全 null，`check` 报「一致（5 条）」；真 vendor `FileSystemSkillProvider` 只列出/加载 `ok-method`。纯数字/布尔 slug 在 YAML frontmatter 里被解析成 number/boolean，其余不合 vendor kebab 文法；角色分身实际拿不到这些方法，账本却声称已部署。

## 运行面

host/cultivation（adopt/storage/check）+ vendor skill loader + `lib/cultivation/cultivation-record.ts` 的 SKILL.md 生成。

## 复现

```sh
./node_modules/.bin/tsx runtime/tmp/e2e-2026-12-14/cultivation-hunt/repro.ts
```

关键输出（§2）：5 个 slug 全部 `kind:success`；真 provider 只加载 `ok-method`。

## 根因与证据

1. `cultivation-storage.ts:49` 的 `SLUG_RE` 比 vendor loader 的 kebab 文法宽。
2. `cultivation-record.ts:336` 把 `name:` 作为裸标量写入；`:355-367` 的自检只做文本比对 + `JSON.parse(description)`，不跑 vendor 的 name 解析。
3. `cultivation.ts:1224` 的 check 只看方法文件存在，不看 loader 是否能加载。
4. vendor 规则：`skill-filesystem/src/index.ts:828/834/1004`、`skill/src/index.ts:21`。

## 失败类与同类排查

- **失败类**：#1 写入面/读取面文法不一致；#5 自报成功。
- **同类排查**：BUG-351（description 引号）同族不同字段；合法人类输入即可触发；UI 无 `as` 入口时 legacy id 也可能失败。

## 修复方案与范围

- **改动面**：`SLUG_RE` 与 vendor kebab 文法对齐（首字符字母、单连字符、长度、禁止纯数字/布尔）；或生成 SKILL.md 时始终给 `name`/`description` 加引号并跑 loader 校验；check 用真 loader 验证。
- **不改面**：已有合法方法；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 采纳回执成功但方法永远不生效。

## 已修判定

- 非法 slug 在 adopt 前被拒并给出 vendor 文法提示；合法 slug 的 SKILL.md 被 `FileSystemSkillProvider` 真加载；check 与 loader 一致。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：把本卡的迁移 symlink/slug 文法/重复键收敛/归档跳过/跨角色 check 任一处退回 → 该 spec 对应断言红 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts` 全绿
- 提交：commit 2704e0a0
