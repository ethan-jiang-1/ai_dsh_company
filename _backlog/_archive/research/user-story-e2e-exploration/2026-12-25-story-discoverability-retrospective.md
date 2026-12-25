---
topic: 故事可发现率回顾 —— R7/R8 的 108 张已修卡里，Story Charter 能发现多少
intent: 抽 30 张已修缺陷卡逐张判「用户故事驱动的端到端探索能否发现」，用本仓自己的数据决定要不要把 Story Charter 铺成常规找 bug 方式
---

# 故事可发现率回顾（2026-12-25）

## 问题与抽样

- **问题**：brief 说「给具体触发故事 92% vs 只给功能区 25%」——那是别人的数字。**在我们仓**，Story Charter（只读手册/需求写预期、黑盒探索）能发现多少已修缺陷？
- **总体**：盘上 `_backlog/_archive/fixed_bugs/` 的 108 张已修卡（BUG-1073..1180；R7 后段 + R8）。
- **抽样**：按 BUG 号排序后每隔 4 张取 1（27 张）+ 固定索引补点 3 张（脚本里写死的 `[2,51,95]`，不按结果挑：1075 / 1124 / 1168，均为 N）= **30 张**。抽样脚本可复跑（见下）。只算 27 张：Y 2（7.4%）/ P 5（18.5%）/ N 20（74.1%），Y+P 7（25.9%）——与 30 张口径同向。
- **判据**（逐张读标题 + `## 症状`）：
  - `Y` 故事可发现：用户可见面、黑盒 Story Charter 的动作链能触发；
  - `P` 部分：要特定数据形状 / 罕见对抗状态 / 竞态窗口才看得到（charter 的对抗变体可能覆盖）；
  - `N` 不可发现：门禁 / 解析器 / 审计 / 工具链 / 构建，用户故事看不见。
- **局限**：R7/R8 本身是「读代码侦察」轮，样本偏向 infra；单 agent 判读，无独立盲审；「可发现」是可能性判断，不是实测命中。

## 结果

| 分类 | 张数 | 占比 |
|---|---:|---:|
| Y 故事可发现 | 2 | 6.7% |
| P 部分（对抗/竞态/数据形状） | 5 | 16.7% |
| N 不可发现（门禁/解析/审计/工具链） | 23 | 76.7% |

**Y + P = 23.3%；Y 直接 = 6.7%。**

| BUG | 一句话 | 判 | 理由 |
|---|---|---|---|
| 1073 | frontmatterEndOffset 放行散文 | N | 解析器判据 |
| 1075 | clip(text, Infinity) 返回空串 | N | 纯函数边界 |
| 1077 | rotating-log 跟软链/轮转竞态 | N | 运维文件面 |
| 1081 | consult-http 不传 AbortSignal | N | 并发槽/网络层 |
| 1085 | hub-seat-sync 不校验 ok | N | 同步协议 |
| 1089 | prd-gate findIndex 找 .dsh-company | N | 门禁路径锚定 |
| 1093 | presentedOf 未锚定正则 | P | 用户可见「已发布」标错，但要嵌套路径别名 |
| 1097 | verdict-hash check 漏范围校验 | N | 工具参数面 |
| 1101 | CultivationContextPicker 切盘残留旧成品 | Y | 切工作区→旧盘成品仍可点 |
| 1105 | 切盘在途 identityStore 未重置 | P | 切工作区竞态窗口 |
| 1109 | subagentChatTitle 忽略 ?parent= | P | 深链子代理会话标题串父 |
| 1113 | stripComments 正则抹活代码 | N | 门禁扫描器 |
| 1117 | static-audit 语法绕过 | N | 门禁 |
| 1121 | retired-path 漏扫未跟踪配置 | N | 门禁 |
| 1124 | sessionStoreKey 与 vendor 漂移 | N | 评测/审计键 |
| 1125 | restore-local.sh trap 顺序 | N | 部署脚本 |
| 1129 | token env 残留旧 token | N | 工具链 |
| 1133 | backlog-liveness 缓存可伪造 | N | 门禁 |
| 1137 | 契约数据零写锁 | N | 门禁/治理 |
| 1141 | company-root-carriers 只认静态 import | N | 门禁 |
| 1145 | attention 去重键用截断 what | P | 两条前缀相同的挂起问询被抵消 |
| 1149 | feedback-trace 脱敏漏格式 | N | 导出安全 |
| 1153 | 严格 frontmatter 后公司身份回退样例 | P | HQ 显示出厂样例（特定 company.md 写法） |
| 1157 | sanitizeHostPath 前视漏脱敏 | N | 脱敏 |
| 1161 | rotating-log backupSafe 永不轮转 | N | 日志运维 |
| 1165 | cultivation-actions 拒绝抛错 → UI 未捕获 | Y | 脏 id 点采纳/拒绝即抛 |
| 1168 | neutralArtifactPathForMethod 死映射 | N | 评测语料 |
| 1169 | coverage-ratchet --summary 免跑 | N | 门禁 |
| 1173 | tracked-portability 豁免 snapshots | N | 门禁 |
| 1177 | 热点变异体零通道 | N | 测试基础设施 |

抽样可复跑（在仓库根）：

```sh
python3 - <<'PY'
import os, re
fs=sorted([f for f in os.listdir('_backlog/_archive/fixed_bugs') if f.startswith('BUG-')], key=lambda x:int(re.match(r'BUG-(\d+)',x).group(1)))
print([fs[i].split('-')[1] for i in sorted(set(list(range(0,len(fs),4))+[2,51,95]))][:30])
PY
```

## 结论

1. **不把 Story Charter 铺成常规找 bug 主渠道。** 本仓 R7/R8 的逃逸几乎都在门禁 / 解析 / 审计 / 工具链（N=76.7%），用户故事看不见；照 brief 那样把它当主力，会漏掉大头。
2. **保留为「用户可见面」的低频探索输入**：Y+P 的 7 张集中在 client UI / 竞态 / 身份/呈现（1101、1105、1109、1145、1153、1093、1165）——正是 `failure-classes` 的 9/10/13 面。
3. **既有读代码侦察 + 元测试仍是主力**；「故事可发现率」低这件事本身支持「别把 E2E 当回归资产」的既有 doctrine。
4. 后续若要再试：只在用户可见面（SC-01..SC-12 这类）做一轮，先量「Y 命中/成本」，不铺开、不加门禁。
