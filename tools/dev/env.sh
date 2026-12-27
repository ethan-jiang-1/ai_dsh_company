# 开发环境兜底：coding agent 不会自己想起双 home / 双 DSH 的区别（docs/guides/dev-loop.md §6）。
# 用法：source tools/dev/env.sh（兼容 bash 与 macOS 默认 zsh）
_env_file="${BASH_SOURCE[0]:-${(%):-%x}}"
_repo_root_dev="$(cd "$(dirname "$_env_file")/../.." && pwd)"
unset _env_file

# Node 版本前置（2026-12-14）：本仓 engines.node 是首跑唯一权威；默认 PATH 上的 Node
# 可能是别的工具链（例如 22.x），不满足范围会让 vendor/native/web 构建以不透明错误失败。
# 这里只做 fail-fast，不选版本；版本选择用 .nvmrc（24）配合 nvm/fnm。
# 门禁自测会把 env.sh 拷到临时目录：没有根 package.json 时跳过，不把夹具当仓库。
if [ -f "$_repo_root_dev/package.json" ]; then
  if ! node -e '
const fs = require("node:fs");
const path = require("node:path");
const pkg = JSON.parse(fs.readFileSync(path.join(process.argv[1], "package.json"), "utf8"));
const range = pkg.engines && pkg.engines.node ? String(pkg.engines.node) : "";
const parse = (s) => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(s); return m ? m.slice(1).map(Number) : null; };
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const current = parse(process.versions.node);
if (!current) process.exit(2);
const ok = range.split("||").some((raw) => {
  const m = /^\s*(>=|\^)?\s*(\d+\.\d+\.\d+)\s*$/.exec(raw);
  if (!m) return false;
  const floor = parse(m[2]);
  if (cmp(current, floor) < 0) return false;
  if (m[1] === "^") return current[0] === floor[0];
  return m[1] === ">=";
});
process.exit(ok ? 0 : 1);
' "$_repo_root_dev" 2>/dev/null; then
    _node_required="$(node -p "require('$_repo_root_dev/package.json').engines.node" 2>/dev/null || echo '^24.22.3 || >=26.13.1')"
    echo "✗ Node $(node -v 2>/dev/null || echo '未找到') 不满足本仓 engines.node ${_node_required}。" >&2
    echo "  用 nvm/fnm use 读 .nvmrc（24），或安装满足 engines.node ${_node_required} 的 Node 后重试。" >&2
    unset _node_required _repo_root_dev
    return 1 2>/dev/null || exit 1
  fi
fi

# Node 编译缓存（2026-12-27）：项目级默认落仓内 gitignored `runtime/cache/node-compile-cache`
# （守 docs/policy.md §P4 零越界写 $HOME，兼容 workspace-write 沙箱）；若 CI 或调用方已显式
# 设定 NODE_COMPILE_CACHE（如 CI 的 runner.temp/node-compile-cache），保持原值不覆盖。
if [ -z "${NODE_COMPILE_CACHE:-}" ] && [ -f "$_repo_root_dev/package.json" ]; then
  export NODE_COMPILE_CACHE="$_repo_root_dev/runtime/cache/node-compile-cache"
fi

# DSH_DEV_HOME：显式覆盖 dev home（同级车道副本/隔离车道）；缺省仍钉 runtime/harness-home，
# 不让 coding 会话继承的日用 DSH_HOME 漏进来。环境兜底统一由本文件导出 DSH_HOME。
export DSH_HOME="${DSH_DEV_HOME:-$_repo_root_dev/runtime/harness-home}"
mkdir -p "$DSH_HOME"

# dev 公司状态的 workspace：
# company-workspace 整树 gitignored，是会话 cwd；公司状态只住 .dsh-company/。
# 首启时 pack 会初始化 .dsh-company/ 并写 bundle.json（v3 身份）。fresh clone 先 `pnpm bundle:init`。
export DSH_COMPANY_HOME="$_repo_root_dev/company-workspace"
if [ ! -d "$DSH_COMPANY_HOME" ]; then
  echo "⚠ 未发现 dev 公司状态 workspace：$DSH_COMPANY_HOME" >&2
  echo "  先跑 'pnpm bundle:init'（建 .dsh-company 状态；已有盘一个字节都不动）。" >&2
fi
unset _repo_root_dev

# 裸 dsh 拦截（代码层）：PATH 里的 dsh 是日用全局安装，与本 repo 开发基线（vendor/dsh
# 钉 tag）是两个实体，版本会随全局升级漂移。DSH_HOME 只护数据层护不住代码层——
# source 过本文件后裸 dsh 虽落在 dev home，跑的仍是全局代码。验证一律 `pnpm dsh`。
dsh() {
  echo "本 repo 内请用 'pnpm dsh'（vendor/dsh 钉住 tag 的源码基线 + dev home）。" >&2
  echo "裸 dsh = 日用全局安装，不作开发验证；确要日用：command dsh …（或另开未 source 本文件的终端）。" >&2
  return 1
}

