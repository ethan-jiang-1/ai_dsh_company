---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-697：公司角色可写 `.dsh-company/startup.json` 把外置 wiki 指针指向盘外目录或另一块公司盘根，围栏把它加入只读白名单并放行其 `.dsh-company/` 全树

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

角色用 `write`/`edit` 改写 `<workspace>/.dsh-company/startup.json` 的 `wiki` 字段（数据模型标注该文件由人经 `/company-settings` 写），`workspace-fence` 下一次解析时把该路径加入 `allowedRoots`：

- 指向任意含 `index.md` 的盘外目录 → 该目录全部文件可读；
- 指向**另一块公司盘的根**（路径本身不含 `.dsh-company` 段）→ 其 `<other>/.dsh-company/kb/company.md`、deliverables、cultivation 等全树可读；`hasCompanySegment` 只检查 wiki root，不检查目标；
- 同一份 startup.json 还会改变该会话的 `startup.json` 注入段（产品类型/交付模式等）。

## 运行面

host/fs（`workspace-fence.ts` 的 `wikiRootFor`）+ host/startup（`readStartupSettings`/`checkWikiPointer`）+ workspace 文件写。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/wiki-self-widen-probe.ts
```

关键输出：

```text
fence write startup.json: { kind: 'allow' }
wiki pointer read back: /var/.../outside-secrets
checkWikiPointer: { ok: true, location: 'outside' }
fence read outside via wiki root: { kind: 'allow' }
```

跨公司盘根（`anchor-hunt` 独立实测）：写指针前读另一盘 `.dsh-company/kb/company.md` 为 deny，写后为 allow；证据 `runtime/tmp/e2e-2026-12-14/anchor-hunt/README.md` 的 [B] 段。

## 根因与证据

1. `workspace-fence.ts:100-125` 的 `wikiRootFor` 从 `readStartupSettings(cwd)` 取 `wiki`，只过 `checkWikiPointer`（目录 + index.md）、`!hasCompanySegment(resolved)`、`!isInside(resolved,cwd)`、`acceptableWhitelistRoot`；没有“人写”来源校验。
2. `hasCompanySegment` 只看 wiki root 字符串，不能阻止 root 下的 `.dsh-company/`（另一块公司盘根是最直接的绕过）。
3. `startup.json` 在 workspace 内，围栏 mutating 工具允许写；`docs/contracts/data-model.md:20` 标注该文件由人 `/company-settings` 写。

## 失败类与同类排查

- **失败类**：#6 安全边界（读白名单由模型可写配置解除）；#10 多工作区隔离。
- **同类排查**：`AGENTS.md`（BUG-695）、`overrides/AGENTS.md`（BUG-696）、`deliverables-index.json`（BUG-698）、`startup-options.json`（派生，P2）、`bundle.json`（契约允许模型写，停写自伤）。

## 修复方案与范围

- **改动面**：`workspace-fence.ts` + `workspace-fence-rules.ts`（或 host guard）：公司角色对 `.dsh-company/startup.json` 的写/改/apply_patch deny；或 `wikiRootFor` 只接受由人命令写入的指针（加来源标记/审批），并对 `wiki` root 及其目标检查“不得是任何 `.dsh-company` 所属盘”。
- **不改面**：人经 `/company-settings set wiki ...` 的合法外置 wiki 保持；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 读围栏自放宽且可跨公司盘读，需用户拍板授权面。

## 已修判定

- 公司角色直接写 `startup.json` 的 `wiki` 不再改变围栏白名单；人命令设置的合法 wiki 仍可读；指向另一公司盘根时读取其 `.dsh-company/` 被拒。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/workspace-fence.ts`
- 红：删掉 startup.json 写拒绝或跨盘 .dsh-company 读拒绝 → wiki 放宽/跨盘读断言红 → `pnpm test tests/host/fs/workspace-fence.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/fs/workspace-fence.spec.ts` 全绿
- 提交：commit b42f133e
