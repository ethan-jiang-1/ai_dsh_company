# Agent Note: W5 第二十四刀——workspace-fence-guard-edges.spec.ts 并回 workspace-fence.spec.ts

Status: implemented
Archived: 2026-12-29

> Owns: `tests/host/fs/workspace-fence.spec.ts#mountFence`
> Pin: `tests/host/fs/workspace-fence.spec.ts`
> Supersedes: 无

## 问题

最后一个 `*-edges` 补丁 spec（旧 workspace-fence-guard-edges spec，已删，275 行）与主 spec `workspace-fence.spec.ts` 同域，但两边顶层都有 `root`/`ws`/`other`/`content` 常量，直接拼会重复声明。

## 决定

把 guard-edges 全块用 `describe('workspace-fence guard edges（W5 并入主 spec）', () => { … })` 包起来（函数作用域内同名 `const` 自然遮蔽主 spec 的）；整块缩进 +2（该文件无模板字符串，安全）。删旧文件。合并后 48 个测试全过；补丁文件 **1→0**（`*-edge-paths`/`*-edges`/`*-regressions` 清空；余下的 `*-round*` 是 split 的 `company-hq-round3.spec.ts` 与属性测试/安全门禁 round2，不是补丁文件）。同步改 research forensics 里的旧路径（bare-path）。

## 备选方案

- **重命名冲突常量**（root→edgeRoot…）：要动大量属性字面量，极易误伤；作用域包装零改名。
- **不并**：目标未达。

## 后果

- **买到**：`*-edges`/`*-edge-paths`/`*-regressions` 补丁测试文件归零；workspace-fence 断言集中。
- **付出**：主 spec 末尾多 ~290 行包裹块；forensics 文档一处历史指针改写。
- **未覆盖**：`cultivation-copy.ts` 695 退役（W5 最后的实质项）。

## 验证

- `tests/host/fs/workspace-fence.spec.ts` 48 绿；full `pnpm test`、verify、lint、typecheck 全绿。
