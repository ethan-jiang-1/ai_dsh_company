---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-890：`preset-required-config` 的 Volatile 过滤把真正 `.required().volatile()` 的字段整行删掉——speech-to-text 的必填 `defaultProvider` 不再被要求

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
00890da0 新增的 `parseInterfacesFromText` 在 `checks/gates/preset-required-config.ts:64` 加了 `&& !/\bVolatile\s*</.test(line)`，并把 `.volatile(` 当 defaulted（:49）。同一个 Config 若既有 Volatile 字段又有非 Volatile 字段，`rawRequired.length > 0`，`:207-209` 的 source fallback 不跑 → schema 里 `.required().volatile()` 的字段不再被要求。真实包 `@deepseek-ai/dsh-experimental-speech-to-text` 的 Config：`defaultProvider: Volatile<string>` / `autoOrder: string[]` / `language: Volatile<string>`，schema 源 `vendor/dsh/packages/experimental/speech-to-text/src/index.ts:50` 是 `z.string().min(1).required().volatile()`。修复后 gate 不再要求 `defaultProvider`（加一行不带 config 的 preset 也 PASS，挂载会炸）。

## 运行面
`checks`（`checks/gates/preset-required-config.ts:49`、`preset-required-config.ts:64`、`preset-required-config.ts:196-209`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { cpSync, mkdtempSync, mkdirSync, symlinkSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
const root = mkdtempSync(join(tmpdir(), 'preset-volatile-')); const repo = process.cwd()
cpSync(join(repo, 'packages/company-pack/content'), join(root, 'packages/company-pack/content'), { recursive: true })
cpSync(join(repo, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })
symlinkSync(join(repo, 'vendor'), join(root, 'vendor'), 'dir')
writeFileSync(join(root, 'packages/company-pack/cordis.patch.yml'), readFileSync(join(repo, 'packages/company-pack/cordis.patch.yml'), 'utf8'))
const dir = join(root, 'packages/company-pack/presets/zz-volatile-repro'); mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'agent.cordis.yml'), "- insert:\n    - id: zz-volatile-repro\n      name: '@deepseek-ai/dsh-experimental-speech-to-text'\n")
const mod = await import(pathToFileURL(join(repo, 'checks/gates/preset-required-config.ts')).href)
const msgs = []
mod.run({ root, ok: (m) => msgs.push('OK ' + m), fail: (n, m) => msgs.push('FAIL ' + n + ': ' + m) })
console.log(msgs.join('\n')); rmSync(root, { recursive: true, force: true })
EOF
```
实跑输出（缺 `defaultProvider` 的 preset 被放行）：
```text
OK preset-required-config ×74 行（6 高管 + 5 support + cordis.patch.yml，必填字段齐——判据 = vendor config-catalog + Schemastery）
```
（同一 fixture 用 00890da0^ 的旧 gate 会 FAIL 点名缺 `defaultProvider, autoOrder, language`；vendor schema 直证 `z.string().min(1).required().volatile()`。）

## 根因与证据
- `checks/gates/preset-required-config.ts:64`：interface 行扫描 `!/\bVolatile\s*</.test(line)` → Volatile 字段不算 required。
- `:49`：`body.includes('.volatile(') && !body.includes('.required()')` 的 defaulted 判定只挡「非 required」的 volatile；但 interface 已把 volatile 字段整行排除，`.required().volatile()` 的字段既不在 required 也不在 defaulted 里（完全消失）。
- `:196-209`：source fallback 只在 `rawRequired.length === 0` 时跑，混合 Config 不触发。
- 同族：config-catalog 里 Volatile+非 Volatile 混合的 6 个包；只有 speech-to-text 有 schema-required 的 volatile 字段（其余 volatile 有 default 或非 required）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#10`（配置 / 组合）与 `#12`（门禁契约）。
- 同类排查：extends 继承来的 Volatile 字段同样被滤；`BUG-849` 是 type alias/patch replacement，不同根因；目前没有 preset 用 speech-to-text（latent，加一行 preset 就回到挂载失败）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：Volatile 包装类型只影响「是否必填」的判据应由 schema 的 `.required()` 决定，不能把 `Volatile<T>` 字段从 required 集合里删；`parseInterfacesFromText` 应解包 `Volatile<...>`；补 speech-to-text 的负例 fixture。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（必填 config 门禁 fail-open）。

## 已修判定
- 上述 fixture 的 gate 输出 FAIL 并点名 `defaultProvider`；不误伤有 default 的 volatile 字段（language/autoOrder）；
- 既有 preset-required-config 正例与 74 行计数不回归。

## 修复证据

- 改动面：`checks/gates/preset-required-config.ts`、`tests/checks/ci-security-gates-round2.test.ts`
- 红：修复前 `pnpm test:checks tests/checks/ci-security-gates-round2.test.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test:checks tests/checks/ci-security-gates-round2.test.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
