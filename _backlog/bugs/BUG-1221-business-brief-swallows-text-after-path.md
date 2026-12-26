---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1221：formatBusinessBrief 把紧贴 .dsh-company 路径后的中文正文整段吞掉

> 严重级别：P1（用户内容丢失：复制的一键业务摘要正文被抹掉）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`formatBusinessBrief` 的 `bundlePathRe = /[^\s)]+/` 只看 PATH_STOP_CHARS 停；当路径后紧跟中文且无标点时（`…final.md后按此执行`），它会找到 token 末尾并一路删除后面的正文。实测 summary=`见 .dsh-company/deliverables/x/final.md后按此执行` → brief `pricing\n\n见`（「后按此执行」丢失）；带「，」时正常。

## 运行面

client 资源面板：`formatBusinessBrief`（一键复制业务摘要）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-resources/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-resources/brief-swallow.spec.ts --reporter=verbose
# summary=... final.md后按此执行 → brief 丢失「后按此执行」
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:269-275`：`bundlePathRe = /[^\s)]+/`，替换只按 `PATH_STOP_CHARS` 停，没有按 CJK / 非路径字符截断；无标点时 idx 走到 token 末尾 → 返回空并吞后文。

## 失败类与同类排查

失败类 1（字符串边界） / 9。同族：业务摘要 sanitize 系列。去重：无。

## 最低层下沉

client 纯函数。载体：`tests/client/ux/company-resources.spec.ts` 的 formatBusinessBrief 段。

## 修复方案与范围

路径 token 的匹配须限制在 ASCII 路径字符集（遇到 CJK 即停）；对无标点紧贴字样补用例。

## 已修判定

final.md后按此执行 → 保留「后按此执行」；带标点用例不回归。
