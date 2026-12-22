---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1054：src-layering 被 ../../client/<sibling>/、正则内 /*、反引号 import 与多扩展绕过

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（5c2ef56d）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent adfe13fe — 盲审拦截 JSX `</tag>` 与 `a++ / b` 误判正则后修复复验
>
> **留痕**：commit 5c2ef56d
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
在 `client/foo/bar.ts` 中写 `../../client/other/secret.ts` 同时绕过跨域与成环检查；一行 `/foo\/*bar/` 让 `stripComments` 吞掉后文全部 import；反引号动态 `import`/`require` 与 `.mts/.cts/.js/.mjs/.cjs` 被跳过。

## 运行面
checks（分层门禁）

## 复现
```sh
node --import tsx/esm -e "import { importProblem, clientDomainEdge, importSpecifiers } from './checks/lib/src-layering.ts'; console.log(importProblem({ fromLayer: 'client', relativePath: 'client/foo/bar.ts', specifier: '../../client/other/secret.ts' }), clientDomainEdge({ clientRel: 'foo/bar.ts', specifier: '../../client/other/secret.ts' }), importSpecifiers('const re = /foo\\/*bar/;\nimport { x } from \"../host/secret.ts\";\n/* end */'), importSpecifiers('await import(`../host/secret.ts`);'))"
# 输出：null null [] []
```

## 根因与证据
`checks/lib/src-layering.ts`（L63-112,152-167） 与 `checks/gates/src-layering.ts`（L67-73,91-96）。

## 失败类与同类排查
门禁元漏洞 / AST 缺位（RE-51 Ch.05）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
按真实相对 `src/` 根解析目标后再判断 `client/` 域边；用 TypeScript AST/Scanner 提取 import/export/require；覆盖全部 JS/TS 扩展名（大小写不敏感）。

## 已修判定
上述 4 类构造均被 `src-layering` 检出并判红。

## 修复证据

- 改动面：`checks/lib/src-layering.ts`、`checks/gates/src-layering.ts`
- 红：修复前 `pnpm exec vitest run tests/repo/structure/src-layering.spec.ts` BUG-1054 相对路径/正则注释/反引号/.mts 绕过分层检查
- 绿：修正注释词法剥离、跨级路径解析及 `.mts/.cts` 覆盖后 `pnpm exec vitest run tests/repo/structure/src-layering.spec.ts` 绿
- 提交：commit 5c2ef56d
