import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { downloadInstaller, findUpdate, verifyInstaller } from '../dist/main/updates.js'

const version = '2.0.0-beta.10'
const bytes = Buffer.from('simulated installer')
const sha256 = createHash('sha256').update(bytes).digest('hex')

function release(tag, suffix = 'mac-arm64.dmg') {
  const name = `Lesson-Copilot-${tag}-${suffix}`
  return {
    tag_name: 'v' + tag,
    prerelease: tag.includes('-beta.'),
    draft: false,
    assets: [{
      name,
      state: 'uploaded',
      browser_download_url: `https://github.com/inesin1/lesson-copilot/releases/download/v${tag}/${name}`,
      size: bytes.length,
      digest: 'sha256:' + sha256,
    }],
  }
}

test('selects the newest compatible installer and keeps stable installs on the stable channel', () => {
  const releases = [release('2.0.0-beta.9'), release(version), release('2.0.0-beta.11', 'mac-x64.dmg')]
  assert.equal(findUpdate(releases, '2.0.0-beta.8', 'darwin', 'arm64').version, version)
  assert.equal(findUpdate(releases, version, 'darwin', 'arm64'), undefined)
  assert.equal(findUpdate([release('2.1.0-beta.1')], '2.0.0', 'darwin', 'arm64'), undefined)
  assert.equal(findUpdate([release('2.0.0')], version, 'darwin', 'arm64').version, '2.0.0')
})

test('rejects drafts, missing digests and asset URLs outside the repository', () => {
  const latest = release('2.1.0')
  assert.equal(findUpdate([{ ...latest, draft: true }], '2.0.0', 'darwin', 'arm64'), undefined)
  latest.assets[0].digest = null
  assert.equal(findUpdate([latest], '2.0.0', 'darwin', 'arm64'), undefined)
  latest.assets[0].digest = 'sha256:' + sha256
  latest.assets[0].browser_download_url = 'https://example.com/installer'
  assert.equal(findUpdate([latest], '2.0.0', 'darwin', 'arm64'), undefined)
})

test('recognizes both x64 names for the Debian installer', () => {
  for (const suffix of ['linux-x64.deb', 'linux-amd64.deb']) {
    const offer = findUpdate([release(version, suffix)], '2.0.0-beta.2', 'linux', 'x64')
    assert.equal(offer.name, `Lesson-Copilot-${version}-${suffix}`)
  }
})

test('streams and reuses a verified installer while rejecting modified files', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'lesson-update-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const offer = findUpdate([release(version)], '2.0.0-beta.2', 'darwin', 'arm64')
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(bytes))
  const file = await downloadInstaller(directory, offer)
  assert.deepEqual(await readFile(file), bytes)
  assert.equal(await downloadInstaller(directory, offer), file)
  assert.equal(mock.mock.callCount(), 1)
  await writeFile(file, Buffer.alloc(bytes.length))
  assert.equal(await verifyInstaller(file, offer), false)
})

test('leaves no installer or partial file after a checksum mismatch', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'lesson-update-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const offer = findUpdate([release(version)], '2.0.0-beta.2', 'darwin', 'arm64')
  t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.alloc(bytes.length)))
  await assert.rejects(downloadInstaller(directory, offer), /updateVerificationFailed/)
  assert.deepEqual(await readdir(directory), [])
})
