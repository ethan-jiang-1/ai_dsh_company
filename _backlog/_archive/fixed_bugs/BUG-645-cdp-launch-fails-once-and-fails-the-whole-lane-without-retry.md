---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-645：CDP 驱动拉 Chrome 只有一次机会——偶发 `DevToolsActivePort never appeared` 会让整档真浏览器车道红在启动阶段，且错误里没有任何诊断信息

> 严重级别：P2（门禁稳定性：环境抖动被当成产品失败，且无从定位）｜发现：2026-12-09｜状态：已修｜审查：agent — 具名守卫 + 两档车道
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `8881a0d7`（CDP 拉起重试）

## 症状

连跑四档 `ui-scene` 车道时，其中一档偶发：

```
"error": "DevToolsActivePort never appeared"
ui-scene-smoke: FAIL（真实页面断言失败）
```

单独重跑同一档 **ALL PASS**。错误只说明端口没出现，看不出 Chrome 是自己退出了、还是被沙箱挡了。

## 运行面

`tools/drivers/cdp-driver.ts::launchCdpBrowser`（spawn Chrome + 等 `DevToolsActivePort`）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --lang en
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --audit-layout
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check
```

四档连跑（2026-12-09 实测一次）第三档出现上述错误；单跑同档 ALL PASS。

## 根因与证据

`launchCdpBrowser` 是"一次性"的：`spawn` → 轮询 `DevToolsActivePort` 40×250ms → 不给就直接 throw，Chrome 子进程也没 kill；
`stdio: 'ignore'` 又不收集退出码 ⇒ 失败既不可重试、也不可诊断。Chrome 在连续启停/资源紧张时会偶发起不来，
一次性 profile 之间本无耦合，重试成本极低。

## 失败类与同类排查

- 失败类：#6 工具链（环境抖动当产品失败）、可观测性（错误无诊断）。
- 同类排查：`--evidence-shots`（BUG-634）与 `--seeded --audit-layout`（BUG-643）都是"判据正确但入口状态不对"，
  本卡是同一族的第三种：**入口进程起不来**。

## 修复方案与范围

把"spawn + 等端口"抽成 `startChrome(profileDir)`；失败时 kill 残留进程、隔 600ms 换一次性 profile **重试一次**；
错误信息带上 `chrome exit={code,signal}`。零 `vendor/dsh/` 改动、零产品行为变化。

## 已修判定

- `tests/tools/cdp-driver-launch-retry.spec.ts` 具名守卫（重试存在 + 退出信息进错误）；
- 四档真浏览器车道连跑不再因启动阶段偶发失败而红；`typecheck`/`lint`/`dup`/`test`/`verify` 全绿。

## 修复证据

- 改动面：`tools/drivers/cdp-driver.ts`、`tests/tools/cdp-driver-launch-retry.spec.ts`
- 红：`npx vitest run tests/tools/cdp-driver-launch-retry.spec.ts`
- 绿：`npx vitest run tests/tools/cdp-driver-launch-retry.spec.ts`
- 提交：commit 8881a0d7

红 = 把 `startChrome` 的重试与 `exitInfo` 去掉 ⇒ 守卫红（`started = await startChrome(profileDir)` 重试分支与
`chrome exit=${...}` 诊断都在断言里）；绿 = 守卫通过 + `--isolated --seeded` 与
`--isolated --audit-layout --slash-check` 两档真浏览器 ALL PASS，`pnpm test` 343 文件 3561 用例全绿。
真实现象证据：2026-12-09 四档连跑时第三档 `"error":"DevToolsActivePort never appeared"`，单跑同档 ALL PASS。
