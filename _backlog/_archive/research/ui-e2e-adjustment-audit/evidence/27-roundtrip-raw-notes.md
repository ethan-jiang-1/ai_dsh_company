---
topic: ui-e2e-adjustment-audit
intent: 保留读—改—写 roundtrip 的 diff 与原始操作记录
---

# 读—改—写 roundtrip 现场原话（第一轮）

来源：本题目录 `2026-12-31-ui-e2e-walkthrough.md` 第 4 节的 UI 实跑；每条均有备份并还原。

## C7 红线单行保存的 diff

```diff
-- **毛利底线**：项目毛利 < **30%** → CFO 不签字；需 CFO + CEO 双签（走 `request_signoff`）。
+- **毛利底线**：项目毛利 < 30% → CFO 不签字；需 CFO + CEO 双签（走 `request_signoff`）。
```

过程：编辑框初值 `项目毛利 < 30% → …`（30% 的 `**` 不在网络输入里），先改 31% 保存成功并 reload，随后用初值文本改回 30% 保存；文件只剩粗俗段落标签的 `**毛利底线**` 粗体，里面数字的 `**` 消失。
**这不是一次 UI 断言**：`diff -q` 备份与最终文件不同；从 runtime 备份复写后 `diff -q` 才一致。

## C9 清空时区

1. 编辑公司档案填：公司名称 `测试公司`、时区 `Asia/Shanghai` → `保存并启用真实公司` → 文件出现 `时区: Asia/Shanghai`。
2. 再点编辑，把时区输入清空 → `保存修改` → `success`；文件仍为 `时区: Asia/Shanghai`，reload 后卡片的 `时区 · Asia/Shanghai · 品牌展示名 · DSH 梦之队` 还在。
3. 代码：`submitCompanyEdit` 对空串不发 patch 字段（没有显式 clear 语义）。公司名称是必填，所以这个分支只在「非必填的身份字段」上暴露。
