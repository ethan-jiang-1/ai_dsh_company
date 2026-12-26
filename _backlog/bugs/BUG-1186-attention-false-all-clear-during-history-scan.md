---
status: 修复就绪
severity: P1
opened: 2026-12-27
---

# BUG-1186：AttentionTab 历史扫描在途时先渲染「暂无待你拍板的事项」全清态

> 严重级别：P1（假绿：扫描未返回时先给全清结论，与它自己承诺的「涵盖本会话与同工作区其它会话」矛盾）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第二轮](../research/user-story-e2e-round2/README.md) C-19

## 症状

历史扫描（pageHistory）还没 resolve（deferred promise）时，AttentionTab 的「等你处理」显示「暂无待你拍板的事项（涵盖本会话与同工作区其它会话）。」——把「没有读到」当「没有」。scan resolve 之后正确出现那条 approval。这个空态会在每次 historyKey 变化（pulse revision bump）时重闪。

## 运行面

client UI：右栏 作战室 → 本案现场 → 等你处理（`AttentionTab`）的空态判定。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run runtime/tmp/hunt-ops-more.spec.ts --config runtime/tmp/hunt-ops-vitest.config.ts -t "page scan resolves" --reporter=verbose
# 1 passed，stdout：
# in-flight waiting text: 等你处理暂无待你拍板的事项（涵盖本会话与同工作区其它会话）。刚完成暂无近期交付通知。
```

## 根因与证据

- `packages/company-pack/src/client/tabs/AttentionTab.tsx:237-241`：effect 开头 `setHistory({ items: [], ... })`，边界对象无 loading 字段；
- `:277-284` 的 `boundaries` 只有 eventsTruncated/candidates/asksCapped/window/failed/streamError，没有 in-flight；
- 空态判据（`attention.emptyWaiting`）在这些都为 0 时落「暂无」。

## 失败类与同类排查

失败类 9（client UI）/ 判据假绿。同类：其它「加载中→空态」的客户端面板（`StateNote` 的 loading）。应引入 loading 让边界三态互相排斥。去重：无同族归档卡。

## 最低层下沉

最低层 = client Slot 级组件测试（deferred pageHistory）。载体：`tests/client/tabs/attention-tab*.spec.ts` 同级，无需浏览器。

## 修复方案与范围

`AttentionBoundaries` 增 `loading`（`kind` 或 boolean），在 scan 在途时渲染「正在扫描…」且**不**渲染全清空态；失败时已有 failed 分支。补在途 → 有结果的组件 spec。

## 已修判定

deferred pageHistory 未 resolve 时，DOM 不含「暂无待你拍板的事项」；resolve 后出现目标 approval。
