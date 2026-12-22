# Agent Note: 门禁解析不得用手写局部正则替代结构化原语

Status: implemented

> Owns: `checks/gates/vendor-pin.ts#run`
> Pin: `tests/checks/ci-security-gates-round2.test.ts`
> Supersedes: 无

## 问题

第六轮针对 `checks/` 自身的元审计发现，多个拦截型门禁与安全扫描器存在同类系统性漏网：
- 结构化输入（`.gitmodules`、URL 权威段、shell 重定向/命令标志、嵌套 `z.object`、JSONL 顶层值、UTF-16 文本与二进制判定）依赖局部正则或单层扫描，重复段、引号、userinfo `@`、IPv6 字面量、`sh -ec`、`--help`、超 512KB 尾部与首字节 `\x00` 均能绕过。
- 秘密扫描与分层检查跳过异常或局部形态（反引号、三元/兜底表达式、YAML 块注释、PGP 私钥、UTF-16 token URL、相对路径 `../../client/`、正则里的 `/*`、`.mts/.cts`），以及 `fix-evidence` 放行越面测试与缺 `opened` 的已修卡。

这类漏洞的共同代价是“门禁看起来全绿，但真正该拦的绕过样本能静默通过”。

## 决定

判断层（`checks/`）的解析与拦截统一遵守四条可复用规则：

1. **复用权威解析器，不写影子正则**：`.gitmodules` 交给 `git config -f .gitmodules --get-regexp`；URL 权威段优先走 `new URL()` 并规范化大小写与 IPv6 方括号，多 `@` 回退取最后一个 `@`；shell 写目标与 `fix-evidence` 命令标志按 tokenizer / 参数表逐项校验，而非对整串做单正则匹配。
2. **全量与跨编码失败封闭（fail-closed）**：`g-b1-artifact` 按上限完整读入文件（避免截断漏扫尾部）；`isText` 识别 UTF-16 BOM 并用控制字符/NUL 占比拒绝二进制（避免首字节 `\x00` 逃逸与误扫 gzip），解码后剥离 `\0` 再跑文本正则；`g-b3-trace` 拒绝非对象/`null`/数组 JSONL 行；`shipped-shape` 在缺基线之前优先拒绝 CI `--stale`；`zstd-frames` 按剩余缓冲上限严格校验且允许空尾帧。
3. **跨层与配置扫描按词法状态推进**：`src-layering` 剥离注释时区分 JSX/运算符与正则，解析跨级相对路径与 `.mts/.cts`；`preset-required-config` 按花括号平衡切分嵌套 `z.object`；`tracked-secrets` / `tracked-token` 覆盖反引号、兜底/三元表达式、YAML 块注释、PGP 私钥与 UTF-16，并对读取错误显式报红而非静默忽略。
4. **验证面与指纹同 diff 绑定**：`fix-evidence` 校验命令面与卡片声明一致、`--help`/内联 eval 全分支拦截、已修卡具备合法 `opened`；`checks/lib/ci-security-gates/` 任意改动同 diff 刷新 `MANIFEST.json` 指纹。

## 备选方案

### 为什么不继续在既有正则上逐条打补丁

每次只补一条绕过样本（如单个 `tee -a` 或单个 `url =`）会让正则越来越难推理，且同类变体（`tee --append`、多参数 `tee`、大小写 `[SUBMODULE]`、引号路径）会立刻再次穿透。改用权威工具与状态机/tokenizer 能一次封住整类变体。

### 为什么不给 `g-b1`、`g-b2` 或 `isText` 加白名单豁免

安全扫描与写边界属于 fail-closed 判据；用宽泛白名单换低误报会把真正的二进制/尾部/多 URL 绕过变成默许。误报通过更准确的判定条件（控制字符与 NUL 比例阈值、真实参数解析）解决。

## 后果

- **付出**：`security-scan` 与 `vendor-pin` 对异常编码/格式更严格，改动 `checks/lib/ci-security-gates/` 后必须同步刷新 `MANIFEST.json` 指纹；`vendor-pin` 读取 `.gitmodules` 依赖 `git config` 子进程。
- **买到**：整类解析器绕过与 fail-open 缺口在门禁层被封住，后续同类门禁改动有明确的结构化解析标准可循。

## 验证

- 负向回归与边界样本钉在 [ci-security-gates-round2.test.ts](../../../tests/checks/ci-security-gates-round2.test.ts)、[gates-negative.test.ts](../../../tests/checks/gates-negative.test.ts)、[fix-evidence.test.ts](../../../tests/checks/fix-evidence.test.ts)、[tracked-secrets.spec.ts](../../../tests/repo/security/tracked-secrets.spec.ts)、[src-layering.spec.ts](../../../tests/repo/structure/src-layering.spec.ts)、[zstd-frames.spec.ts](../../../tests/tools/zstd-frames.spec.ts) 与 [shipped-shape.spec.ts](../../../tests/repo/release/shipped-shape.spec.ts)；回退至旧正则/截断/跳过逻辑时对应负例转红。
- 指纹一致性与仓库门禁由 `security-scan`、`vendor-pin`、`tracked-secrets`、`src-layering`、`fix-evidence` 与 `preset-required-config` 守护。
