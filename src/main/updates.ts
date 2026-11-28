import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { AppMessageError } from '../shared/i18n.cjs'

const REPO = 'inesin1/lesson-copilot'
const API_URL = `https://api.github.com/repos/${REPO}/releases?per_page=20`
const MAX_INSTALLER_SIZE = 512 * 1024 * 1024

export interface UpdateOffer {
  version: string
  name: string
  url: string
  size: number
  sha256: string
}

function parseVersion(value: string): number[] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/.exec(value)
  if (!match) return undefined
  const numbers = match.slice(1).map((part) => part === undefined ? Infinity : Number(part))
  return numbers.slice(0, 3).every(Number.isSafeInteger) &&
    (match[4] === undefined || Number.isSafeInteger(numbers[3])) ? numbers : undefined
}

function isNewer(left: number[], right: number[]): boolean {
  const index = left.findIndex((value, i) => value !== right[i])
  return index !== -1 && left[index] > right[index]
}

function installerSuffixes(platform: string, arch: string): string[] {
  if (platform === 'darwin' && (arch === 'arm64' || arch === 'x64')) return [`mac-${arch}.dmg`]
  if (platform === 'win32' && arch === 'x64') return ['windows-x64.exe']
  if (platform === 'linux' && arch === 'x64') return ['linux-x64.deb', 'linux-amd64.deb']
  return []
}

interface GitHubRelease {
  tag_name: string
  prerelease: boolean
  draft: boolean
  assets: Array<{ name: string; browser_download_url: string; digest: string | null; size: number; state: string }>
}

/** Finds the newest verified installer in the current release channel. */
export function findUpdate(releases: GitHubRelease[], currentVersion: string, platform: string, arch: string): UpdateOffer | undefined {
  let newest = parseVersion(currentVersion)
  const suffixes = installerSuffixes(platform, arch)
  if (!newest || !suffixes.length) return undefined
  const acceptsBeta = currentVersion.includes('-beta.')
  let offer: UpdateOffer | undefined
  for (const release of releases) {
    if (release.draft || (release.prerelease && !acceptsBeta) || !release.tag_name.startsWith('v')) continue
    const version = release.tag_name.slice(1)
    const parts = parseVersion(version)
    if (!parts || (!acceptsBeta && parts[3] !== Infinity) || !isNewer(parts, newest)) continue
    for (const suffix of suffixes) {
      const name = `Lesson-Copilot-${version}-${suffix}`
      const asset = release.assets.find((item) => item.name === name && item.state === 'uploaded')
      const url = `https://github.com/${REPO}/releases/download/${release.tag_name}/${name}`
      const digest = /^sha256:([a-f0-9]{64})$/i.exec(asset?.digest ?? '')
      if (!asset || asset.browser_download_url !== url || !digest ||
          !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > MAX_INSTALLER_SIZE) continue
      offer = { version, name, url, size: asset.size, sha256: digest[1].toLowerCase() }
      newest = parts
      break
    }
  }
  return offer
}

/** Checks GitHub Releases without sending lesson data or account credentials. */
export async function checkForUpdate(currentVersion: string, platform = process.platform, arch = process.arch): Promise<UpdateOffer | undefined> {
  if (!installerSuffixes(platform, arch).length) return undefined
  try {
    const response = await fetch(API_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Lesson-Copilot' },
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error('Release lookup failed')
    const releases = await response.json()
    if (!Array.isArray(releases)) throw new Error('Invalid releases response')
    return findUpdate(releases, currentVersion, platform, arch)
  } catch {
    throw new AppMessageError('updateCheckFailed')
  }
}

/** Checks the complete file before reusing or opening it. */
export async function verifyInstaller(file: string, offer: UpdateOffer): Promise<boolean> {
  try {
    const details = await stat(file)
    if (!details.isFile() || details.size !== offer.size) return false
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    return hash.digest('hex') === offer.sha256
  } catch {
    return false
  }
}

/** Streams an installer to a temporary file and publishes it after verification. */
export async function downloadInstaller(directory: string, offer: UpdateOffer): Promise<string> {
  const destination = path.join(directory, offer.name)
  if (await verifyInstaller(destination, offer)) return destination
  const temporary = path.join(directory, randomUUID() + '.part')
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const signal = AbortSignal.timeout(600000)
    const response = await fetch(offer.url, { signal })
    if (!response.ok || !response.body) throw new Error('Download unavailable')
    const hash = createHash('sha256')
    let size = 0
    const verify = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length
        if (size > offer.size) {
          callback(new AppMessageError('updateVerificationFailed'))
          return
        }
        hash.update(chunk)
        callback(null, chunk)
      },
    })
    await pipeline(response.body, verify, createWriteStream(temporary, { flags: 'wx', mode: 0o600 }), { signal })
    if (size !== offer.size || hash.digest('hex') !== offer.sha256) {
      throw new AppMessageError('updateVerificationFailed')
    }
    await rename(temporary, destination)
    return destination
  } catch (error) {
    try { await rm(temporary, { force: true }) } catch { /* Preserve the original failure. */ }
    if (error instanceof AppMessageError) throw error
    throw new AppMessageError('updateDownloadFailed')
  }
}
