# Agent Note: 补齐 cfo / coo / vp-sales 的默认 productized 交付模式方法

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/presets/cfo/skills/productized-economics/SKILL.md`
> Pin: `tests/presets/two-axis-applicability.spec.ts`
> Supersedes: 无

## 问题

`productized` 是出厂默认 deliveryMode，但 cfo / coo / vp-sales 三个经营角色在默认模式下被 persona 与 workflow 明确指令 **fail-closed**（缺对应方法），重过程仪式却在默认业务形态上无方法可用。

## 决定

新增三个方法并接线：`cfo/productized-economics`（订阅/席位/许可 unit economics、毛利线双签）、`coo/productized-ops`（activation/onboarding、support tier、capacity、service metrics、productized acceptance）、`vp-sales/productized-pricing`（tiers/seat/usage add-on/annual prepay、折扣线双签）。三份 persona 的 delivery-mode 分派、三份 workflow 的 dispatch、6 份旧方法/新边界句（project-economics、managed-service-economics、ops-feasibility、managed-service-ops、pricing、managed-service-pricing）改为指向新方法；`tests/presets/two-axis-applicability.spec.ts` 的 2×3 真值表补 productized 三行；`tests/presets/delivery-mode-coverage.spec.ts` 把默认 `productized` 纳入已声明模式；`checks/gates/method-contract.ts` 允许声明默认 `productized`（它不建 delivery-modes 包，delivery-mode-coverage 钉住）；`pnpm gen:catalog -- --write` 刷新 package catalog。

## 备选方案

- **建 `content/delivery-modes/productized/` 包**：与「productized 是默认，不建包」的既有约定（test 钉住）冲突；不选。
- **只在 persona 里写「productized 有方法」而不写 SKILL**：无常驻方法正文；仍 fail-closed 去猜；不选。
- **不动 gate**：method-contract 把 productized 判成不存在的 mode → 红；改为允许默认 mode 而非改约定。

## 后果

- **买到**：三个经营角色在默认交付模式有可加载方法；2×3 真值表与 catalog 一致。
- **付出**：三个新 SKILL（~5–6 KB）；persona 与 workflow 文本变更（未做真模型活跑非劣效）。
- **未覆盖**：真模型活跑评分（`behavior-eval`）、replay system-prompt 快照刷新（未改判据但文本变了）。

## 验证

- `pnpm test tests/presets/`：两轴真值表或 delivery-mode coverage 缺 productized 方法时红。
- `pnpm verify`：`method-contract` 的 productized 方法契约或 `doc-budget` 越线时红。
- `source tools/dev/env.sh && ./node_modules/.bin/tsx checks/lanes/preset.entry.ts`：新增/改写的 preset 挂载失败时红。

相关：W2 [productized 三方法](2026-12-28-r2-w2-productized-methods.md) → W3 [flagship CEO 内容断言](2026-12-28-r2-w3-flagship-ceo-content-assertions.md)。
