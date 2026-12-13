---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-714：`present` 闸门的 deny 回执中英混排且回显主机绝对路径（en 见中文、zh 见英文）

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

`prd-gate` 的 `deny` reason 没有语言通道，且部分分支直接拼绝对路径：

- zh 界面坏 numbering：`交付前 PRD 校验无法开始：demo 的 meta 的 \`numbering: bogus\` 不在词表（只认 identity）。...`
- zh 界面缺 `meta.md`：`Pre-present check failed (demo2): drafts/mrd.md and drafts/prd.md both exist but root deliverables/demo2/meta.md is missing.`（英文）
- symlink 交付目录：`... 拒绝：/var/folders/.../workspace/.dsh-company/deliverables/escape。`（主机绝对路径）

## 运行面

host/commands（`prd-gate.ts` 的 `present` pre-execute deny 分支）+ `index.ts` 装配。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/i18n-hunt/m5-gate-language.ts
```

关键输出：坏 numbering / 缺 root meta / symlink 三条 deny reason 分别 contains-CJK=true、contains-English=true、contains absolute `/var/folders/...`。

## 根因与证据

1. `prd-gate.ts:209-210,246-249,319-323,392-395` 等分支硬编码中文；`:271,281,312-316` 等硬编码英文；全文 `language` 出现 0 次，装配点 `index.ts:233` 只传 `contentDir`。
2. symlink 分支把 `escape` 的绝对路径拼进 reason（`:392-395`），与 2026-12-09 路径回执政策（BUG-647/657/661）冲突。
3. `tests/host/commands/prd-gate.spec.ts:86` 把中文串钉住，门禁锁的是缺陷。

## 失败类与同类排查

- **失败类**：#5 模型可见文本；#8 主机路径泄漏。
- **同类排查**：`delivery-command`/`req-command` 已按语言；`prd-command` 还有绝对路径回显（P2）；`signoff-tool` 有语言重注册范例。

## 修复方案与范围

- **改动面**：`prd-gate.ts`：注入 `language`，所有 deny reason 用 `text(zh,en)`；路径只给 `.dsh-company/...` 相对串；`index.ts` 同步传 `language`；更新 spec 断言。
- **不改面**：判据本身；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 用户可见混合语言 + 主机路径泄漏。

## 已修判定

- en 界面所有 present deny reason 全英文、zh 全中文；任何 deny 不含 `/var/...` 等主机前缀；判据不变。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/prd-gate.ts`
- 红：让 deny reason 绕过 text() → en 含中文/回显绝对路径断言红 → `pnpm test tests/host/commands/prd-gate.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/commands/prd-gate.spec.ts` 全绿
- 提交：commit 6ed9fa81
