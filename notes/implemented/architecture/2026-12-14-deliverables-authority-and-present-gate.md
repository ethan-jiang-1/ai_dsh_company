# Agent Note: 交付闸门以「声明即校验」为准，人工否决与面背书按目录域生效

Status: implemented

> Owns: `packages/company-pack/src/host/commands/prd-gate.ts#gateToolCall`
> Pin: `tests/host/commands/prd-gate.spec.ts`
> Supersedes: 无

> （2026-12-14）

## 问题

present 前置闸门与 presented 账本在四类边界上各自漏判（BUG-702/703/704/707）：

1. 声明了 `numbering:` 的动议，`drafts/` 为空（或 mrd/prd 错放在交付目录根）时闸门整道 skip，
   而同盘 `/prd check`、`/req check` 报缺文档——用户看到 present 成功、操作员命令说不合格；
2. 一次 present 多个文件只用 `slug` 去重：同 slug 的第二份（红）从未校验，clean 先/red 后即放行；
3. 人工 `/deliverables audit … false` 的否决被模型再 present 一次翻回 true（`paths[rel]` 被覆盖）；
4. `presentedOf` 在 path 未命中时按 meta `slug` 回退 true：呈递同 slug 的新目录（decoy）会给从未
   呈递的真成品盖章。

## 决定

1. **声明即校验**：meta 存在且 `numbering` 合法时，`drafts/mrd.md`/`drafts/prd.md` 缺失且交付目录根
   有同名文件 → deny 错位；空 drafts 也走 `/req` 的同一解析（`checkReq`），不再用
   `reqDocs.length > 0` 跳过。只有「meta 缺失」或「meta 无 numbering」的旧动议才整道只读豁免。
2. **去重键 = 盘根 + slug**：同盘重复仍只报一次；不同公司盘/归档根的同 slug 各自校验。
3. **人工否决粘滞**：`mergePresented` 只把「未记录」写成 true，不覆盖既有 false；`presentedOf`
   在 `paths=true` 与 `dirVeto=false` 冲突时取 false。只有人再跑 audit true 才能改。
4. **true 背书按目录域**：`presentedOf` 不再用 meta `slug` 的 true 回退，只保留目录名派生 slug
   （`dirSlugs`）的延续（归档搬家时目录名稳定）；`false` 仍按精确 path / `dirVeto`。

## 备选方案

- **给旧动议加更宽的豁免（按目录年龄/无 final 等）**：豁免条件越宽，闸门越容易被绕过；保留
  「meta/numbering 缺失」这一条可解释的旧交付只读通道即可，否。
- **去重键用规范化绝对路径**：同盘重复会按每个文件各报一次，改变既有「同盘只报一次」的可读性；
  盘根+slug 已能区分跨盘同 slug，否。
- **让 `audit false` 可被 present 覆盖但记 warn**：人工否决是操作员的权威，模型事件不能推翻人，
  否。
- **彻底删掉 `slugs` 字段**：旧账本迁移与导出仍读它；保留字段但不再作为 true 的依据，否。

## 后果

- 买到：present 与操作员命令同判据；跨盘同 slug 不再漏检；人工否决不可被模型抹平；slug 背书不
  跨目录泄漏。
- 付出：升级前只写过 `slugs`（没有精确 path）的旧账本条目，在目录改名/新 slug 场景可能显示为
  未呈递；`/deliverables audit` 可重建。声明 numbering 但 drafts 为空的动议现在会被 present 拒绝，
  需要先按 drafts/ 归位。
- 未覆盖：`meta.md` 的归属（谁写 meta）不在本决定；未知 `drafts/*.md` 的 owner 仍放行（另一张卡）。

## 验证

- 钉住它的检查：`tests/host/commands/prd-gate.spec.ts`（空 drafts deny、根目录错位 deny、跨盘同 slug
  各自校验、旧动议仍豁免）· `tests/host/ledger/catalog.spec.ts`（false 粘滞、true+veto 冲突取 false、
  decoy slug 不给 victim 盖章）· `tests/host/logging/host-observability.spec.ts`（allow 分支仍可观测）。
- 红形态：恢复 `reqDocs.length > 0` 跳过、把 seen 退回 slug、让 mergePresented 翻 true、或恢复
  `slugs[slug] === true` 回退，对应 spec 即红。
