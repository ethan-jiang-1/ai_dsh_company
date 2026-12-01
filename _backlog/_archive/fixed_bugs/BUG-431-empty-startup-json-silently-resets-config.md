---
status: 已结
severity: P2
opened: 2026-12-01
---

# BUG-431：空的 `startup.json` 被当成「没配置」——写盘中断后产品类型/交付模式/wiki 静默失效

> 严重级别：P2｜发现：2026-12-01｜**结论：误报（查证非缺陷，track change）**——见文末「查证与反证」
>
> **留痕**：commit bb51eded（改）→ 回滚提交（误报回滚）；契约证据 = `tests/host/contract/file-shape-agreement.spec.ts`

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

## 查证与反证（2026-12-01，判为误报）

改完跑全量立刻红了 4 条既有用例，指向同一个事实：**「empty = 没配置」是仓库里显式钉过的契约**，不是漏网：

- `tests/host/contract/file-shape-agreement.spec.ts:94`：`empty: { problem: null, settings: DEFAULT_SETTINGS }`
  （同表 :105 对 `startup-options.json` 也是同一口径）；
- `tests/client/startup/startup-handlers.spec.ts`（BUG-297 五态表）：empty 与 missing 同属「没有设置」态。

也就是说：零字节文件被**有意**当成「用户没有配置」，实现与契约一致；我按「坏文件应当报 corrupt」去改，
反而是单方面改契约，并且让 UI 的五态表与 host 的 shape 表同时失配。

**回滚**：`packages/company-pack/src/lib/startup/startup-settings.ts` 与对应 spec 已还原到改动前，
`npx vitest run tests/lib/startup tests/client/startup tests/host/contract/file-shape-agreement.spec.ts` → 154 passed。

**残留的真实风险（不是本卡的缺陷，建议另案评估）**：写盘中断留下 0 字节文件时，用户配置会在无提示的情况回到默认。
当前契约认为「这等价于没配置」，如果产品希望区分「从没配过」与「配过但被截断」，那是一次**契约变更**
（要同时改 host shape 表、client 五态、面板文案），属于 issue 而不是 bug。

## 已修判定（已作废）

本卡不进入修复：见上「查证与反证」。
