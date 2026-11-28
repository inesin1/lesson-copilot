import { spawn } from 'node:child_process'
import { cp, mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const directory = await mkdtemp(path.join(tmpdir(), 'lesson-copilot-smoke-'))
try {
  await Promise.all([
    ...['src', 'dist', 'package.json'].map((name) =>
      cp(path.join(root, name), path.join(directory, name), { recursive: true })),
    symlink(path.join(root, 'node_modules'), path.join(directory, 'node_modules'), 'junction'),
    cp(new URL('./fixtures/electron-smoke.mjs', import.meta.url), path.join(directory, 'smoke.mjs')),
  ])

  const child = spawn(process.execPath, [
    path.join(root, 'scripts', 'electron.cjs'), path.join(directory, 'smoke.mjs'),
  ], { stdio: 'inherit' })
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  })
  if (code !== 0) process.exitCode = code ?? 1
} finally {
  await rm(directory, { recursive: true, force: true, maxRetries: 4 })
}
