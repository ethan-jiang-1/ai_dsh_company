---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-703：一次 `present` 多文件时闸门只用 slug 去重：同 slug 的第二份（红）交付物从不校验，clean 先/red 后即 allow

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

一次 `present({files:[...]})` 含两个不同公司盘/嵌套盘的同 slug 交付物时：

- 单份 red（外盘）→ deny；单份 clean（内盘）→ allow；
- `[clean(内), red(外)]` → **allow**（red 从未被校验）；反序 → deny。

## 运行面

host/commands（`prd-gate.ts` 的 `seen`/多文件循环）。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/deliverables-hunt/g2-gate-event.ts
```

关键输出：

```text
C1-c clean(内) 先 + red(外) 后 : allow   ← 应为 deny
C1-e 两个独立公司盘 clean 先 red 后 : allow ← 应为 deny
```

## 根因与证据

1. `prd-gate.ts:259-260` 的 `seen` 键 = `target.slug`，不含 `companyRoot`/规范化路径；同一 slug 的第二个 target 被视为已检查。
2. `:...` 的循环在第一份通过后继续，但 `seen` 短路第二份。
3. 次盘/嵌套盘是产品支持的多工作区（BUG-444/474）；不同盘的 `.dsh-company` 可以同名 slug。

## 失败类与同类排查

- **失败类**：#13 闸门去重键不唯一；#10 多工作区。
- **同类排查**：`/deliverables audit` 的 target workspace 解析；`presented` 账本的 key（workspace+path）。

## 修复方案与范围

- **改动面**：`prd-gate.ts`：`seen` 键改为 `companyRoot + '\0' + slug` 或规范化绝对路径；每个 target 都跑校验。
- **不改面**：单文件正常路径；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 交付闸门可被多文件顺序绕过。

## 已修判定

- `[clean, red]` 与 `[red, clean]` 均 deny；同 slug 不同盘各自校验；同盘重复仍只报一次。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/prd-gate.ts`
- 红：把 seen 键退回 slug → 跨盘同 slug 第二份漏检断言红 → `pnpm test tests/host/commands/prd-gate.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/commands/prd-gate.spec.ts` 全绿
- 提交：commit 24cb162b
