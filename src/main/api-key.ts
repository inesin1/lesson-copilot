import fs from 'node:fs'
import path from 'node:path'
import { safeStorage } from 'electron'
import { AppMessageError } from '../shared/i18n.cjs'

function canEncrypt(): boolean {
  return safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
}

/** Loads the locally configured key without exposing it to the renderer. */
export function loadApiKey(directory: string): void {
  let saved
  try {
    saved = JSON.parse(fs.readFileSync(path.join(directory, 'openrouter-key.json'), 'utf8'))
    if (saved?.encrypted === false && typeof saved.value === 'string') {
      process.env.OPENROUTER_API_KEY = saved.value
    } else if (saved?.encrypted === true && typeof saved.value === 'string' && canEncrypt()) {
      process.env.OPENROUTER_API_KEY = safeStorage.decryptString(Buffer.from(saved.value, 'base64'))
    }
  } catch { /* A missing or unreadable local key can be entered in settings. */ }
}

/** Saves a replacement key, using the operating system keyring when available. */
export function saveApiKey(directory: string, input: unknown): void {
  const key = typeof input === 'string' ? input.trim() : ''
  if (!key || key.length > 512 || /\s/.test(key) || key.includes('your-key-here')) {
    throw new AppMessageError('apiKeyInvalid')
  }
  const file = path.join(directory, 'openrouter-key.json')
  const temporary = file + '.tmp'
  try {
    const encrypted = canEncrypt()
    const value = encrypted ? safeStorage.encryptString(key).toString('base64') : key
    fs.mkdirSync(directory, { recursive: true })
    fs.writeFileSync(temporary, JSON.stringify({ encrypted, value }) + '\n', { mode: 0o600 })
    fs.renameSync(temporary, file)
  } catch {
    try { fs.rmSync(temporary, { force: true }) } catch { /* Preserve the save error. */ }
    throw new AppMessageError('apiKeySaveFailed')
  }
  process.env.OPENROUTER_API_KEY = key
}
