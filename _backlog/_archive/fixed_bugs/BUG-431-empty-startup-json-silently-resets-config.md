---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-431：空的 `startup.json` 被当成「没配置」——写盘中断后产品类型/交付模式/wiki 静默失效

> 严重级别：P2（不崩、不报错，但用户的配置无声消失，面板还显示「自动」）｜发现：2026-12-01｜状态：调查中
>
> **留痕**：commit bb51eded（非材料性：只改坏文件分支）

## 症状

`.dsh-company/startup.json` 存在但内容是 **0 字节或纯空白**（写盘中断、磁盘满、崩溃、误 `> file` 截断的典型形状）时：

```text
parseStartupSettingsState('') → { settings: 全默认, problem: null }
```

`problem: null` 表示「没有配置」而不是「配置坏了」⇒ 面板显示「自动」、注入面按默认产品类型跑，
**用户不会看到任何提示**，也不知道自己选的 `productType` / `deliveryMode` / `wiki` 已经不生效。

对照：同一解析器对**非空坏 JSON** 会报 `problem: 'corrupt'`（`parseStartupSettingsState('not json') → corrupt`），
BUG-314 的注释也明写「坏字段过去被折成 null ⇒ 面板显示自动，用户不知道设置已失效。这里先查类型，坏就报 corrupt」。
空文件是同一个失败形状，却漏在门外。

## 复现（keyless，秒级）

```sh
source tools/dev/env.sh && node --import tsx/esm -e "
const m = await import('./packages/company-pack/src/lib/startup/startup-settings.ts')
console.log(m.parseStartupSettingsState(''))          // 期望 corrupt，实际 null
console.log(m.parseStartupSettingsState('  \n\t '))   // 同上
console.log(m.parseStartupSettingsState('not json'))  // 对照：corrupt（已正确）
"
```

盘上等价复现（`runtime/explore/corrupt-state.mjs` 的一次性脚本）：把 `.dsh-company/startup.json` 写成空文件，
`readStartupSettingsState(ws)` → `problem=null`、`wiki=null`。

## 根因与证据

`packages/company-pack/src/lib/startup/startup-settings.ts:209`：

```ts
if (typeof text !== 'string' || text.trim() === '') return { settings: EMPTY_STARTUP_SETTINGS, problem: null }
```

把「缺失」与「存在但空」合并进同一个分支。调用方 `startup-store.ts:53` 已经先把 `kind === 'missing'`
单独分流（缺失时传 `undefined`），所以读到空文本只可能来自**已存在的空文件**——不该再当「没配置」。

## 失败类与同类排查

- 失败类 = **「读不到 / 读坏了被伪装成读到了」**（同族：BUG-046 的「缺首帧折成 worker/0」、BUG-314 的「坏字段折成 null」）。
- 扫了什么：`startup.json` / `startup-options.json` 的空文件、非 JSON、形状错四组（后三组本来就正确：
  `corrupt` / `corrupt` / `corrupt`）。
- 不扫：`bundle.json` 与 `deliverables-index.json` 的同类分支（另案；本次只钉用户可直接手改的 startup 面）。

## 修复方向

`typeof text !== 'string'`（缺失）保持 `problem: null`；`text.trim() === ''`（存在但空）改判 `corrupt`。
一处两行，患者是「用户配置静默失效」，代价是空文件首次会被面板标成坏（正确行为：让他重设或删文件）。

## 已修判定

1. `parseStartupSettingsState('')` 与 `'   \n\t '` 都返回 `problem: 'corrupt'`，`settings` 仍是全默认（面板不炸）；
2. `parseStartupSettingsState(undefined | null)` 仍是 `problem: null`（缺失 ≠ 坏）；
3. 同 spec 既有 31 条全绿 + `pnpm verify` 绿。

## 修复证据

- 改动面：`packages/company-pack/src/lib/startup/startup-settings.ts` · `tests/lib/startup/startup-settings.spec.ts`
- 红：先加 3 条断言、解析器未改时 `npx vitest run tests/lib/startup/startup-settings.spec.ts` → `2 failed | 29 passed`（空串与纯空白两条：`expected null to be 'corrupt'`）。
- 绿：同一条命令 `npx vitest run tests/lib/startup/startup-settings.spec.ts` → `31 passed`；其余面 `pnpm verify` ALL PASS。
- 提交：commit bb51eded
