# Agent Note: 培养主任务的工作/目标优先单入口（第一切片）

Status: implemented
Archived: 2026-11-30

> （用户 2026-10-30「继续」；上游卡于同日结案）
> 上游 = [_backlog/_archive/settled_issues/2026-10-30-cultivation-case-entry.md](../../../_backlog/_archive/settled_issues/2026-10-30-cultivation-case-entry.md)
> 前决定：[培养主线与证据](2026-10-30-cultivation-work-improvement-traceability.md)、[培养入口收口](2026-10-30-cultivation-entry-followup.md)、[培养主视图](2026-10-28-cultivation-main-view.md)。这些决定继续有效；本 Note 只把主任务第一步从「选记录类型」换成「先说工作」。

> **同日部分取代**：本文取代 [entry-followup](2026-10-30-cultivation-entry-followup.md) §决定 1–2
> （目标角色不预选/入口文案）；其 #3–#6 继续有效。

## 决定

1. **去掉纠正/建议二选一。** 创作面是一个单表单：`这次什么工作 / 想改善什么`（多行）→ `期望它怎么做（一句话）` → 目标角色 pills（默认当前角色，改点别的角色即变建议，界面明说纠正/建议两种归属）→ 可选做法与证据 → 可选参考背景 → 提交前预览。`correct`/`suggest` 由目标角色是否等于当前角色推导——人先说工作，类型是推导结果不是选择题。
2. **记录加可选 `work` 字段**（单行化、上限 2,000 字符，`WORK_TEXT_LIMIT`）。命令加 `--work=<URI 编码>`；有 `work` 或背景时空正文放行，`methodSkillText` 仍用 `body`（空则回落期望句）——方法层不吞工作事实。旧记录无 `work` 照常读，不猜。
3. **提交前实时预览**：目标角色（建议带「（建议）」后缀）/ 这次工作（缺失标「未记录」）/ 下次希望 / 补充做法 / 背景；随输入更新，不落盘。
4. **`work` 进三个视图**：待处理行、已采纳方法卡、我提交的行显示「这次工作：…」；没有就不显示，不冒充。
5. 边界不变：数据模型只是加一个可选 frontmatter 字段（仍 schema: 1 读法）；`/cultivation` 命令语法向后兼容（无 flag = 旧路径逐字不变）；角色闸、AI 起草边界、方法层合同均未动。

## 备选方案

- **保留两个入口按钮**：败于让人先学内部分类再描述工作；与原型 A「先说工作」冲突。
- **把工作事实写进 `body`/期望句**：败于方法层会把它当做法部署、期望句被拉长；独立字段才能在面板显示且不污染方法。
- **自然语言解析成结构**（AI 起草的一种）：仍受「放 v2」约束，不在本切片。
- **多步向导**：一步表单 + 预览已达到「先说工作、看清再交」，向导徒增点击。

## 后果

- 提交线变长（`--work=` URI 编码），`command/run` 日志里 work 是编码串——可读性靠记录 frontmatter 的明文 `work:` 字段，不靠命令日志。
- 预览是纯客户端渲染；它不改变「host 原话回执」的成功/失败口径。
- 主任务的其余部分（对话式梳理、候选草稿、多段背景、真人走查）仍不在本切片；AI 起草 v2 维持独立决定。

## 验证

- 红：① 单表单实现前，`tests/client/cultivation/cultivation-board-actions.spec.ts` 的创作面用例点「给别的角色提建议」按钮失败（按钮已不存在）；② host 旧错误文案断言红（`正文不能为空（:: 之后写做法与证据）。` → 新文案含「或至少写清这次工作」）；③ 组件曾把空 work 传成「填了但为空」触发必填误拦——compose-context 四例红，改为 `空串 = 未填` 后绿。
- 绿：`pnpm test`：118 files / 1021 tests PASS（含新增：`--work=` 落字段/空值/坏编码/超限拒、单表单提交带 `--work=`、只写工作+期望可提交、预览随输入与目标角色更新、目标角色默认当前角色/点 CFO 变建议）。
- `pnpm typecheck`：exit 0。`pnpm verify`：ALL PASS（2 门无对象 SKIP）。
- 真浏览器 `node cultivation-gui-probe --isolated`（先 `tsc -b` + `tsdown`，mtime 守卫拒旧 lib）：ALL PASS——⑤a 单表单填工作+期望+做法提交，记录带 `work: 收口时漏了未决项…` 且 `status: open`；⑤b 默认显纠正说明、点 CFO 变建议说明、成品背景照常落 `contexts` + `targetRole: cfo`；⑤c 隔离 home 不伪造会话来源；其余采纳落方法层、验证依据/历史、命令日志配对、角色闸拒绝、打开原文、零挂载失败全绿。另跑 `node checks/lanes/ui-scene.entry.mjs --isolated`：全部公司页签加载、浏览器错误环零命中。
- E2E（2026-10-30 用户「先 E2E 再真人测试」指示后新增资产）：`probes/browser-visual/cultivation-main-e2e-probe.mjs`——主视图全程含**真模型**：dev home 既有公司盘会话进第三 tab，主视图挂载/独立培养会话建立/composer 隐藏、单表单 work 全链路、纠正→建议切换、治理回路（待我决定/采纳落方法层/验证两条/失败不撤回）、右栏真模型回复渲染、分隔条拖宽持久化——7/7 ALL PASS。探针侧调出的三个坑都不是产品缺陷：空白新会话不渲染 conversation tabs（改走既有会话）、自动带背景会把正文标签翻成「做法（可选）」（改按 textarea 序号定位）、「待我决定」合同位置在我提交的区（修断言位置）。跑法：`source run/env.sh && node probes/browser-visual/cultivation-main-e2e-probe.mjs`（真模型 2 次短调用；自写记录带 `mainE2E：` 前缀并自清理）。
- 诚实边界：主任务仍是「一个表单」，不是对话式案例工坊；工作事实靠人手填，没有从会话自动提炼；真人新手走查未执行。
