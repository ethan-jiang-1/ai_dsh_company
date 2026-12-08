---
status: 已修
severity: P1
opened: 2026-12-08
---

# BUG-635：种盘世界的子代理会话缺 `origin: 'subagent'` 与 `subagent/descriptor` ⇒ 历史读取永久失败（`subagent/unauthorized` → `descriptor is corrupt`），而 `--seeded` 车道全程绿灯

> 严重级别：P1（探索工具链：CI 门禁跑在"坏世界"上且看不出来）｜发现：2026-12-08｜状态：已修｜审查：agent — 回归守卫 + 车道实跑
>
> **场景**：DSH 0.2.2 二轮把 `ui-scene --seeded` 接进 CI，用它冷灌一个"逃生世界"（已交付后遇阻 / 已中断 / one-shot / depth-2 子代理）来守 `BUG-597..629` 那批委派与子代理 UI。

> **留痕**：commit `d76e6c2f`（TS 对齐后探索工具链与 CSS 迁移缺陷批）

## 症状（同一根因的 4 个用户可见面，均已在种盘实例上实测）

1. **侧栏子代理行必挂**：点开 `One-shot Market Audit` / `VP-Eng Follow-up Audit` / `CMO MRD Draft` 三行，主视图稳定显示
   `历史加载失败：subagent does not belong to the supplied parent（subagent/unauthorized）`；两次进入（中间切回父会话）逐字一致 ⇒ 确定性，不是竞态。
2. **一次性任务的承诺落空**：one-shot 现场一边写「一次性任务不支持后续消息，**可在这里查看完整执行记录**」，一边只给同一条 `subagent/unauthorized`；composer 仍在（可输入），与"只读"自相矛盾。
3. **作战室永久报"读不到"**：`有 3 个会话的历史读不到（不是「没有等你的事」）；稍后自动重试。`——间隔 8 秒复读完全一致（永久失败没有终态），且与下方「暂无待你拍板」并列，用户无法判断是真待办还是坏数据。
4. **推门直聊页签标题是裸 session id**：`9bae5478-ee0b-4a45-8b0d-2be2ad46a2f2`（席位里显示的是人类标题 `VP-Eng Follow-up Audit`），页签正文首行又重复该裸 id + 同一条 `subagent/unauthorized`。

而 `tsx checks/lanes/ui-scene.entry.ts --isolated --seeded` **ALL PASS**（含 `seeded-escape-world` 一档）——车道在这些会话上没有任何"历史能读"的断言，于是绿得毫无意义（green over a broken world）。

## 运行面

