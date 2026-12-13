---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-702：交付目录缺 `drafts/*.md` 时 `present` 前置闸门整道校验被跳过（allow），与同盘 `/prd check`、`/req check` 的 error 相反

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

一个声明了 `numbering:` 的动议，把 `mrd.md`/`prd.md`/`final.md` 放在交付目录根（未放 `drafts/`），或 `drafts/` 为空时：

- `present` 前置闸门：**allow**（不跑 PRD/REQ 校验）；
- 同盘 `/prd check demo`：**error 缺 MRD**；`/req check demo`：**error 缺需求文档**。

用户看到的是“present 成功”，而操作员命令说同一交付物不合格。

## 运行面

host/commands（`prd-gate.ts` 的 `present` pre-execute）+ `/prd`/`/req` 命令。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/deliverables-hunt/g3-parity-matrix.ts
```

关键输出：

```text
（mrd/prd 错放在交付目录根，drafts/ 空）
present 闸门 : allow
/prd check   : error 缺 MRD
/req check   : error 缺需求文档
```

## 根因与证据

1. `prd-gate.ts:333` 只在 `mrd` 与 `prd` 都是可读 text 时才跑 PRD；`:366` 只在 `reqDocs.length > 0` 时跑 req；空 drafts 使两者都跳过。
2. `:265-273` 的错位检查只查 `drafts/meta.md`，没有把“mrd/prd 放在交付目录根”判为错位。
3. 单测 `tests/host/commands/prd-gate.spec.ts` 把“无 drafts 放行”钉成旧动议豁免；但这里 `meta.md` 声明了 `numbering: identity`，不应走旧动议豁免。

## 失败类与同类排查

- **失败类**：#13 交付闸门与操作员命令判据不一致；#10 豁免条件过宽。
- **同类排查**：`/delivery check`/`/req check` 的“旧动议只读豁免”同样以 meta/numbering 为触发；BUG-444/474 次盘同名。

## 修复方案与范围

- **改动面**：`prd-gate.ts`：声明 numbering 时，drafts 缺失/mrd/prd 错位必须 deny（复用 `/prd`/`/req` 的同一解析）；只有无 numbering 且无 meta 的旧动议才豁免。
- **不改面**：旧动议只读豁免；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 交付闸门跳过，PRD/需求可零文档落地。

## 已修判定

- 声明 numbering 的动议在 drafts 缺失或文档错位时 `present` 被 deny，错误与 `/prd`/`/req` 同源；旧动议仍豁免。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/prd-gate.ts`
- 红：恢复 reqDocs.length>0 跳过与只查 drafts/meta.md → 空 drafts/根目录错位断言红 → `pnpm test tests/host/commands/prd-gate.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/commands/prd-gate.spec.ts` 全绿
- 提交：commit 24cb162b
