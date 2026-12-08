export interface ZstdReadOptions {
  readonly maxBuffer?: number
  readonly maxFrames?: number
}

export function zstdText(file: string, options?: ZstdReadOptions): string