`tools/drivers/seed-session.ts`（`makeSessionHeader` + `buildSeededEscapeWorldSpecs` / `buildDeliveredThenBlockedSpec`）、`checks/lanes/ui-scene.entry.ts`（种盘消费者）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep
# READY 行给出 URL；浏览器打开后展开工作区，点「未命名」三条子代理行
```

也可直接读 header（种盘根 = `runtime/tmp/ui-scene-*/home`）：

```sh
pnpm exec tsx -e "import('./tools/drivers/zstd.ts').then(async m => { const fs = await import('node:fs'); const p = process.env.SEED_FILE; console.log(m.zstdText(p).split('\\n')[0]) })"
```

## 根因与证据

两处缺字段，第二个是补上第一个之后才暴露的。

上游历史地址校验 = 两道门，种子世界两道都没过：

**第一道 · header 起源标记**（`vendor/dsh/packages/api/session-controller/src/history.ts`）：

```ts
if (header.origin !== 'subagent' || header.parentSession !== address.parentSessionId) {
  throw new RemoteError('subagent/unauthorized', 'subagent does not belong to the supplied parent', …)
}
```

真实子代理由 `vendor/dsh/packages/subagent/subagent/src/child-agent.ts:150` 写 `origin: 'subagent'`；种盘侧 `makeSessionHeader` 只写 `parentSession/delegationDepth/agentPreset`，没有 `origin`。实测 header 键：

```text
type,version,id,createdAt,cwd,parentSession,isSeeded,delegationDepth,agentPreset
```

**第二道 · 子会话自己的 descriptor**（`vendor/dsh/packages/subagent/subagent/src/projection.ts`）：

`subagent` 投影只 fold **子会话日志里**的 `subagent/descriptor` 事件（`descriptorIdentity`），父会话的 `subagent/catalog` 只是父侧目录、不能替代；缺 descriptor ⇒ 投影视图 `null` ⇒ `validateAddress` 抛
`subagent/catalog-diagnostic`：`subagent descriptor is corrupt`。

**实测时序（两次种盘，同一实例上取证）**：

| 步骤 | 现象 |
|---|---|
| 原样（无 origin / 无 descriptor） | 侧栏把 3 条子代理会话平铺成根行；点开 `subagent/unauthorized`；作战室「有 3 个会话的历史读不到」；推门直聊页签标题 = 裸 session id |
| 只补 `origin`（本卡第一版修法） | 侧栏不再平铺（子会话被正确归入父会话），但作战室变「**4** 个会话的历史读不到」，推门直聊改报 `subagent descriptor is corrupt（subagent/catalog-diagnostic）` ⇒ 第二道门暴露 |
| 补 `origin` + `subagent/descriptor`（v3）+ 把两处 `subagent/catalog` 的 `version: 1` 对齐 v3 | 待验证（本轮正在跑） |

另一条旁证：`ordinaryForkSpec` 也带 `parentSession`，但**绝不能**写 `origin`——实测只补 origin 时车道直接崩在
`session/rename: session "…" is owned by subagent routing`（普通 fork 不是子代理，`BUG-621` 同一语义）。

## 失败类与同类排查

- 失败类：#6 工具链/测试资产保真（夹具与真实运行态字段不对齐）、#11 探索→下沉（门禁绿在坏世界上）。
- 同类排查：`seed-session.ts` 里所有带 `parentSession` 的规格共 4 处（`vpEngChild` / `oneShotChild` / `grandchild` / `buildDeliveredThenBlockedSpec` 的 CMO 子会话）——本卡修法按 `parentSession !== undefined` 自动补 `origin`，一处覆盖全部；`isSeeded:false` 与 `delegationDepth` 经核对与真实运行态一致，无需改。

## 修复方案与范围

`tools/drivers/seed-session.ts`：

1. `makeSessionHeader` 新增**显式** `origin?: 'subagent'` 参数（不做 `parentSession` 自动推导——普通 fork 也带 parent，见上）；
2. 四份真子代理规格（`vpEngChildSpec` / `oneShotChildSpec` / `grandchildSpec` / `cmoChildSpec`）各传 `origin: 'subagent'`；
3. 新增 `withSubagentDescriptor(spec, { mode, provider, label })`：在子会话日志尾部追加 `{ type: 'subagent/descriptor', data: { version: 3, mode, provider, label } }`，四份子规格逐个包裹；
4. **不要**把 one-shot 目录条目改成 `version: 3`：`subagent/catalog` 的 v3 只允许 `continuable|external` 且**必须带 `name`**（`catalog.ts` 的 `namedContinuableCatalogSchema/namedExternalCatalogSchema`），one-shot 合法版本 = `0|1`。实测把它改成 v3 会让整条日志被判 corrupt（`subagent/catalog requires a supported versioned catalog fact`）——本卡第一版修法踩过这个坑，已回滚。

零 `vendor/dsh/` 改动。

## 已修判定

- 种盘实例里四份子代理会话（one-shot / continuable child / depth-2 grandchild / CMO child）主视图与右栏页签都能读到历史：不再出现 `subagent/unauthorized`，也不再出现 `subagent descriptor is corrupt`；
- 作战室的「有 N 个会话的历史读不到」归零；
- 子代理页签标题回到人类标题（`VP-Eng Follow-up Audit` 等），不再是裸 session id；
- 车道**新增**一条正向断言：种盘世界里逐个打开子代理会话并断言其历史正文可读（否则本卡修完仍可能被下一次夹具漂移悄悄打回）。

## 修复证据

- 改动面：`tools/drivers/seed-session.ts`
- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep`
- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep`
- 提交：commit d76e6c2f

红 = 种盘实例里三条子代理会话主视图/右栏均 `subagent/unauthorized`，作战室「有 3 个会话的历史读不到」；绿 = 同档 ALL PASS，且实例内子代理历史正文可读、作战室该提示消失（`none`）。'
