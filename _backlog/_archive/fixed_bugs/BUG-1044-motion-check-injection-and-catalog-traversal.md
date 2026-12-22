---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1044：makeMotionCheckRunner 拼入未净化 dir；parseCatalog/resolveCatalogDir 接受穿越路径

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（97374b60）｜授权：用户授权（2026-12-23 第六轮全部自主修完）｜审查：自审 + 回归测试
>
> **留痕**：commit 97374b60
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
恶意或损坏的 `deliverables-index.json` 可把 `--flag`、`../other`、控制字符拼进 `/${kind} check ${safeDir}`，并把 `..`/绝对路径/`\` 传入 `listDrafts` 与 `readFilePreview`。

## 运行面
client（卷宗/目录）

## 复现
```sh
sed -n '502,510p;1206,1214p;1298,1314p' packages/company-pack/src/client/ux/company-resources.tsx && sed -n '55,96p' packages/company-pack/src/client/contract/deliverables-index.ts
```

## 根因与证据
`company-resources.tsx:1209-1211` 仅剔除空白；`deliverables-index.ts:55-96` 未拒绝 `..`、`\`、前导 `/` 与控制字符。

## 失败类与同类排查
命令参数注入 / 路径穿越（RE-31 Ch.02/07）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
复用安全 slug/相对路径校验器，在 `parseCatalog` 与 `makeMotionCheckRunner` 两端同时 fail-closed。

## 已修判定
`dir` 或 `path` 含 `..`/前导 `-`/控制字符/反斜杠/绝对路径时均被拒绝执行。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/deliverables-index.ts`、`packages/company-pack/src/client/ux/company-resources.tsx`、`tests/client/contract/catalog-contract.spec.ts`、`tests/client/ux/company-resources.spec.ts`
- 红：`pnpm exec vitest run tests/client/contract/catalog-contract.spec.ts tests/client/ux/company-resources.spec.ts`（修前放行穿越路径/前导短横线/控制字符）
- 绿：`pnpm exec vitest run tests/client/contract/catalog-contract.spec.ts tests/client/ux/company-resources.spec.ts`（全绿）
- 提交：commit 97374b60
