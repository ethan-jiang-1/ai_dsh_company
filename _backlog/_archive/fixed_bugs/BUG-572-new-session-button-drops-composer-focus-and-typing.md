---
status: 调查中
severity: P1
opened: 2026-12-05
---
# BUG-572：点「新会话」后输入框不获焦，随后键入被静默丢弃

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：调查中
>
> 运行面：**vendor**（DSH `ui-workspace` 的新会话按钮 + composer 焦点策略）；公司包未接管该按钮。

## 症状

1. 已在一个空白会话（composer 自动获焦）时，再点一次左侧「新会话」（`button.CeZkvG_newSession`）：由于已有空白会话，视图不发生跳转；`document.activeElement` 停在按钮上。
2. 用户随后直接键入（期望“新会话可以开始打字”）：编辑器 `innerText` 仍为空，页面正文里也找不到字符；无 Toast、无报错。实测输入 12 个字符全部丢失。
3. 对照：从“有消息的会话”点「新会话」、或从侧栏点会话行后，composer 都会获焦且键入正常。

## 运行面

`vendor`：DSH 客户端新会话按钮（`CeZkvG_newSession`）与 composer 焦点策略；不是 BUG-550（命令 dock 插入）或 BUG-554（空白会话命令回执）。

## 复现

```text
1. 1440×900，冷启动选 company-workspace，停在空白会话（composer 已自动聚焦）。
2. 再点一次左侧「新会话」按钮；等 3s。
3. 直接键入 `KB-FOCUS-TEST`。
   实测：activeElement=BUTTON[新建会话]；editor.innerText 仍为 ""；页面正文无该字符串。
```

截图：`runtime/uxprobe/shots/composer-004-focus-new-session2.png`、`runtime/uxprobe/shots/trunk-001-focus-new-session.png`。

## 根因与证据

- 空白会话场景下，新会话按钮成为 no-op（复用现有空白会话），焦点留在按钮；composer 不重新聚焦。
- 实测前后会话 id 相同（`dsh.sessions.current` 未变），`activeElement` 为 `BUTTON.CeZkvG_newSession`；`editorText` 为空。
- 从“有消息会话”点同一按钮时，新会话路由生效，composer 获得焦点（对照通过）。
- 与 BUG-550（dock 插入后焦点）不是同一调用点；与 BUG-567（HQ 场景覆盖草稿）也不同。

## 失败类与同类排查

- 失败类：no-op 操作后的焦点归还缺失（用户以为已在可输入状态）。
- 同类：⌥⌘N 在空白会话下同样可能不聚焦（未单独验证）；其他“新建/复用”类按钮（工作区 +、工坊启动）应同查。
- 未覆盖轴：触屏/外接键盘；Cmd+N 与按钮的差异。

## 修复方案与范围

- **上游提案**：新会话按钮的 handler 在“复用现有空白会话”分支里调用 composer focus（`conversation.input.for(...).focus()`）；或在按钮点击后无条件把焦点还给当前 composer。
- 包内可在公司会话的 composer 挂载时兜底监听 click？不推荐劫持原生按钮；记录上游即可。
- 不改 `vendor/dsh/` 任何字节。

## 已修判定

在空白会话点「新会话」后直接键入，字符进入 composer；焦点不会停在按钮上；`activeElement` 为编辑器。
