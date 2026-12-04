---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-543：`jsonLedgerDefinitions` 缺少 `null`/非对象守卫导致 `/req check` 崩溃并静默绕过 `prd-gate` 全部交付闸门

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修｜审查：agent（独立盲审）— 确认 vendor 零改动与全批 0 阻断通过
>
> **留痕**：commit 46bc57a1（json-ledger 结构守卫与 prd-gate/req-command 异常隔离 fail-closed）

## 症状

当 `drafts/mrd.md` 或 `drafts/prd.md` 使用 `definition: json-ledger` 且代码块内为合法 JSON `null`（或数组元素含 `null`，如 `[null]`）时：
1. `checkRequirements` 抛出未捕获 `TypeError: Cannot read properties of null (reading 'mrd')`（或 `'prd'` / `'id'`）；
2. `registerPrdGate` 拦截 `present` 时，即使 `/delivery check` 与 `/prd check` 已检出错误，只要执行到 `deps.checkReq(...)` 抛 `TypeError`，外层 `catch` 立即执行 `return next()`，**静默放行 `present` 并绕过全部三道闸门**；
3. `/req check <slug>` 因无 `try/catch` 直接以未捕获 `TypeError` 崩溃。

## 运行面

- `lib` / `host`：
  - `packages/company-pack/src/lib/docs/requirements-check.ts`（第 288、291、312、315、336 行）
  - `packages/company-pack/src/host/commands/prd-gate.ts`（第 336-341、442-452 行）
  - `packages/company-pack/src/host/commands/req-command.ts:356`

## 复现

```sh
node --import tsx -e '
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Context } from "@deepseek-ai/cordis";
import { registerPrdGate } from "./packages/company-pack/src/host/commands/prd-gate.ts";
import { registerReqCommand } from "./packages/company-pack/src/host/commands/req-command.ts";

const ws = mkdtempSync(join(tmpdir(), "repro-req-null-"));
try {
  const dir = join(ws, ".dsh-company/deliverables/2026-12-05-demo");
  mkdirSync(join(dir, "drafts"), { recursive: true });
  writeFileSync(join(dir, "meta.md"), "slug: demo\nnumbering: identity\ndeliveryMode: project-services\n");
  writeFileSync(join(dir, "drafts/mrd.md"), "---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\nnull\n```\n");
  writeFileSync(join(dir, "drafts/prd.md"), "---\nlayer: PRD\ndefinition: headings\n---\n\n# broken PRD missing everything\n");
  writeFileSync(join(dir, "final.md"), "# empty bad deliverable\n");

  const ctx = new Context();
  let handler;
  ctx.on = (ev, fn) => { if (ev === "tools/pre-execute") handler = fn; return () => {}; };
  registerPrdGate(ctx, { contentDir: join(process.cwd(), "packages/company-pack/content"), logger: { info: () => {}, warn: () => {} } });
  const verdict = await handler(
    { name: "present", arguments: { files: [{ path: join(dir, "final.md") }] }, agent: { session: { header: { cwd: ws } } } },
    async () => ({ kind: "allow" }),
  );
  console.log("prd-gate verdict:", JSON.stringify(verdict));

  let reqHandler;
  registerReqCommand({ commands: { register: (def) => { reqHandler = def.handler; return () => {}; } } }, { workspace: ws, contentDir: join(process.cwd(), "packages/company-pack/content") });
  try {
    await reqHandler({ rawInput: "check 2026-12-05-demo" });
  } catch (err) {
    console.log("/req check UNHANDLED EXCEPTION:", err.name, err.message);
  }
} finally {
  rmSync(ws, { recursive: true, force: true });
}
'
```

实测输出：`prd-gate verdict: {"kind":"allow"}`；`/req check UNHANDLED EXCEPTION: TypeError Cannot read properties of null (reading 'mrd')`。

## 根因与证据

`jsonLedgerDefinitions`（`requirements-check.ts:281`）在 `JSON.parse(block.content)` 后未检查 `parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)`（对比 `prd-check.ts:148,158` 已使用 `isRecord(...)`），对顶层与 `opportunities`/`requirements`/`acceptance` 数组元素直接解引用属性导致抛 `TypeError`，进而触发 `prd-gate.ts:442-452` `catch` 分支的 `return next()` fail-open 绕过。

## 失败类与同类排查

- 失败类：**`JSON.parse` 结果缺少 `isRecord` 守卫触发 `TypeError` + 闸门 `catch` 块 fail-open 放行**。
- 同类排查：核对 `prd-check.ts` 已有 `isRecord` 守卫，`requirements-check.ts` 漏接；`prd-gate.ts` 遇到内部 `TypeError` 不应无条件 `return next()` 放行已检出的 `deliveryErrors`/`prdErrors`。

## 修复方案与范围

- `jsonLedgerDefinitions` 对顶层 JSON 值及 `opportunities`/`requirements`/`acceptance` 每项增加 `isRecord(...)` 校验，不合法时转成结构化校验错误而非抛 `TypeError`；`req-command` 与 `prd-gate` 做好异常隔离，防止解析异常绕过既有闸门错误。
- 零改 `vendor/dsh/`。

## 已修判定

- 上述复现中 `prd-gate` 返回 `deny`（阻断残缺交付物与非法 JSON ledger），`/req check` 返回结构化 `{ kind: 'error' }` 而非未捕获 `TypeError`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/requirements-check.ts`、`packages/company-pack/src/host/commands/prd-gate.ts`、`packages/company-pack/src/host/commands/req-command.ts`
- 红：旧版 `json-ledger` 为 `null` 时 `checkRequirements` 抛 `TypeError` 并穿透 `prd-gate` 外层 `catch` 放行不良交付；运行 `npx vitest run tests/host/commands/prd-gate.spec.ts tests/host/commands/req-command.spec.ts tests/lib/docs/requirements-check.spec.ts -t BUG-543` 红
- 绿：为 `jsonLedgerDefinitions` 各层级补充 `isRecord`/`Array.isArray` 守卫并在 `prd-gate`/`req-command` 捕获异常转为阻断/错误结果；同一命令 `npx vitest run tests/host/commands/prd-gate.spec.ts tests/host/commands/req-command.spec.ts tests/lib/docs/requirements-check.spec.ts -t BUG-543` 全绿
- 提交：commit 46bc57a1
