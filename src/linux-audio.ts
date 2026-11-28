import { EventEmitter } from 'node:events'
import { spawn, type ChildProcessByStdio } from 'node:child_process'
import type { Readable } from 'node:stream'

type AudioChild = ChildProcessByStdio<null, Readable, Readable>
type SpawnAudio = (command: string, args: string[]) => AudioChild
const READY_MARKER = 'Stream successfully created.'

/** Captures the default playback monitor through the PulseAudio client interface. */
export class LinuxAudio extends EventEmitter {
  private child: AudioChild | null = null
  private active = false
  private stopping = false
  private stopPromise: Promise<void> | null = null
  private killTimer: NodeJS.Timeout | null = null
  private stderrTail = ''

  constructor(private readonly spawnAudio: SpawnAudio = (command, args) =>
    spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LC_ALL: 'C' } })) {
    super()
  }

  isActive(): boolean {
    return this.active
  }

  async start(): Promise<void> {
    if (this.child) throw new Error('Linux audio capture is already running')
    this.stopping = false
    this.active = false
    this.stderrTail = ''
    const child = this.spawnAudio('parec', [
      '--device=@DEFAULT_MONITOR@', '--format=s16le', '--rate=16000', '--channels=1', '--raw',
      '--verbose', '--latency-msec=200',
    ])
    this.child = child
    child.stdout.on('data', (data: Buffer) => {
      if (this.child !== child || this.stopping) return
      this.markReady()
      this.emit('data', { data: Buffer.from(data) })
    })
    child.stderr.on('data', (chunk: Buffer) => {
      if (this.child !== child || this.stopping) return
      const text = this.stderrTail + chunk.toString('utf8')
      if (text.includes(READY_MARKER)) this.markReady()
      this.stderrTail = text.slice(-READY_MARKER.length)
    })
    child.on('error', (error) => this.fail(child, error))
    child.on('close', (code, signal) => {
      if (this.child !== child) return
      if (this.killTimer) clearTimeout(this.killTimer)
      this.killTimer = null
      this.child = null
      const wasStopping = this.stopping
      this.active = false
      this.stopping = false
      if (!wasStopping && !this.stopPromise) {
        this.reportError(new Error(`parec exited (${signal || code || 'unknown'})`))
      }
      this.emit('stop')
    })
    await new Promise<void>((resolve, reject) => {
      const onSpawn = () => { cleanup(); resolve() }
      const onError = (error: Error) => {
        cleanup()
        if (this.child === child) this.child = null
        reject(error)
      }
      const onClose = () => {
        cleanup()
        reject(new Error('parec exited before startup completed'))
      }
      const cleanup = () => {
        child.off('spawn', onSpawn)
        child.off('error', onError)
        child.off('close', onClose)
      }
      child.once('spawn', onSpawn)
      child.once('error', onError)
      child.once('close', onClose)
    }).catch(async (error: Error) => {
      await this.stop()
      throw error
    })
  }

  async stop(): Promise<void> {
    if (this.stopPromise) return this.stopPromise
    const child = this.child
    if (!child) return
    this.stopping = true
    this.active = false
    this.stopPromise = new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) {
        this.child = null
        resolve()
        return
      }
      child.once('close', () => resolve())
      child.kill('SIGTERM')
      if (this.child === child) {
        this.killTimer = setTimeout(() => {
          if (this.child !== child) return
          child.kill('SIGKILL')
          if (this.child === child) this.killTimer = setTimeout(resolve, 1000)
        }, 1000)
      }
    }).finally(() => {
      if (this.killTimer) clearTimeout(this.killTimer)
      this.killTimer = null
      this.stopPromise = null
      if (this.child === child) this.child = null
      this.stopping = false
    })
    return this.stopPromise
  }

  private fail(child: AudioChild, error: Error): void {
    if (this.child !== child) return
    if (!this.stopping) this.reportError(error)
  }

  private reportError(error: Error): void {
    if (this.listenerCount('error')) this.emit('error', error)
  }

  private markReady(): void {
    if (this.active) return
    this.active = true
    this.emit('start')
  }
}
