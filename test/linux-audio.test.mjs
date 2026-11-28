import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { LinuxAudio } from '../dist/main/audio/linux-audio.js'

function fakeChild() {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.exitCode = null
  child.signalCode = null
  child.killed = false
  child.kill = () => {
    child.killed = true
    child.signalCode = 'SIGTERM'
    child.emit('close', null, 'SIGTERM')
    return true
  }
  return child
}

test('captures default playback as mono 16 kHz PCM and stops cleanly', async () => {
  const child = fakeChild()
  let command
  let args
  const capture = new LinuxAudio((bin, argv) => {
    command = bin
    args = argv
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
  const data = []
  let starts = 0
  capture.on('data', ({ data: pcm }) => data.push(pcm))
  capture.once('start', () => starts++)
  await capture.start()
  assert.equal(command, 'parec')
  assert.deepEqual(args, ['--device=@DEFAULT_MONITOR@', '--format=s16le', '--rate=16000', '--channels=1', '--raw', '--verbose', '--latency-msec=200'])
  assert.equal(capture.isActive(), false)
  child.stdout.write(Buffer.from([1, 2]))
  assert.equal(capture.isActive(), true)
  assert.equal(starts, 1)
  assert.deepEqual(data, [Buffer.from([1, 2])])
  await capture.stop()
  assert.equal(child.killed, true)
  assert.equal(capture.isActive(), false)
})

test('rejects a missing parec process without retaining it', async () => {
  const child = fakeChild()
  const capture = new LinuxAudio(() => {
    queueMicrotask(() => child.emit('error', new Error('parec not found')))
    return child
  })
  await assert.rejects(capture.start(), /parec not found/)
  assert.equal(capture.isActive(), false)
  assert.equal(child.killed, false)
})

test('reports unexpected process exit and emits stop', async () => {
  const child = fakeChild()
  const capture = new LinuxAudio(() => {
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
  const errors = []
  let stops = 0
  capture.on('error', (error) => errors.push(error.message))
  capture.on('stop', () => stops++)
  await capture.start()
  child.exitCode = 1
  child.emit('close', 1, null)
  assert.deepEqual(errors, ['parec exited (1)'])
  assert.equal(stops, 1)
  assert.equal(capture.isActive(), false)
})

test('escalates to SIGKILL when parec ignores SIGTERM', async () => {
  const child = fakeChild()
  const signals = []
  child.kill = (signal) => {
    signals.push(signal)
    if (signal === 'SIGKILL') {
      child.signalCode = signal
      child.emit('close', null, signal)
    }
    return true
  }
  const capture = new LinuxAudio(() => {
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
  await capture.start()
  await capture.stop()
  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL'])
})

test('reports readiness from split verbose stderr marker before PCM arrives', async () => {
  const child = fakeChild()
  const capture = new LinuxAudio(() => {
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
  let starts = 0
  let dataEvents = 0
  capture.once('start', () => starts++)
  capture.on('data', () => dataEvents++)
  await capture.start()
  child.stderr.write('Stream successfully ')
  assert.equal(capture.isActive(), false)
  child.stderr.write('created.')
  assert.equal(capture.isActive(), true)
  assert.equal(starts, 1)
  assert.equal(dataEvents, 0)
  await capture.stop()
})
