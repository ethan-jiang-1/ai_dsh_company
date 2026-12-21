---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-849：`preset-required-config` 对全部 15 个 `export type Config` 包失明且漏扫顶层替换行与未登记 preset

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`BUG-831` 为 `preset-required-config.ts` 增加了 `extends` / `Omit<>` 接口解析与 `supportPresets` 扫描，但依然只解析 `export interface ...` 与 `export const Config`：
1. `vendor/dsh/docs/config-catalog.md` 中全部 **15 个**使用 `export type Config = <Alias>` 的包（包括每个 preset 必用的 `@deepseek-ai/dsh-agent-preset` 以及 `@deepseek-ai/dsh-experimental-browser-use-playwright-mcp`、`@deepseek-ai/dsh-bash-sandbox`、`@deepseek-ai/dsh-fs-sandbox`、`@deepseek-ai/dsh-mcp-client` 等）提取出的必填字段数均为 `0`——删掉 `ceo/agent.cordis.yml` 里 `@deepseek-ai/dsh-agent-preset` 的 `id` 或 `plugins` 仍报告 `PASS`；
2. `collectInsertRows` 跳过 `cordis.patch.yml` 的全部顶层替换行；
3. `targets` 遍历硬编码 `[...roles, ...supportPresets]`，漏扫目录中新增但未登记进数组或 `package.json` `dsh.bundle.patch` 的 preset 配置。

## 运行面
`tooling` / `checks`（`checks/gates/preset-required-config.ts` 对接 `vendor/dsh/docs/config-catalog.md`）。

## 复现
对照 `vendor/dsh/docs/config-catalog.md:140-153` 与 `checks/gates/preset-required-config.ts`（L43,55-117,130-141） 检查（可临时运行核对 15 个 `export type Config` 包）：
```sh
rg -n '^export type Config =' vendor/dsh/docs/config-catalog.md
pnpm verify --only preset-required-config
```
`vendor/dsh/docs/config-catalog.md` 内有 15 处 `export type Config = ...`（如 `@deepseek-ai/dsh-agent-preset` 的 `export type Config = PresetDefinition`），而 `preset-required-config.ts` 的 `ifaceRe` 仅匹配 `export interface`，且 `defaultedFieldsFromSource` 仅匹配 `export const Config`（漏掉 `static Config = z.object(...)`），故对这 15 个包均零检出（注：该模块仅导出 `run`，未导出解析辅助函数）。

## 根因与证据
- `checks/gates/preset-required-config.ts:43`：`defaultedFieldsFromSource` 仅匹配 `export const Config`，漏 `static Config: z<Config> = z.object(...)`（对照 `vendor/dsh/packages/preset/agent-preset/src/index.ts:16-23`）。
- `checks/gates/preset-required-config.ts:55-117`：`ifaceRe` 只解析 `export interface`；`collect('Config')` 遇 `export type Config = PresetDefinition` 返回空数组并 `continue`；`collectInsertRows` 跳过顶层替换行。
- `checks/gates/preset-required-config.ts:130-141`：`targets` 硬编码 `[...roles, ...supportPresets]`，未动态扫描 `presets/*/agent.cordis.yml` 与 `dsh.bundle.patch`。
- `vendor/dsh/docs/config-catalog.md:140-153`：明确声明 `@deepseek-ai/dsh-agent-preset` 为 `export type Config = PresetDefinition`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#10`（`cordis.yml` / preset 配置组合）与 `#12`（门禁契约失明）。
- 同类排查：直接绕过 `BUG-831`（`967ded40`）；同期 `preset-row-deps.ts`（L79,112-125,159） 也漏了顶层替换行与非 `@deepseek-ai/` 包，可在 `checks/` 批次一并复核。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：扩展 `preset-required-config.ts` 支持 `export type Config = <Alias>` 解析（或直接复用 `vendor/dsh` 真实导出的 schema/`static Config` 校验），补 `static Config` 默认值提取、扫描 `cordis.patch.yml` 顶层替换行，并改为动态发现 `packages/company-pack/presets/*/agent.cordis.yml`。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（缺失必填 `id`/`plugins` 等致命配置漏洞可穿透门禁直达启动崩坏）。

## 已修判定
- 故意删掉 `agent.cordis.yml` 中 `@deepseek-ai/dsh-agent-preset` 的 `id` 或 `plugins`、`playwright-mcp` 必填键，或破坏顶层替换行配置，`preset-required-config` 必转红；
- 新增未登记到硬编码数组的 preset 目录同样会被门禁扫描覆盖。

## 修复证据

- 改动面：`checks/gates/preset-required-config.ts`
- 红：删除本轮修复/回归断言时，`pnpm test:checks tests/checks/gates-negative.test.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test:checks tests/checks/gates-negative.test.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
