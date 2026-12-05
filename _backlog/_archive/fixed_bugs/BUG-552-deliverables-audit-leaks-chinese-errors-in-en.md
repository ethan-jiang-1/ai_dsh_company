---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-552：英文模式下 `/deliverables audit` 校验与写盘错误仍吐出硬编码中文且中文正则漏判写败

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 373a1240
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
将 DSH 界面切换为英文（`en`）后，`/deliverables` 命令描述与成功回执已翻译为英文，但**全部真实校验报错、缺目标报错、账本写败与索引告警/写败均仍直接输出硬编码中文**（例如 `"审计路径必须是 .dsh-company/deliverables/<dir>/final.md..."`、`""审计目标不存在：..."`），且 `deliverables-command.ts` 用中文正则判断目录写入失败。

影响面：`host+client`（`/deliverables` 命令、`presented-domain.ts`、`presented-ledger.ts`、`catalog.ts`）。

## 运行面
`host`（`packages/company-pack/src/host/commands/deliverables-command.ts`、`host/ledger/presented-domain.ts`、`host/ledger/presented-ledger.ts`、`host/ledger/catalog.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { registerDeliverablesCommand } from './packages/company-pack/src/host/commands/deliverables-command.ts';
import { auditLedger, createPresentedLedgerStore } from './packages/company-pack/src/host/ledger/presented-domain.ts';
import { regenerateCatalog } from './packages/company-pack/src/host/ledger/catalog.ts';
import { createCompanyLanguageState } from './packages/company-pack/src/host/language/company-language.ts';
const ws = mkdtempSync(join(tmpdir(), 'repro-deliv-'));
const home = mkdtempSync(join(tmpdir(), 'repro-home-'));
try {
  let def;
  const ctx = new Context();
  ctx.provide('commands', { register: (d) => { def = d; return () => {}; } });
  const storePromise = createPresentedLedgerStore(ctx, home, ws);
  registerDeliverablesCommand(ctx, { dataBlocked: false, workspace: ws, ledgerStorePromise: storePromise, exportNow: () => {}, audit: auditLedger, regenerate: regenerateCatalog, language: createCompanyLanguageState('en') });
  const r1 = await def.handler({ rawInput: 'audit bad-path true' });
  const r2 = await def.handler({ rawInput: 'audit .dsh-company/deliverables/missing/final.md true' });
  console.log(JSON.stringify({ description: def.description, r1, r2 }, null, 2));
  if (/[\u3400-\u9fff]/u.test(r1.text) || /[\u3400-\u9fff]/u.test(r2.text)) process.exit(1);
} finally { rmSync(ws, { recursive: true, force: true }); rmSync(home, { recursive: true, force: true }); }
"
```

关键输出（exit 1）：
```json
{
  "description": "Delivery audit: write one final.md presented verdict into the audit ledger and regenerate the index (human command)",
  "r1": {
    "kind": "error",
    "text": "审计路径必须是 .dsh-company/deliverables/<dir>/final.md 或 .dsh-company/deliverables-archive/<dir>/final.md：bad-path"
  },
  "r2": {
    "kind": "error",
    "text": "审计目标不存在：.dsh-company/deliverables/missing/final.md（先落 final.md 再审计）"
  }
}
```
（真浏览器在英文模式下执行 `/deliverables audit bad true` 同样复现。）

## 根因与证据
1. `packages/company-pack/src/host/commands/deliverables-command.ts:87-111` 调用 `audit(targetWorkspace, store, parsed.path, parsed.value)` 与 `regenerate(targetWorkspace, result.ledger)` 时未传入 `lang`，并直接用中文正则 `/写入失败|输出目录不安全|拒绝写 catalog|被目录占用/` 识别目录写败。
2. `host/ledger/presented-domain.ts:342-363`、`host/ledger/presented-ledger.ts:237-275` 与 `host/ledger/catalog.ts:39-42,56-102,127-145,166-226` 均无语言参数，全部返回硬编码中文报错与警告。

## 失败类与同类排查
- 失败类：#5 模型/用户可见文本双语对称（`tests/failure-classes.md`）。
- 同类排查：`host/ledger/presented-domain.ts:132,144,173,177,332,337`（`fileStore.write`、`domainStore.write`、`recordLedger` 及 `assertCompanyWritesAllowed()` 同样硬编码中文）。

## 修复方案与范围
- 为 `auditLedger` / `auditRelPath` / `auditTargetProblem` / `recordLedger` / `regenerateCatalog` / `assertCompanyWritesAllowed` 增加可选 `lang: CompanyLanguage = 'zh'`（或返回结构化错误码由调用方本地化），并在 `deliverables-command.ts` 传入 `language.current()` 且改用结构化 `writeError` 判定而非中文正则。
- 补英文模式 `/deliverables audit` 负例与写败单测。
- 不改 `vendor/dsh/`。

## 已修判定
英文模式下执行 `/deliverables audit` 的路径校验、缺失/不安全目标、账本/目录写败与警告均输出英文，零中文字符泄漏。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/deliverables-command.ts`、`packages/company-pack/src/host/ledger/presented-ledger.ts`、`packages/company-pack/src/host/ledger/presented-domain.ts`、`packages/company-pack/src/host/ledger/catalog.ts`、`packages/company-pack/src/host/ledger/ledger-language.ts`
- 红：`pnpm test tests/host/commands/deliverables-command.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/host/commands/deliverables-command.spec.ts`（修复后同命令实跑通过）
- 提交：commit 373a1240
