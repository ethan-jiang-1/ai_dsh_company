---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1065：Zod z.record 静默剥离 __proto__ 否决键且 mergePresented 仍用普通对象写入丢失 __proto__

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（58063273）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 286fdc72）— 修复全部 3 处 blocker（tool-output-sanitizer 改用真实 tools/post-execute value 回归用例、环回边返回 [circular] 与超深返回 [truncated]、presented-domain 拆分兼容旧文件的 ledgerReadSchema）及高价值 NIT 后复验通过并完成真浏览器 client-load 验收
>
> **留痕**：commit 58063273
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`BUG-1032` 在 `applyAuditToLedger` 中用 `Object.create(null)` + `Object.defineProperty` 保留 `'__proto__'`，但 `presented-domain.ts` 使用 `z.record(z.string(), z.boolean())` 持久化时静默剥离该键；同时 `mergePresented` 仍用普通 `{}` 赋值 `dirSlugs[dirName] = true` / `slugs[value] = true`，同样静默丢失 `'__proto__'`。

## 运行面
host（ledger）

## 复现
```sh
node --import tsx/esm -e "
import { applyAuditToLedger, emptyPresentedLedger, mergePresented } from './packages/company-pack/src/host/ledger/presented-ledger.ts';
import { z } from 'zod';
const l1 = applyAuditToLedger('/ws', emptyPresentedLedger(), '.dsh-company/deliverables/__proto__/final.md', false);
console.log('hasOwn dirVeto:', Object.hasOwn(l1.dirVeto ?? {}, '__proto__'));
console.log('zod strip:', z.record(z.string(), z.boolean()).safeParse(l1.dirVeto));
const mp = mergePresented(emptyPresentedLedger(), { paths: ['.dsh-company/deliverables/__proto__/final.md'], slugs: ['__proto__'] });
console.log('mergePresented dirSlugs:', Object.hasOwn(mp.dirSlugs ?? {}, '__proto__'), 'slugs:', Object.hasOwn(mp.slugs, '__proto__'));"
# 实测输出：hasOwn dirVeto: true / zod strip: { success: true, data: {} } / mergePresented dirSlugs: false slugs: false
```

## 根因与证据
`packages/company-pack/src/host/ledger/presented-domain.ts`（行 52,54,193） 使用 `z.record(...)` 会剥离 `__proto__`；`packages/company-pack/src/host/ledger/presented-ledger.ts`（行 106,113-116,125-133） 的 `mergePresented` 仍用普通字面量对象下标赋值。

## 失败类与同类排查
差分分裂 + `BUG-1032` 不完整修复（RE-31 Ch.02 / Scout 1 & Scout 3 合并项）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
统一安全字典写入原语到 `mergePresented`；在 `presented-domain.ts` 中改用 `Object.fromEntries`/自定义 schema 或禁止 `__proto__` 目录名（并在 `auditRelPath`/`mergePresented` 一致处理）。

## 已修判定
`__proto__` 否决/记录经 `applyAuditToLedger` → `presentedDomain` 往返持久化及 `mergePresented` 后仍保持语义一致（或被显式拒绝且有回归测试）。

## 修复证据

- 改动面：`packages/company-pack/src/host/ledger/presented-domain.ts`、`packages/company-pack/src/host/ledger/presented-ledger.ts`
- 红：修复前 `pnpm exec vitest run tests/host/ledger/presented-domain.spec.ts` BUG-1065 Zod z.record 剥离 __proto__ 且 mergePresented 丢失 __proto__
- 绿：修复后 `pnpm exec vitest run tests/host/ledger/presented-domain.spec.ts` 新增 cloneOwnBoolMap/ownBool/defineOwnBool 与 boolMapSchema，拆 ledgerReadSchema 兼容缺 workspace 旧文件，JSON 往返保留 __proto__
- 提交：commit 58063273
