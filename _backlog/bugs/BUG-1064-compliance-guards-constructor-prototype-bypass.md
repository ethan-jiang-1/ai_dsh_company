---
status: 调查中
severity: P0
opened: 2026-12-23
---

# BUG-1064：compliance-guards.ts 原型链查表使名为 constructor 的 ceo 子会话绕过全部代笔与冒充守卫

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
当 `ceo` 子会话 `agentName` 为 `"constructor"` 时，`canonicalRoleName("constructor")` 返回 `Object` 构造函数（truthy），导致 `evaluateCompanyComplianceGuard` 把 `knownActor` 与 `isCompanyScopedPreset` 全判为 `false`，直接放行代笔 `mrd.md` 与拉起 `cfo`；且普通 `ceo` 拉起名为 `"constructor"` 的 subagent 会输出 `"function Object() { [native code] }"`。

## 运行面
host（delegation / compliance-guards）

## 复现
```sh
node --import tsx/esm -e "
import { evaluateCompanyComplianceGuard } from './packages/company-pack/src/host/delegation/compliance-guards.ts';
console.log('write mrd:', evaluateCompanyComplianceGuard('ceo', { name: 'write', arguments: { file_path: '.dsh-company/deliverables/d1/drafts/mrd.md' } }, { isChild: true, agentName: 'constructor', cwd: '/ws' }));
console.log('spawn cfo:', evaluateCompanyComplianceGuard('ceo', { name: 'subagent', arguments: { name: 'cfo' } }, { isChild: true, agentName: 'constructor', cwd: '/ws' }));
console.log('spawn constructor:', evaluateCompanyComplianceGuard('ceo', { name: 'subagent', arguments: { name: 'constructor' } }, { cwd: '/ws' }));"
# 实测输出：write mrd: undefined / spawn cfo: undefined / spawn constructor: ... "function Object() { [native code] }"
```

## 根因与证据
`packages/company-pack/src/host/delegation/compliance-guards.ts`（行 61,192,194,596-625,695）：`ROLE_ALIASES` 与 `DRAFT_OWNER_BY_FILE` 为普通对象字面量，`in` 与动态下标命中 `Object.prototype`。

## 失败类与同类排查
原型链查表绕过权限守卫（RE-31 Ch.07 `RES-REM`）。B9（`c207605c`）收口 10 个文件但漏掉 `compliance-guards.ts`。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
将 `ROLE_ALIASES` / `DRAFT_OWNER_BY_FILE` 查表改为 `Object.hasOwn`（或 `Object.create(null)` / `Map`），并核对返回值类型。

## 已修判定
上述 3 个复现用例中，前两项均被明确 deny，第三项不返回 `Object` 构造函数。
