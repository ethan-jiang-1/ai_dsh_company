import { describe, expect, it } from 'vitest'
import {
  detachedSpawnOptions,
  signalProcessGroup,
  terminateProcessGroup,
  type ManagedChildLike,
  type ProcessKillFn,
} from '../../tools/lib/core/process-group.ts'

interface FakeChild extends ManagedChildLike {
  exitCode: number | null
  signalCode: NodeJS.Signals | null
  readonly directKills: Array<NodeJS.Signals | number | undefined>
}

function makeFakeChild(
  pid = 4242,
  onKill?: (sig: NodeJS.Signals | number | undefined, self: FakeChild) => void,
): FakeChild {
  const directKills: Array<NodeJS.Signals | number | undefined> = []
  const self: FakeChild = {
    pid,
    exitCode: null,
    signalCode: null,
    directKills,
    kill(signal) {
      directKills.push(signal)
      onKill?.(signal, self)
      return true
    },
  }
  return self
}

describe('W2-S4：tools/lib/core/process-group POSIX 进程组清理原语', () => {
  it('优雅退出：terminateProcessGroup 发送 -pid SIGTERM 并在主进程与进程组均退出后立即返回', async () => {
    const child = makeFakeChild(1001)
    let groupAlive = true
    const calls: Array<[number, NodeJS.Signals | number | undefined]> = []
    const killFn: ProcessKillFn = (pid, sig) => {
      calls.push([pid, sig])
      if (sig === 'SIGTERM') {
        child.signalCode = 'SIGTERM'
        groupAlive = false
        return
      }
      if (sig === 0 && !groupAlive) {
        throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' })
      }
    }

    await terminateProcessGroup(child, { graceMs: 500, pollMs: 5, killFn })
    expect(calls).toContainEqual([-1001, 'SIGTERM'])
    expect(calls.some(([, sig]) => sig === 'SIGKILL')).toBe(false)
    expect(child.signalCode).toBe('SIGTERM')
  })

  it('SIGKILL 升级：忽略 SIGTERM（或孙进程滞留）时在 graceMs 后发送 -pid SIGKILL 强制回收', async () => {
    const child = makeFakeChild(2002)
    let groupAlive = true
    const calls: Array<[number, NodeJS.Signals | number | undefined]> = []
    const killFn: ProcessKillFn = (pid, sig) => {
      calls.push([pid, sig])
      if (sig === 'SIGTERM') {
        // 模拟主进程已退出但孙进程仍驻留进程组
        child.exitCode = 0
        return
      }
      if (sig === 'SIGKILL') {
        groupAlive = false
        return
      }
      if (sig === 0 && !groupAlive) {
        throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' })
      }
    }

    await terminateProcessGroup(child, { graceMs: 25, postKillWaitMs: 200, pollMs: 5, killFn })
    expect(calls).toContainEqual([-2002, 'SIGTERM'])
    expect(calls).toContainEqual([-2002, 'SIGKILL'])
  })

  it('EPERM 降级、ESRCH 幂等与平台选项：进程组遭 EPERM 退回 child.kill，未定义/已退安全返回', async () => {
    expect(detachedSpawnOptions('win32')).toEqual({})
    expect(detachedSpawnOptions('darwin')).toEqual({ detached: true })
    await expect(terminateProcessGroup(undefined)).resolves.toBeUndefined()

    const esrchKill: ProcessKillFn = () => {
      throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' })
    }
    const deadChild = makeFakeChild(999_999)
    deadChild.exitCode = 0
    await expect(terminateProcessGroup(deadChild, { killFn: esrchKill })).resolves.toBeUndefined()
    expect(deadChild.directKills).toEqual([])

    const epermKill: ProcessKillFn = () => {
      throw Object.assign(new Error('EPERM'), { code: 'EPERM' })
    }
    const stubChild = makeFakeChild(4242, (sig, self) => {
      if (sig === 'SIGTERM') self.signalCode = 'SIGTERM'
    })
    await expect(terminateProcessGroup(stubChild, { killFn: epermKill, graceMs: 50, pollMs: 5 })).resolves.toBeUndefined()
    expect(stubChild.directKills).toEqual(['SIGTERM'])

    const boomKill: ProcessKillFn = () => {
      throw Object.assign(new Error('EINVAL'), { code: 'EINVAL' })
    }
    expect(() => { signalProcessGroup(makeFakeChild(5151), 'SIGTERM', boomKill) }).toThrow('EINVAL')

    // pid <= 0 绝不向 -0 / 正数广播组信号，退回 child.kill
    const zeroPidCalls: number[] = []
    const zeroChild = makeFakeChild(0, (sig, self) => {
      if (sig === 'SIGTERM') self.signalCode = 'SIGTERM'
    })
    await terminateProcessGroup(zeroChild, {
      killFn: (pid) => { zeroPidCalls.push(pid) },
      graceMs: 50,
      pollMs: 5,
    })
    expect(zeroPidCalls).toEqual([])
    expect(zeroChild.directKills).toEqual(['SIGTERM'])
  })
})
