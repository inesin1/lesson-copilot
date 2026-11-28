import type { Locale, LocalizedMessage } from './types.js'

export function t(locale: Locale, message: LocalizedMessage): string
export function isLocale(value: unknown): value is Locale
export function decodeError(locale: Locale, error: unknown): string

export class AppMessageError extends Error {
  readonly payload: LocalizedMessage
  constructor(key: string, params?: LocalizedMessage['params'])
}
