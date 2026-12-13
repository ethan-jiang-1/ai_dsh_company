---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-673：英文模式下对当前角色点击「Note it for later」必因中文正则 `/自己/` 失配而报错失败

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 46c53393 核验零 blocker（判据 B 含 `en` 自角色路径）
>
> **留痕**：commit 46c53393

## 症状

在英文界面下（`locale: en`），当用户从助手消息下方动作栏点击「Cultivate <当前角色>」（例如 CEO 会话中的 `Cultivate CEO`，`data-company-assistant-action="cultivate"`）或从总部对当前会话本人角色打开「Set a quick rule」浮层（`InlineCoachingOverlay`）并点击次按钮 **Note it for later**（`[data-coaching-defer]`）希望存为待批记录时，提交**必失败**，浮层保持打开并报 host 错误：

`Use correct for your own role; suggest points at another role.`

中文界面下同一降级逻辑工作正常（可自动回落到 `/cultivation correct`）；英文界面下完全失效。

## 运行面

client × host 报错契约耦合（`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx` 与 `packages/company-pack/src/host/cultivation/cultivation.ts`）。

## 复现

在隔离 `company` profile（`cordis.patch.yml` 设为 `preference: en`）启动真 Chromium 观察窗（可执行复现：`pnpm test tests/client/ux/inline-coaching-overlay.spec.ts` 与 `source tools/dev/env.sh && tsx checks/lanes/ui-scene.entry.ts --isolated --lang en`），打开已完成的 CEO 根会话（含 `[data-company-assistant-action="cultivate"]` 按钮 `Cultivate CEO`），点击该按钮 → 填写 `[data-coaching-expectation]` → 点击 `[data-coaching-defer]`（`Note it for later`）。

实测输出（`task-201`，Chromium `en`）：

```text
[en] A1 message-under cultivate btn count=2 text="Cultivate CEO"
[en] A2 self-role defer via message button: modalOpen=1 err="Use correct for your own role; suggest points at another role."
```

## 根因与证据

1. **`handleDefer` 硬编码中文字符串正则匹配宿主报错**：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx:213-226` 在构建待批命令时始终先尝试 `suggestLine(role, ...)`，预期当目标角色等于当前会话角色 `face.role` 被 host 拒绝时降级为 `correctLine(...)`：
   - line 223：`if (primary.ok && !outcome.ok && /自己/.test(outcome.text))`
2. **Host 侧已双语化**：`packages/company-pack/src/host/cultivation/cultivation.ts:690-692` 按界面语言返回：
   - 中文：`给自己的角色用 correct；suggest 指向别的角色。`
   - 英文：`Use correct for your own role; suggest points at another role.`
3. 当 `lang === 'en'` 时，`outcome.text` 不包含 `'自己'`，line 223 条件为 `false`，客户端直接将本应内部降级吞掉的错误原文展示给用户，且不执行 `correctLine` 回落。

## 失败类与同类排查

- **失败类**：#9 client UI / #5 host↔client 错误协议脆弱依赖（用自然语言子串而非结构化条件或语义判定做分支，且未覆盖 `en` 路径）。
- **同类排查**：后续顺便核对 `inline-coaching-overlay.tsx` 与 `company-hq.tsx` 是否还有通过中文正则解析 host `outcome.text` 的分支（同批查 `t()` 调用与双语正则匹配）。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`（及对应 `tests/client/ux/inline-coaching-overlay.spec.ts`）。避免依赖中文子串 `/自己/` 判断自指向降级：要么在 client 获知当前会话角色（或先发 `correctLine` / 按结构化条件双语言判定，或提供结构化错误/由 `cultivationActions` 或 overlay 显式识别 `targetRole === sessionRole` 直接走 `correctLine`），确保中英文模式下对本人角色点击 `Note it for later` / `先记一笔` 均走 `correct` 成功入待批区。
- **不改面**：`vendor/dsh/` 零字节。
- **材料性判断**：破坏英文环境下核心「稍后定」交互路径，属 P1，建议在 `tests/client/ux/inline-coaching-overlay.spec.ts` 中加入英文宿主拒绝提示与本人角色 `defer` 用例（先红后绿）。

## 已修判定

- 在 `en` 与 `zh` 模式下，从消息下「Cultivate <Self> / 培养 <Self>」打开浮层并点击 `Note it for later / 先记一笔，回头再定`，均成功写入待批建议并关闭浮层（不再出现 `Use correct for your own role...` 报错）。
- `tests/client/ux/inline-coaching-overlay.spec.ts` 覆盖 `en` 自指向 `defer` 回落路径，修前红、修后绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`
- 红：`pnpm test tests/client/ux/inline-coaching-overlay.spec.ts`（`en` 下自角色 defer 只剩中文正则 `/自己/`，宿主英文拒绝文本不匹配 ⇒ 浮层停在 `Use correct for your own role; suggest points at another role.`）
- 绿：`pnpm test tests/client/ux/inline-coaching-overlay.spec.ts`（同一命令；`useSessions` 认出会话本人角色即直派 `correct`，读不到角色时按 `/自己|your own role/i` 双语降级，零 suggest 调用且浮层关闭）
- 提交：commit 46c53393
