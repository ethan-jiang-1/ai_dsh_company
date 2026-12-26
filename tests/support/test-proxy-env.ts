/**
 * Clear ambient host proxy environment variables before every Vitest worker starts
 * (mirrors `vendor/dsh/scripts/test-proxy-environment.ts`).
 *
 * Prevents local Clash / corporate proxy env vars (`HTTP_PROXY`, `HTTPS_PROXY`, etc.)
 * from hijacking `127.0.0.1` loopback fixture servers (such as `@deepseek-ai/dsh-llm-mock-server`).
 */
const AMBIENT_PROXY_ENV_NAMES = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'no_proxy',
  'NODE_USE_ENV_PROXY',
] as const

export function clearAmbientProxyEnv(env: NodeJS.ProcessEnv): string[] {
  const cleared: string[] = []
  for (const name of AMBIENT_PROXY_ENV_NAMES) {
    if (env[name] === undefined) continue
    cleared.push(name)
    Reflect.deleteProperty(env, name)
  }
  return cleared
}

clearAmbientProxyEnv(process.env)

// Pin UTC (matching GitHub Actions ubuntu-latest) and scrub ambient DSH_COMPANY_HOME
// so shell exports from tools/dev/env.sh cannot leak into keyless Vitest workers.
process.env.TZ = 'UTC'
Reflect.deleteProperty(process.env, 'DSH_COMPANY_HOME')
