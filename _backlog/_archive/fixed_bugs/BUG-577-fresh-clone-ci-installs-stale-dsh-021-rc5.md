---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-577：fresh-clone.yml install-channel 仍安装 @deepseek-ai/dsh@0.2.1-rc.5，与 0.12.0 engines.dsh 冲突致 CI 必红

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`d4b2966f` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `a425fe02`（CI 升 pin 同源对齐，无新架构决策）

## 症状

`.github/workflows/fresh-clone.yml:106` 在 `install-channel` job 中仍执行 `npm install -g @deepseek-ai/dsh@0.2.1-rc.5`，随后打包并安装 `dsh-company-pack@0.12.0`（声明 `engines.dsh: ">=0.2.2-rc.5 <0.3.0"`）。经 `vendor/dsh` `evaluatePluginCompatibility` 实测，`0.2.1-rc.5` 会直接拒装 `0.12.0`，导致 `fresh-clone` 工作流的全球 npm 通道验收必红。

## 运行面

CI 工作流 `.github/workflows/fresh-clone.yml`（不改 `vendor/dsh/`）。

## 复现

```sh
git grep -n "0\.2\.1-rc" .github/
# .github/workflows/fresh-clone.yml:106:      - run: npm install -g @deepseek-ai/dsh@0.2.1-rc.5
```

使用 `vendor/dsh/packages/boot/app-boot/src/plugin-compatibility.ts` 的 `evaluatePluginCompatibility(companyPackPkg, {}, '0.2.1-rc.5')` 实测返回：
`REJECTED ({"engines.dsh":">=0.2.2-rc.5 <0.3.0"})`。

## 根因与证据

Slice 1 与 Slice 4 升级了 `node-version: 24` 与四处 pin 簿记，但漏检 `.github/workflows/fresh-clone.yml:106` 中硬编码的 `@deepseek-ai/dsh@0.2.1-rc.5`（且 `pin-currency` 门禁当前未扫描 `.github/workflows/` 里的 `@deepseek-ai/dsh@<version>` 字面量）。

## 失败类与同类排查

- 失败类：#10 配置组合 / 发布通道（`tests/failure-classes.md`）+ #12 文档 / 指针契约。
- 全仓 `.github/workflows/` 排查：`ci.yml` 与 `fresh-clone.yml` 的 `node-version` 均已升级为 `24`，仅 `fresh-clone.yml:106` 残留 `0.2.1-rc.5`。

## 修复方案与范围

- 将 `.github/workflows/fresh-clone.yml:106` 更新为 `npm install -g @deepseek-ai/dsh@0.2.2-rc.5`（并同步上方注释）。
- 在 `checks/gates/pin-currency.mjs` 或 `tests/repo/` 增加对 `.github/workflows/fresh-clone.yml` 全局安装版本与 `tools/lib/core/pin.mjs` 同源一致的守卫，防止下次升 pin 再次漏改。

## 已修判定

- `.github/workflows/fresh-clone.yml:106` 指向 `@deepseek-ai/dsh@0.2.2-rc.5`；
- 对应 `BUG-577` 守卫在回退为 `0.2.1-rc.5` 时转红、对齐 `0.2.2-rc.5` 时转绿；
- `pnpm verify && pnpm test` 全绿。

## 修复证据

- 改动面：`.github/workflows/fresh-clone.yml`、`tests/repo/pack/pack-engines.spec.ts`
- 红：改前实跑 `pnpm exec vitest run tests/repo/pack/pack-engines.spec.ts` → `BUG-577` 失败（`expected '0.2.1-rc.5' to be '0.2.2-rc.5'`）
- 绿：改后复跑 `pnpm exec vitest run tests/repo/pack/pack-engines.spec.ts` → 3/3 PASS
- 提交：commit a425fe02