# 沙箱后端探测（2026-10-10 立；2026-11-28 收紧为默认 fail-closed）：本机 Seatbelt 不可用时默认保持 workspace-write，
#   仅在显式指定 DSH_ALLOW_UNCONFINED_DEV=1 时才导出 DSH_PERMISSION_MODE=danger-full-access。
# 为什么需要：`workspace-write` 依赖 `sandbox-exec` 真正能建围栏。若 macOS 本机禁掉 `sandbox-exec`
#   （`sandbox-exec -p … /bin/true` → "sandbox_apply: Operation not permitted"，exit 71），
#   DSH 对此是 fail-closed（vendor `SandboxUnavailableError`：refusing to run the command
#   unconfined），每条 bash 请求升级。为防止静默撤除围栏，此处只打明示告警并给出显式 opt-in 命令。
# 逃生阀：已显式设过 DSH_PERMISSION_MODE 则尊重它；DSH_ALLOW_UNCONFINED_DEV=1 显式允许无围栏；DSH_SKIP_SANDBOX_PROBE=1 跳过探测。
if [ -n "${DSH_PERMISSION_MODE:-}" ]; then
  echo "沙箱：沿用已设的 DSH_PERMISSION_MODE=${DSH_PERMISSION_MODE}（跳过探测）。"
elif [ "${DSH_SKIP_SANDBOX_PROBE:-}" = "1" ]; then
  echo "沙箱：DSH_SKIP_SANDBOX_PROBE=1，跳过探测（将按上游默认 workspace-write 起，后端不可用时又会步步要批准）。"
elif [ "$(uname -s)" != "Darwin" ]; then
  echo "沙箱：非 macOS，交给上游链自动选后端（Linux 走 bwrap/landlock）。"
elif /usr/bin/sandbox-exec -p '(version 1)(allow default)' /usr/bin/true 2>/dev/null; then
  echo "沙箱：sandbox-exec 可用 ⇒ 保持 workspace-write（真围栏）。"
elif [ "${DSH_ALLOW_UNCONFINED_DEV:-}" = "1" ]; then
  export DSH_PERMISSION_MODE=danger-full-access
  echo "沙箱：⚠ 本机 sandbox-exec 不可用且已显式指定 DSH_ALLOW_UNCONFINED_DEV=1 ⇒ 已导出 DSH_PERMISSION_MODE=danger-full-access（无围栏）。" >&2
else
  echo "沙箱：⚠ 本机 sandbox-exec 不可用（Seatbelt 被禁）⇒ 默认保持 fail-closed（workspace-write，不静默升权）。" >&2
  echo "      若确认当前开发环境需无围栏运行，请显式执行：DSH_ALLOW_UNCONFINED_DEV=1 source tools/dev/env.sh" >&2
fi

# pre-push 门禁接线（enforcement 通道，2026-09-27）：push 前强制跑全量结构门禁（.githooks/pre-push）。
# core.hooksPath 是本地 git config（不随 clone 走）；唯一实现 = tools/dev/hooks-install.mjs，
# `pnpm install` 的 prepare 也会调用它（2026-11-11），这里只保留复用，不再各写一份 git config。
# bypass = git push --no-verify（用后留 Note 说明）。
_env_file="${BASH_SOURCE[0]:-${(%):-%x}}"
_repo_root="$(cd "$(dirname "$_env_file")/../.." && pwd)"
unset _env_file
node "$_repo_root/tools/dev/hooks-install.mjs" \
  || echo "warn: pre-push hook 接线失败（enforcement 通道未生效）" >&2

# Playwright 浏览器落点（2026-12-11）：干净机器的默认缓存 ~/Library/Caches/ms-playwright 往往不存在，
# 真浏览器车道（pnpm window / release --verify / ui-scene）会在 launch 期红——报
# "Executable doesn't exist …/chromium_headless_shell-<n>"。仓库内 runtime/pw-browsers 是 CI 同款落点
# （.github/workflows/*.yml 同值，gitignored）；存在即导出，已显式设过则尊重调用方。
if [ -z "${PLAYWRIGHT_BROWSERS_PATH:-}" ] && [ -d "$_repo_root/runtime/pw-browsers" ]; then
  export PLAYWRIGHT_BROWSERS_PATH="$_repo_root/runtime/pw-browsers"
fi
unset _repo_root

echo "DSH_HOME=${DSH_HOME}（日用 home ~/.dsh 不受影响）；验证用 pnpm dsh（vendor 基线），裸 dsh 已拦截。"

# 浏览器可选面（2026-10-26）：npm 发布的 DSH meta package 不含 browser-use 两包；本仓 dev 用
# vendor 源码树，两包在安装侧可解析，但 preset 的自动探测从 profile 看，故这里显式开。
export DSH_COMPANY_BROWSER=on
