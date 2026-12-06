---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-578：包声明与分发手册未完全对齐 vendor/dsh 0.2.2 规范（缺 Node >=24.9.0、cordis 4.1.0、publint url 与残留已退役 Team 名册/旧页签指引）

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`d4b2966f` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `a425fe02`（打包声明与随包文档对齐 vendor 0.2.2 规范）

## 症状

按 `vendor/dsh` 0.2.2 打包与插件分发规范逐项核对 `packages/company-pack/package.json`、`README.shipped.md`、`_dist/安装手册.md` 与 `README.md` 发现四类脱节：
1. **随包与仓库门面漏写 Node `>=24.9.0` 升级前置**：`packages/company-pack/README.shipped.md`、`README.md:30-32` 与 `packages/company-pack/README.md:8-9` 只写了 `engines.dsh >=0.2.2-rc.5 <0.3.0`，未明写随 DSH 0.2.2 同步抬升的 `Node >=24.9.0` 前置（`vendor/dsh/package.json:9` 与 `packages/company-pack/package.json:30` 均已要求 `>=24.9.0`）。
2. **`package.json` 元数据未紧贴 vendor 0.2.2 与 publint**：`packages/company-pack/package.json:64` 仍写 `"@deepseek-ai/cordis": "^4.0.4"`（`vendor/dsh` 0.2.2 已升级至 `4.1.0`），`:26` `repository.url` 为 `https://...`（`publint` 建议 `git+https://...`，与 `vendor/dsh/packages/bundle/web-app/package.json:10` 一致）。
3. **安装手册与用户指南残留已禁用/已改名 UI 与退役 0.2.1 工具**：`tools/lib/release/install-manual.mjs:111`（生成 `_dist/安装手册.md:90`）、`README.md:53`、`docs/guides/demo-scenes.md`（L45/59/80/100）、`docs/guides/multi-human-runbook.md:22` 与 `packages/company-pack/README.md`（L141/153）仍指引用户点击已在 Slice 3 禁用的 `会话头部 Team 名册`（`ui-agent-team: disabled`）、旧 `任务板/在场/待办/用量` 页签、旧 `Custom plugin markets`（`vendor/dsh` 0.2.2 已正名为「自定义插件索引 / Custom plugin indexes」），以及已删除的 `spawn_teammate` / `list_subagents` / `send_to_subagent`。

## 运行面

`packages/company-pack/package.json`、`packages/company-pack/README.shipped.md`、`packages/company-pack/README.md`、`README.md`、`tools/lib/release/install-manual.mjs`（含重新生成 `_dist/安装手册.md`）、`docs/guides/demo-scenes.md`、`docs/guides/multi-human-runbook.md`。零改动 `vendor/dsh/`。

## 复现

```sh
# 1. publint 检查打包产物
npx --prefix vendor/dsh publint _dist/dsh-company-pack-0.12.0.tgz
# 2. 检索随包与文档中的 Node 24 缺失与已退役 0.2.1 文案
git grep -n "24\.9" packages/company-pack/README.shipped.md README.md packages/company-pack/README.md
git grep -n "Team 名册\|spawn_teammate\|Custom plugin markets" README.md _dist/安装手册.md tools/lib/release/install-manual.mjs packages/company-pack/README.md docs/guides/
```

## 根因与证据

- 依据 `vendor/dsh/package.json`（`engines.node: ">=24.9.0"`）、`vendor/dsh/vendor/cordis/package.json`（`4.1.0`）、`vendor/dsh/docs/user/guide/plugin-market.zh.md:21`（`自定义插件索引`）与 `vendor/dsh/packages/bundle/web-app/package.json`（`git+https://...`）。
- Slice 3 禁用了 `ui-agent-team`（取消会话头部 Team 名册按钮）并随 V6.5 收敛右栏为「作战室（本案现场）/ 档案室」，Slice 4 更新了 `install-manual.mjs:58` 的 Node 版本但未同步 `README.shipped.md`/`README.md` 及安装手册 §四、附录 A.2 的 UI/术语指引。

## 失败类与同类排查

- 失败类：#3 导出形态 / 打包声明 + #12 文档 / 指针契约（`tests/failure-classes.md`）。
- 同类排查确认：`market-index.json` 经 `vendor/dsh/packages/util/plugin-market-index` `parseMarketIndex` 实测通过；`publint` 的 `./lib/client.js` CJS warning 属 `vendor/dsh/scripts/publint-browser-format.ts` 已知浏览器包豁免，无错误级问题。

## 修复方案与范围

- `packages/company-pack/package.json`：将 `peerDependencies["@deepseek-ai/cordis"]` 对齐至 `^4.1.0`，`repository.url` 补 `git+` 前缀。
- `packages/company-pack/README.shipped.md`、`README.md`、`packages/company-pack/README.md`：在运行时前置显式写出 `Node >=24.9.0`（Desktop 自带，CLI/`dsh web` 需本机 Node `>=24.9.0`），并清理 `packages/company-pack/README.md`（L141/153）中过时的 `spawn_teammate`/`list_subagents`/`send_to_subagent` 叙述。
- `tools/lib/release/install-manual.mjs`（并重跑 `release --prepare --force` 刷新 `_dist/安装手册.md` 与 tarball）、`README.md:53`、`docs/guides/demo-scenes.md`、`docs/guides/multi-human-runbook.md`：将「会话头部点 Team 名册 / 任务板 / 在场」更新为现行 V6.5 + 0.2.2 真实入口（右栏「作战室 / 本案现场」高管席位与任务板），并将 `Custom plugin markets` 同步为 `自定义插件索引`（`Custom plugin indexes`）。
- 在 `tests/repo/release/` 增补守卫，钉住 `README.shipped.md` 必含 `engines.node` 版本要求且 `_dist/安装手册.md` 不再出现已退役的 `Team 名册`。

## 已修判定

- 新增 `BUG-578` 守卫先红后绿；
- `npx --prefix vendor/dsh publint _dist/dsh-company-pack-0.12.0.tgz` 仅剩上游已知浏览器 CJS 豁免提示、零错误零 url 建议；
- `pnpm verify && pnpm test && pnpm release:prepare && pnpm release:verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/package.json`、`packages/company-pack/README.shipped.md`、`packages/company-pack/README.md`、`README.md`、`tools/lib/release/install-manual.mjs`、`_dist/安装手册.md`、`docs/guides/demo-scenes.md`、`docs/guides/multi-human-runbook.md`、`docs/guides/publish-handoff.md`、`tests/repo/pack/pack-engines.spec.ts`、`tests/repo/release/install-manual.spec.ts`
- 红：改前实跑 `pnpm exec vitest run tests/repo/pack/pack-engines.spec.ts tests/repo/release/install-manual.spec.ts` → `BUG-578` 两用例均红（`cordis ^4.0.4` / 缺 `git+` / `README.shipped.md` 缺 `>=24.9.0` / 手册残留 `Team 名册`）
- 绿：改后复跑 `pnpm exec vitest run tests/repo/pack/pack-engines.spec.ts tests/repo/release/install-manual.spec.ts` → 9/9 PASS；实跑 vendor publint 检查 `_dist/dsh-company-pack-0.12.0.tgz` 零 error 零 suggestion
- 提交：commit a425fe02
