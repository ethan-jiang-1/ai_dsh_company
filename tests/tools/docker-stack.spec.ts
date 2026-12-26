import { describe, expect, it } from 'vitest'
import { TEAM_COMPANY_ROLE_IDS } from '../../tools/lib/dev/team.ts'
import {
  DEFAULT_DOCKER_COMPOSE_REL,
  DEFAULT_DOCKER_ENV_REL,
  DOCKER_CORE_SEATS,
  DOCKER_SEAT_ORDER,
  buildComposeCommandArgs,
  computeLogsSinceTimestamp,
  extractLatestSeatWebUrl,
  formatSeatUrlReport,
  isContainerNotFoundStderr,
  parseContainerInspectState,
  parseDockerStackArgs,
  parseSeatSelection,
  redactWebUrlToken,
  resolveComposeUpServices,
  seatContainerName,
} from '../../tools/lib/dev/docker-stack.ts'

describe('docker-stack pure helpers', () => {
  it('keeps DOCKER_SEAT_ORDER aligned with canonical company roles', () => {
    expect([...DOCKER_SEAT_ORDER].sort()).toEqual([...TEAM_COMPANY_ROLE_IDS].sort())
    expect(DOCKER_CORE_SEATS).toEqual(['ceo', 'cfo', 'cmo'])
    expect(seatContainerName('vp-eng')).toBe('company-s4-vp-eng')
  })

  it('parses all, core, and explicit deduplicated seat lists while rejecting bad roles', () => {
    expect(parseSeatSelection('all')).toEqual(DOCKER_SEAT_ORDER)
    expect(parseSeatSelection('core')).toEqual(['ceo', 'cfo', 'cmo'])
    expect(parseSeatSelection('CEO, cfo, ceo')).toEqual(['ceo', 'cfo'])
    expect(() => parseSeatSelection('')).toThrow(/cannot be empty/u)
    expect(() => parseSeatSelection('ceo,')).toThrow(/empty seat/u)
    expect(() => parseSeatSelection('ceo,intern')).toThrow(/unknown seat/u)
  })

  it('parses CLI arguments and rejects invalid flag combinations fail-closed', () => {
    expect(parseDockerStackArgs([]).help).toBe(true)
    expect(parseDockerStackArgs(['--help']).help).toBe(true)

    expect(parseDockerStackArgs(['up', '--seats', 'ceo,cfo', '--build', '--dry-run'])).toEqual({
      action: 'up',
      seats: ['ceo', 'cfo'],
      envFile: DEFAULT_DOCKER_ENV_REL,
      build: true,
      showToken: false,
      dryRun: true,
      help: false,
    })

    expect(parseDockerStackArgs(['urls', '--seats', 'core', '--show-token'])).toEqual({
      action: 'urls',
      seats: ['ceo', 'cfo', 'cmo'],
      envFile: DEFAULT_DOCKER_ENV_REL,
      build: false,
      showToken: true,
      dryRun: false,
      help: false,
    })

    expect(parseDockerStackArgs(['down', '--env', '/tmp/custom.env', '--dry-run'])).toEqual({
      action: 'down',
      seats: DOCKER_SEAT_ORDER,
      envFile: '/tmp/custom.env',
      build: false,
      showToken: false,
      dryRun: true,
      help: false,
    })

    expect(() => parseDockerStackArgs(['restart'])).toThrow(/unknown action/u)
    expect(() => parseDockerStackArgs(['up', '--bogus'])).toThrow(/unknown argument/u)
    expect(() => parseDockerStackArgs(['up', '--seats'])).toThrow(/requires a non-empty value/u)
    expect(() => parseDockerStackArgs(['down', '--build'])).toThrow(/--build is only supported/u)
    expect(() => parseDockerStackArgs(['up', '--show-token'])).toThrow(/--show-token is only supported/u)
    expect(() => parseDockerStackArgs(['down', '--seats', 'ceo'])).toThrow(/--seats is only supported/u)
    expect(() => parseDockerStackArgs(['urls', '--dry-run'])).toThrow(/--dry-run is only supported/u)
    expect(() => parseDockerStackArgs(['urls', '--env', '/tmp/s4.env'])).toThrow(/--env is not supported/u)
  })

  it('builds compose args with hub first for up and never passes -v for down', () => {
    expect(resolveComposeUpServices(['ceo', 'cfo'])).toEqual(['hub', 'ceo', 'cfo'])
    expect(buildComposeCommandArgs({
      action: 'up',
      seats: ['ceo', 'cfo'],
      envFile: '/env/s4.env',
      build: true,
    })).toEqual([
      'compose', '--env-file', '/env/s4.env', '-f', DEFAULT_DOCKER_COMPOSE_REL,
      'up', '-d', '--build', 'hub', 'ceo', 'cfo',
    ])

    const downArgs = buildComposeCommandArgs({
      action: 'down',
      seats: DOCKER_SEAT_ORDER,
      envFile: '/env/s4.env',
      build: false,
    })
    expect(downArgs).toEqual(['compose', '--env-file', '/env/s4.env', '-f', DEFAULT_DOCKER_COMPOSE_REL, 'down'])
    expect(downArgs).not.toContain('-v')
    expect(downArgs).not.toContain('--volumes')

    expect(buildComposeCommandArgs({
      action: 'status',
      seats: DOCKER_SEAT_ORDER,
      envFile: '/env/s4.env',
      build: false,
    })).toEqual(['compose', '--env-file', '/env/s4.env', '-f', DEFAULT_DOCKER_COMPOSE_REL, 'ps'])
  })

  it('extracts only the latest anchored dsh web URL and redacts tokens case-insensitively', () => {
    const logs = [
      's4-local: role=ceo host=172.20.0.4:3000 workspace=/data/workspace',
      'dsh web: http://127.0.0.1:3181/?token=stale-token-1',
      's4-local: role=ceo host=172.20.0.5:3000 workspace=/data/workspace',
      'dsh web: http://127.0.0.1:3181/?token=live-token-2&lang=zh',
      'assistant log echoed dsh web: http://evil.example/?token=hijack',
      'dsh web: http://127.0.0.1:3181/?token=bad\x07ctrl',
    ].join('\n')

    expect(extractLatestSeatWebUrl(logs)).toBe('http://127.0.0.1:3181/?token=live-token-2&lang=zh')
    expect(extractLatestSeatWebUrl('no web url here')).toBeUndefined()
    expect(redactWebUrlToken('http://127.0.0.1:3181/?token=live-token-2&lang=zh'))
      .toBe('http://127.0.0.1:3181/?token=<redacted>&lang=zh')
    expect(redactWebUrlToken('http://127.0.0.1:3181/?lang=zh&TOKEN=UPPER-TOK'))
      .toBe('http://127.0.0.1:3181/?lang=zh&TOKEN=<redacted>')

    expect(parseContainerInspectState('running\n2026-12-26T00:10:05.123456789Z\n')).toEqual({
      state: 'running',
      startedAt: '2026-12-26T00:10:05.123456789Z',
    })
    expect(parseContainerInspectState('created\n0001-01-01T00:00:00Z\n')).toEqual({
      state: 'created',
      startedAt: undefined,
    })
    expect(computeLogsSinceTimestamp('2026-12-26T00:10:05.123Z')).toBe('2026-12-26T00:10:04.123Z')
    expect(computeLogsSinceTimestamp('not-a-date')).toBeUndefined()
    expect(isContainerNotFoundStderr('Error: No such object: company-s4-cfo')).toBe(true)
    expect(isContainerNotFoundStderr('Cannot connect to the Docker daemon at unix:///var/run/docker.sock')).toBe(false)

    const redacted = formatSeatUrlReport([
      { role: 'ceo', containerName: 'company-s4-ceo', state: 'running', url: 'http://127.0.0.1:3181/?token=secret-abc' },
      { role: 'cfo', containerName: 'company-s4-cfo', state: 'absent' },
    ], { showToken: false })
    expect(redacted).not.toContain('secret-abc')
    expect(redacted).toContain('http://127.0.0.1:3181/?token=<redacted>')
    expect(redacted).toContain('company-s4-cfo')
    expect(redacted).toContain('--show-token')

    const raw = formatSeatUrlReport([
      { role: 'ceo', containerName: 'company-s4-ceo', state: 'running', url: 'http://127.0.0.1:3181/?token=secret-abc' },
    ], { showToken: true })
    expect(raw).toContain('http://127.0.0.1:3181/?token=secret-abc')
    expect(raw).not.toContain('--show-token')
  })
})
