# Agent Note: 外置 wiki 根降为 file-only，禁止目录搜索

Status: implemented

> Owns: `packages/company-pack/src/host/fs/workspace-fence-rules.ts#FenceInput`
> Pin: `tests/host/fs/workspace-fence-rules.spec.ts`
> Supersedes: 部分 `notes/implemented/architecture/2026-12-01-workspace-read-fence.md`

## 问题

外置 wiki 根是用户可配置的盘外只读根。围栏只检查传入的 path：若 wiki 指向另一工作区根，
`glob` 的 path 本身不含 `.dsh-company` 就放行，而 DSH `glob` 使用 `--hidden --no-ignore`，
可枚举该根下 `.dsh-company` 的隐藏文件名。直接 `read` 仍会被 `.dsh-company` 段判据拒绝，
但文件名本身已是跨公司盘信息，违背“wiki 只读知识区”的边界。

## 决定

`FenceInput` 增加 `fileOnlyRoots`；`workspace-fence` 把当前会话解析出的外置 wiki 根传给它。
对 `glob` / `grep`，若目标路径或词法目标位于该根内，或目标路径是该根的祖先（可能遍历到它），
一律 deny；逐文件 `read` / `read_image` 仍按原白名单放行。pack `content/`、`presets/`、方法层和
附件根的目录搜索不变；若 wiki 根嵌在其中，按其祖先的目录搜索会保守拒绝（是 fail-closed 副作用）。
角色可见的 startup prompt、共享 `consulting-the-knowledge-map` skill 与 wiki 模板同步改为
“外部 wiki 只读 index.md + 具体页，不 glob/grep”，避免指引调用必被拒的工具。
本轮同步收紧 30 天 circuit-breaker 上限，见
[30 天 circuit-breaker 上限收紧到实测基线](../process/2026-12-27-recurrence-cap-at-measured-baseline.md)。

## 备选方案

- **对 glob 结果做后过滤**：要理解 spill、grep 命中与多个消费面，且结果已经产生；不如在目录入口
  直接拒绝，否决。
- **禁止所有白名单根的 glob/grep**：会误伤 pack 内容与方法层的正常检索；否决。
- **只加提示词**：模型看不到 root 下隐藏的 `.dsh-company`，且围栏是同步单调门；文字不能替代执行器
  过滤，否决。

## 后果

- **付出**：外置 wiki 只能逐文件 `read`，不能对整个 wiki 做 `glob`/`grep`；需要目录级发现时先读
  wiki 的 `index.md` 或让用户给出路径。
- **买到**：wiki 指向另一工作区根时，也不会泄漏 `.dsh-company` 的隐藏路径名；direct read 的
  `.dsh-company` 正文拒绝保持不变。

## 验证

- 钉住它的检查：`tests/host/fs/workspace-fence-rules.spec.ts` 的 `fileOnlyRoots` 用例 +
  `tests/host/fs/workspace-fence.spec.ts` 的外置 wiki 接线用例 +
  `tests/host/startup/startup-prompt.spec.ts` / `tests/presets/wiki-skill.spec.ts` /
  `tests/content/wiki-template.spec.ts` 的外部 wiki 指引断言。
- 红长什么样：删掉 `fileOnlyRoots` 分支或接线不传 wikiRoot，`glob` / `grep` 的 deny 断言即红。
