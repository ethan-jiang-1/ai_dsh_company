/**
 * Pure path/environment/seat-table/gate helpers for `pnpm dev:team` (S1).
 * The launcher owns filesystem seeding and spawning; these helpers stay testable.
 */
import { join } from 'node:path'

/** Mirrors packages/company-pack duty-session; locked equal by tests/tools/team.spec.ts. */
export const TEAM_DUTY_WORKSPACE_DIRNAME = 'duty-workspace'

export interface TeamNodeLayout {
  readonly base: string
  readonly role: string
  readonly port: number
  readonly home: string
  readonly workspace: string
  readonly dutyWorkspace: string
  readonly logDir: string
  readonly logFile: string
}

export interface TeamCollaborationSeat {
  readonly mode: 'remote'
  readonly node: string
  readonly url: string
}

export interface TeamCollaboration {
  readonly enabled: true
  readonly self: string
  readonly seats: { readonly [seat: string]: TeamCollaborationSeat }
}

export function teamNodeLayout(base: string, role: string, port: number): TeamNodeLayout {
  const nodeBase = join(base, role)
  const home = join(nodeBase, 'home')
  return {
    base,
    role,
    port,
    home,
    workspace: join(nodeBase, 'company-workspace'),
    dutyWorkspace: join(home, TEAM_DUTY_WORKSPACE_DIRNAME),
    logDir: join(nodeBase, 'logs'),
    logFile: join(nodeBase, 'logs', 'node.log'),
  }
}

/** Child environment: isolated homes, browser off, and no token inherited from the launcher. */
export function teamChildEnvironment(parent: NodeJS.ProcessEnv, node: TeamNodeLayout): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...parent,
    DSH_HOME: node.home,
    DSH_COMPANY_HOME: node.workspace,
    DSH_COMPANY_BROWSER: 'off',
  }
  delete env.COMPANY_NODE_TOKEN
  return env
}

/** Seat table for one node: every other team node is remote; self is not listed. */
export function teamCollaboration(self: string, nodes: readonly TeamNodeLayout[]): TeamCollaboration {
  const seats: { [seat: string]: TeamCollaborationSeat } = {}
  for (const node of nodes) {
    if (node.role === self) continue
    seats[node.role] = {
      mode: 'remote',
      node: node.role,
      url: `http://127.0.0.1:${String(node.port)}`,
    }
  }
  return { enabled: true, self, seats }
}
