import { unknownText } from '../core/window-contract.ts'

// 纯逻辑：--attach 的端口守卫（无 I/O，供 driver 与 keyless spec 共用）。
// 0/NaN/越界不许静默进 CDP 连接——那会连到错误端口或永远超时。

export function assertAttachPort(port: unknown): number {
  if (typeof port !== 'number' || !Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error(`invalid CDP port: ${unknownText(port, 'undefined')}`)
  }
  return port
}
