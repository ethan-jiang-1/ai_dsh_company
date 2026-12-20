---
status: 已修
severity: P1
opened: 2026-12-20
---

# BUG-829：客户端 `request-signoff` 分隔符注入、子代理培养错投、归档正文截断与默认 preset 竞态

> 严重级别：P1（重要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审，0 blocker）
>
> **留痕**：Note [2026-12-20-client-duty-projection-and-hq-race-fixes.md](../../../notes/implemented/bug-fix/2026-12-20-client-duty-projection-and-hq-race-fixes.md)

## 症状
四处客户端交互与编解码缺陷（均为用户输入/正常路径静默出错）：
1. **`request-signoff` 的 `::` 与 `--slug=` 注入 + 反馈不可见**：在 HQ `cultivation` 页签发起签核请求时，若签字线含 `::` 或 `--slug=other-deal`，客户端直接拼装斜杠命令，宿主按第一个 `::` 切分导致 `deliverableSlug` 丢失或被劫持为 `other-deal`；且 `bucketFeedback` 仅渲染在 `overview` 页签，`cultivation` 页签内错误与成功提示全部不可见；
2. **`InlineCoachingOverlay` “先记一笔”把子代理培养错投给主角色**：在子代理 `child-cfo` 上点“先记一笔”时，误判 `isSelfRole = true` 发出不带 `targetRole` 的 `/cultivation correct`，但 `cultivationActions` 会路由到 `lead-ceo`，最终落成 `targetRole: 'ceo'` 却弹绿 toast “已记下给 CFO 的培养待定”；
3. **归档培养记录正文永久截断并误报 `unexpandedRecords`**：`useCultivationPanelData` 第一轮用 resolved `path` 读 `records-archive/` 摘要，第二轮却硬编码 `${RUN_BUNDLE_PATHS.records}/${id}.md` 读正文，导致已归档记录 100% ENOENT 截断并永久弹窗提示“请先归档”；
4. **`CuratedPresetSettingsController.makeDefault` 复用更新前 `this.loading`**：打开 Settings 立刻点 “Set Default” 时，`await this.load()` 合并到更新前在途的旧 `remote.list()` Promise，解析后读回旧 `defaultId` 把 UI 与空白会话回滚到旧默认 preset。

## 运行面
`client`（`company-hq.tsx`、`inline-coaching-overlay.tsx`、`cultivation-data.ts`、`picker-store.ts`）。

## 复现
HEAD `79963262` 动态实跑（`parseDeliverablesRequestSignoff` 分隔符/参数注入；其余三处为源码核对实证）：
```sh
node --import tsx/esm -e "
import { parseDeliverablesRequestSignoff } from './packages/company-pack/src/host/commands/deliverables-command.ts'
const t = z => z
console.log({
  inj1: parseDeliverablesRequestSignoff('request-signoff cfo Margin::Q4 --slug=beta-deal :: Approve', t),
  inj2: parseDeliverablesRequestSignoff('request-signoff cfo Check --slug=other-deal :: Approve', t),
})
"
```
实跑输出：
```text
{
  inj1: { ok: true, role: 'cfo', line: 'Margin', summary: 'Q4 --slug=beta-deal :: Approve' },
  inj2: { ok: true, role: 'cfo', line: 'Check', summary: 'Approve', deliverableSlug: 'other-deal' }
}
```

## 根因与证据
- `packages/company-pack/src/client/ux/company-hq.tsx:1497-1519`（无 `::`/`--slug=` 校验/拒绝）与 `:1759-1760`（`bucketFeedback` 仅在 `overview` 渲染，不在 `:2610-2652` `cultivation` 表单内渲染）；`deliverables-command.ts:65-106`。
- `packages/company-pack/src/client/ux/inline-coaching-overlay.tsx:143-147, 263-276` 与 `register-s1-ux.ts:195-208`、`cultivation.ts:787`：`isSelfRole` 拿子代理自身角色比较，命令却打给了 `leadOf(sessionId)`。
- `packages/company-pack/src/client/contract/cultivation-data.ts:325-372`：Loop 2 硬编码 `RUN_BUNDLE_PATHS.records` 而未用 Loop 1 已解析的 `path`。
- `packages/company-pack/src/client/preset-picker/picker-store.ts:278-283, 320-346`：`makeDefault` 在 `settings.update` 后直接 `await this.load()`，错误复用更新前尚未结算的 `this.loading`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#9`（client 交互/双投影）与 `#1`（命令参数编解码）。
- 同类排查：现有 `company-hq.spec.ts:4674, 4799` 自己切回 `overview` 才断言 `bucketFeedback`；`inline-coaching-overlay.spec.ts:421-468` 只点 submit 未点 defer；`cultivation-data.spec.ts:712-715` 的 mock 忽略了 `path` 参数；`curated-preset-picker.spec.ts:179-192` 未测 `load()` 与 `makeDefault()` 并发重叠。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：① `request-signoff` 禁止/校验 `line` 含 `::` 或 `--slug=`（或改用结构化参数），并在 `cultivation` 表单旁渲染 `bucketFeedback`；② `InlineCoachingOverlay` 判断 `isSelfRole` 应按实际执行命令的 `leadOf(sessionId)` 角色，或始终显式传 `targetRole`；③ `cultivation-data.ts` Loop 2 沿用 Loop 1 的 `path`；④ `makeDefault` 强制发起更新后的新读取（或带世代号作废旧 `loading`）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（静默错投培养/签核目标、已归档记录截断与默认角色回滚）。

## 已修判定
- 签字线含 `::` 或 `--slug=` 不再吞掉/劫持 `deliverableSlug`，且 `cultivation` 页签直接可见操作反馈；
- 子代理上点“先记一笔”落盘 `targetRole` 等于该子代理角色而非 `ceo`；
- 已归档记录按 `records-archive/` 读取完整正文且 `unexpandedRecords === 0`；
- `load()` 与 `makeDefault()` 重叠时 UI 与空白会话稳定落在新默认 preset；补齐四处 client 单测。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/charter-docs.ts`
- 改动面：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`
- 改动面：`packages/company-pack/src/client/contract/cultivation-data.ts`
- 改动面：`packages/company-pack/src/client/preset-picker/picker-store.ts`
- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：修复前 request-signoff 分隔符注入、子代理错投 ceo、归档正文被截断及默认 preset 加载竞态（对应 `pnpm test tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/preset-picker/curated-preset-picker.spec.ts tests/lib/company/charter-docs.spec.ts` 失败）。
- 绿：修复后 严格分隔符校验、feedback 提升至卡片区、leadOf 归属、按 path 读归档及 load 竞态保护后通过（同一 `pnpm test tests/client/ux/company-hq.spec.ts tests/client/ux/inline-coaching-overlay.spec.ts tests/client/preset-picker/curated-preset-picker.spec.ts tests/lib/company/charter-docs.spec.ts` 通过）。
- 提交：commit ddeaec6a458892c6773ff000296b8f7b8b1c2c65
