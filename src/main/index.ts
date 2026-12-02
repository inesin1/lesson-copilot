import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import {
  app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, screen, shell,
  type IpcMainEvent, type IpcMainInvokeEvent,
} from 'electron'
import { AudioTee, type AudioTeeEvents } from 'audiotee'
import { LinuxAudio } from './audio/linux-audio.js'
import { VadSegmenter } from './audio/wav.js'
import { StudentStore } from './storage.js'
import { loadApiKey, saveApiKey } from './api-key.js'
import { checkForUpdate, downloadInstaller, verifyInstaller, type UpdateOffer } from './updates.js'
import { findCurrentOrUpcomingLesson } from './calendar.js'
import { askTutor, generateSummaryAndHomework, getApiKey, requireApiKey, transcribeAudio } from './copilot/openrouter.js'
import { AppMessageError, isLocale, t } from '../shared/i18n.cjs'
import type { CalendarSyncResult, Locale, LocalizedMessage, TutorAction, Utterance } from '../shared/types.js'

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const APP_NAME = 'Lesson Copilot'
const platform = process.platform
const RENDERER = path.join(PROJECT_ROOT, 'src', 'renderer', 'index.html')
app.setName(APP_NAME)
dotenv.config({ path: path.join(app.isPackaged ? app.getPath('userData') : PROJECT_ROOT, '.env') })
if (!app.requestSingleInstanceLock()) app.exit(0)

let store: StudentStore
let win: BrowserWindow | null = null
interface NativeAudio {
  on<Event extends keyof AudioTeeEvents>(event: Event, listener: AudioTeeEvents[Event]): unknown
  once<Event extends keyof AudioTeeEvents>(event: Event, listener: AudioTeeEvents[Event]): unknown
  isActive(): boolean
  start(): Promise<void>
  stop(): Promise<void>
}

let nativeAudio: NativeAudio | null = null
let calendarTimer: NodeJS.Timeout | undefined
let calendarRequest: Promise<CalendarSyncResult> | null = null
let lastCalendarSync: CalendarSyncResult = { configured: false, lesson: null }
let recording: 'idle' | 'starting' | 'active' | 'stopping' = 'idle'
let micAvailable = false
let systemAvailable = false
let systemPcm = Buffer.alloc(0)
let activeStudentId = ''
let manualSelection = false
let tutorBusy = false
let automaticAnswers = false
let automaticAnswerController: AbortController | undefined
let quitting = false
let rendererVersion = 0
let update: UpdateOffer | undefined
let downloadedInstaller: string | undefined
let updateCheck: Promise<void> | undefined
let updateDownload: Promise<string> | undefined
let updateTimer: NodeJS.Timeout | undefined
let locale: Locale = 'en'
const calendarUrl = process.env.CALENDAR_ICAL_URL?.trim() || process.env.GOOGLE_CALENDAR_ICAL_URL?.trim()

function loadLocale(): Locale {
  try {
    const preferences = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'preferences.json'), 'utf8'))
    if (isLocale(preferences?.locale)) return preferences.locale
  } catch { /* Use the default locale on first launch or if preferences are unreadable. */ }
  return 'en'
}

function saveLocale(next: Locale): void {
  const directory = app.getPath('userData')
  const temporary = path.join(directory, 'preferences.json.tmp')
  try {
    fs.mkdirSync(directory, { recursive: true })
    fs.writeFileSync(temporary, JSON.stringify({ locale: next }) + '\n', { mode: 0o600 })
    fs.renameSync(temporary, path.join(directory, 'preferences.json'))
  } catch {
    throw new AppMessageError('preferencesSaveFailed')
  }
  locale = next
}

function newLesson() {
  return {
    controller: new AbortController(),
    transcript: [] as Utterance[],
    notes: '',
    started: false,
    saved: false,
    inFlight: 0,
    nextLane: 0,
    tail: Promise.resolve(),
    lanes: [Promise.resolve(), Promise.resolve(), Promise.resolve()],
  }
}

let lesson = newLesson()
const status = (key: string, params?: LocalizedMessage['params']) => emit('status', { key, params })
const messageOf = (error: unknown): LocalizedMessage =>
  error instanceof AppMessageError ? error.payload : { key: 'unexpectedError' }
const reportError = (error: unknown) => emit('status', messageOf(error))

function emit(channel: string, payload?: unknown): void {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload)
}

function getState() {
  return {
    locale,
    platform,
    keyConfigured: Boolean(getApiKey()),
    updatesEnabled: app.isPackaged,
    update: update ? { version: update.version, downloaded: Boolean(downloadedInstaller) } : null,
    students: store.getAll(),
    activeStudentId,
    classroomNotes: lesson.notes,
    transcript: lesson.transcript.slice(-100),
    hasLesson: lesson.started || lesson.saved || lesson.notes.length > 0,
    lessonStarted: lesson.started,
    isRecording: recording === 'active',
    recordingBusy: recording === 'starting' || recording === 'stopping',
    tutorBusy,
    automaticAnswers,
    summarySaved: lesson.saved,
    calendar: lastCalendarSync,
  }
}

function broadcastState(): void {
  emit('state-sync', getState())
}

async function refreshUpdates(): Promise<void> {
  if (!app.isPackaged || updateDownload) return
  updateCheck ??= (async () => {
    const latest = await checkForUpdate(app.getVersion())
    if (latest?.name !== update?.name || latest?.sha256 !== update?.sha256) downloadedInstaller = undefined
    update = latest
    broadcastState()
  })().finally(() => { updateCheck = undefined })
  await updateCheck
}

function resetLesson(): void {
  lesson.controller.abort()
  lesson = newLesson()
  studentVad.reset()
  teacherVad.reset()
  emit('lesson-reset')
}

function contextLocked(): boolean {
  return recording !== 'idle' || tutorBusy
}

function ensureCanSwitch(): void {
  if (contextLocked()) throw new AppMessageError('pauseToSwitch')
}

function switchStudent(id: string): void {
  if (activeStudentId === id) return
  resetLesson()
  activeStudentId = id
}

function handleAudioSegment(speaker: Utterance['speaker'], wav: Buffer): void {
  const current = lesson
  if (current.inFlight >= 12) {
    status('transcriptOverloaded')
    return
  }
  const time = new Date().toISOString()
  const student = store.getById(activeStudentId)
  const context = student && { subject: student.subject, topic: student.currentTopic }
  const signal = current.controller.signal
  const lane = current.nextLane++ % current.lanes.length
  current.inFlight++
  const result = current.lanes[lane].then(async () => {
    if (signal.aborted) return ''
    try {
      return await transcribeAudio(wav, signal, context)
    } catch (error) {
      if (!signal.aborted) reportError(error)
      return ''
    }
  })
  current.lanes[lane] = result.then(() => {})
  current.tail = Promise.all([current.tail, result]).then(([, text]) => {
    current.inFlight--
    if (signal.aborted || !text) return
    const entry = { speaker, text, time }
    current.transcript.push(entry)
    emit('transcript-line', entry)
    if (entry.speaker === 'student' && /[?？]/u.test(entry.text)) {
      void answerStudentQuestion(current)
    }
  })
}

const studentVad = new VadSegmenter((wav) => handleAudioSegment('student', wav))
const teacherVad = new VadSegmenter((wav) => handleAudioSegment('teacher', wav))

function recordingStatus(): string {
  if (recording !== 'active') return lesson.started ? 'paused' : 'ready'
  if (systemAvailable && micAvailable) return 'recordingBoth'
  return micAvailable ? 'recordingMic' : 'recordingSystem'
}

function flushSystemAudio(): void {
  const pcmLength = systemPcm.length - systemPcm.length % 2
  if (pcmLength) studentVad.push(systemPcm.subarray(0, pcmLength))
  systemPcm = Buffer.alloc(0)
  studentVad.flush()
}

function loseSystemAudio(): void {
  if (recording !== 'active' || !systemAvailable) return
  systemAvailable = false
  flushSystemAudio()
  if (micAvailable) status('systemAudioLost')
  else void stopRecording('recordingInterrupted')
}

async function startNativeAudio(): Promise<void> {
  const tap: NativeAudio = platform === 'darwin'
    ? new AudioTee({ sampleRate: 16000, chunkDurationMs: 250 })
    : new LinuxAudio()
  nativeAudio = tap
  systemPcm = Buffer.alloc(0)
  function receive(data: Buffer) {
    // stdout may split a PCM frame across multiple reads.
    systemPcm = Buffer.concat([systemPcm, data])
    while (systemPcm.length >= 8000) {
      studentVad.push(systemPcm.subarray(0, 8000))
      systemPcm = systemPcm.subarray(8000)
    }
  }
  const started = new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out starting system audio')), 7000)
    const fail = (error: Error) => {
      clearTimeout(timeout)
      reject(error)
      if (nativeAudio === tap && recording === 'active' && systemAvailable) {
        loseSystemAudio()
        if (nativeAudio === tap) void tap.stop().catch(reportError)
      }
    }
    tap.on('error', fail)
    tap.on('stop', () => fail(new Error('System audio capture stopped')))
    tap.once('start', () => {
      clearTimeout(timeout)
      resolve()
    })
    tap.on('data', ({ data }) => {
      if (nativeAudio === tap && recording === 'active' && systemAvailable) receive(data)
    })
    void tap.start().catch(fail)
  })
  try {
    await started
    if (!tap.isActive()) throw new Error('System audio capture exited during startup')
    systemAvailable = true
  } catch (error) {
    nativeAudio = null
    await tap.stop()
    throw error
  }
}

async function stopRecording(finalStatus = 'paused'): Promise<void> {
  if (recording !== 'active') return
  recording = 'stopping'
  automaticAnswerController?.abort()
  const tap = nativeAudio
  nativeAudio = null
  flushSystemAudio()
  teacherVad.flush()
  broadcastState()
  try {
    await tap?.stop()
  } finally {
    recording = 'idle'
    systemAvailable = false
    micAvailable = false
    broadcastState()
    status(finalStatus)
  }
}

async function setRecording(active: boolean, mic: boolean, system: boolean): Promise<void> {
  if (!active) {
    await stopRecording()
    return
  }
  if (recording !== 'idle') return
  if (!activeStudentId) throw new AppMessageError('selectStudentFirst')
  if (tutorBusy) throw new AppMessageError('waitForCopilot')
  if (lesson.saved) throw new AppMessageError('lessonAlreadySaved')
  requireApiKey()
  micAvailable = mic
  recording = 'starting'
  broadcastState()
  const startingWindow = win
  const startingRenderer = rendererVersion
  if (platform === 'win32') {
    systemAvailable = system
  } else if (platform === 'darwin' || platform === 'linux') {
    try {
      await startNativeAudio()
    } catch { /* Keep the available microphone channel. */ }
  }
  const rendererClosed = win !== startingWindow || !win || startingRenderer !== rendererVersion
  if (rendererClosed || quitting || (!micAvailable && !systemAvailable)) {
    const tap = nativeAudio
    nativeAudio = null
    await tap?.stop()
    recording = 'idle'
    micAvailable = false
    systemAvailable = false
    broadcastState()
    throw new AppMessageError('recordingFailed')
  }
  lesson.started = true
  recording = 'active'
  broadcastState()
  status(systemAvailable ? recordingStatus() : 'systemAudioUnavailable')
}

async function syncCalendarNow(explicit = false): Promise<CalendarSyncResult> {
  if (!calendarUrl) return lastCalendarSync
  if (!calendarRequest) {
    calendarRequest = (async () => {
      try {
        const event = await findCurrentOrUpcomingLesson(calendarUrl, store.getAll(), process.env.CALENDAR_KEYWORDS)
        if (!event) return { configured: true, lesson: null }
        const matched = store.matchFromCalendar(event.title, event.description, event.extractedName)
        return {
          configured: true,
          lesson: {
            title: event.title,
            status: event.status,
            startsAt: event.start.toISOString(),
            endsAt: event.end.toISOString(),
            extractedName: event.extractedName,
            matchedStudentId: matched?.id ?? null,
            matchedStudentName: matched?.name ?? null,
          },
        }
      } catch (error) {
        return { configured: true, lesson: null, error: messageOf(error) }
      }
    })().finally(() => { calendarRequest = null })
  }

  const previousStudent = activeStudentId
  lastCalendarSync = await calendarRequest
  const matchedId = lastCalendarSync.lesson?.matchedStudentId
  if (
    matchedId && store.getById(matchedId) && matchedId !== activeStudentId && previousStudent === activeStudentId &&
    !contextLocked() && (!manualSelection || explicit) && !lesson.started && !lesson.saved && !lesson.notes
  ) {
    switchStudent(matchedId)
    status('calendarSelected', { name: lastCalendarSync.lesson?.matchedStudentName ?? '' })
  }
  broadcastState()
  return lastCalendarSync
}

async function captureScreen(window: BrowserWindow): Promise<string> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const visible = window.isVisible()
  if (visible) window.hide()
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1600, height: 1000 },
    })
    const source = sources.find((item) => item.display_id === String(display.id))
      ?? (sources.length === 1 ? sources[0] : undefined)
    if (!source || source.thumbnail.isEmpty()) {
      throw new AppMessageError('screenshotFailed')
    }
    return source.thumbnail.toDataURL()
  } catch {
    throw new AppMessageError('screenshotFailed')
  } finally {
    if (visible && !window.isDestroyed()) window.showInactive()
  }
}

const shortcutActions: Record<string, TutorAction> = {
  'CommandOrControl+Shift+1': 'topics',
  'CommandOrControl+Shift+2': 'exercise',
  'CommandOrControl+Shift+3': 'errors',
  'CommandOrControl+Shift+4': 'explain',
  'CommandOrControl+Shift+5': 'summary_hw',
  'CommandOrControl+Shift+S': 'screen',
}

function tutorTranscript(entries: Utterance[]): string {
  return entries.map((entry) => `[${entry.speaker === 'student' ? 'Student' : 'Teacher'}]: ${entry.text}`).join('\n')
}

async function answerStudentQuestion(current: typeof lesson): Promise<void> {
  if (!automaticAnswers || tutorBusy || recording !== 'active' || !win) return
  const student = store.getById(activeStudentId)
  if (!student) return

  automaticAnswerController?.abort()
  const controller = new AbortController()
  automaticAnswerController = controller
  const signal = AbortSignal.any([controller.signal, current.controller.signal])
  try {
    const answer = await askTutor('custom', student, tutorTranscript(current.transcript.slice(-8)), current.notes, locale, signal, {
      customQuestion: 'Draft a spoken reply to the question in the final student turn. Start with the answer, use at most two short sentences, and include an example only if needed. If the turn has no lesson question or only asks about call logistics, return exactly <skip>.',
    })
    if (!signal.aborted && answer !== '<skip>') {
      emit('tutor-answer', { answer, meta: { key: 'automaticAnswer' } })
    }
  } catch (error) {
    if (!signal.aborted) reportError(error)
  } finally {
    if (automaticAnswerController === controller) automaticAnswerController = undefined
  }
}

async function runTutorAction(action: TutorAction, question?: string): Promise<void> {
  const window = win
  if (!window || tutorBusy) return
  const student = store.getById(activeStudentId)
  if (!student) return status('selectStudentFirst')
  const summary = action === 'summary_hw'
  if (summary && recording !== 'idle') return status('pauseForRecap')
  if (summary && lesson.saved) return status('lessonAlreadySaved')
  if (recording === 'starting' || recording === 'stopping') return status('recordingChanging')
  if (action === 'custom' && !question?.trim()) return
  if (action === 'errors' && !lesson.transcript.slice(-60).some((entry) => entry.speaker === 'student')) {
    return status('noStudentSpeech')
  }

  const current = lesson
  const notes = current.notes
  const requestLocale = locale
  const signal = current.controller.signal
  automaticAnswerController?.abort()
  tutorBusy = true
  broadcastState()
  try {
    requireApiKey()
    if (summary) {
      status(current.inFlight ? 'finishingTranscript' : 'preparingRecap')
      await current.tail
      if (signal.aborted) return
      if (!current.transcript.length && !notes && !student.currentTopic) {
        throw new AppMessageError('recapNeedsContext')
      }
      status('preparingRecap')
    } else {
      status('preparingAnswer')
    }
    const transcript = tutorTranscript(summary ? current.transcript : current.transcript.slice(-60))

    if (summary) {
      const result = await generateSummaryAndHomework(student, transcript, notes, requestLocale, signal)
      if (signal.aborted) return
      const now = new Date()
      const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map((part) => String(part).padStart(2, '0')).join('-')
      store.appendLessonNote(student.id, {
        date,
        topic: student.currentTopic || student.subject || t(requestLocale, { key: 'untitledLesson' }),
        summary: result.internalSummary,
        homework: result.chatMessage,
        topErrors: result.topErrors,
      })
      current.saved = true
      const copied = await clipboard.writeText(result.chatMessage).then(() => true, () => false)
      emit('tutor-answer', {
        answer: result.chatMessage,
        meta: copied ? { key: 'recapCopied', params: { name: student.name } } : { key: 'recapSavedNotCopied' },
      })
      status('recapSaved')
    } else {
      const screenshotDataUrl = action === 'screen' ? await captureScreen(window) : undefined
      const answer = await askTutor(action, student, transcript, notes, requestLocale, signal, {
        screenshotDataUrl, customQuestion: question,
      })
      if (signal.aborted) return
      emit('tutor-answer', { answer })
      status(recordingStatus())
    }
  } catch (error) {
    if (!signal.aborted) reportError(error)
  } finally {
    tutorBusy = false
    broadcastState()
  }
}

async function grabClipboardIntoContext(): Promise<void> {
  if (!activeStudentId) return status('selectStudentFirst')
  const current = lesson
  const text = (await clipboard.readText()).trim()
  if (current !== lesson) return
  if (!text) return status('clipboardEmpty')
  lesson.notes = [lesson.notes, text].filter(Boolean).join('\n---\n').slice(-6000)
  broadcastState()
  status('notesAdded')
}

function createOverlay(): void {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea
  const window = new BrowserWindow({
    width: Math.min(width, 440),
    height: Math.min(height, 480),
    minWidth: 375,
    minHeight: 420,
    x: x + Math.max(0, width - 460),
    y: y + Math.min(20, Math.max(0, height - 480)),
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: true,
    webPreferences: {
      preload: path.join(PROJECT_ROOT, 'src', 'preload', 'index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  win = window
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  const session = window.webContents.session
  session.setPermissionCheckHandler((contents, permission, _origin, details) =>
    contents === window.webContents && details.isMainFrame &&
    ((permission === 'media' && details.mediaType === 'audio') ||
      (permission === 'display-capture' && platform === 'win32')))
  session.setPermissionRequestHandler((contents, permission, callback, details) =>
    callback(contents === window.webContents && details.isMainFrame &&
      ((permission === 'media' && 'mediaTypes' in details && !!details.mediaTypes?.length &&
        details.mediaTypes.every((type) => type === 'audio')) ||
        (permission === 'display-capture' && platform === 'win32'))))
  if (platform === 'win32') {
    session.setDisplayMediaRequestHandler((request, callback) => {
      if (window.isDestroyed() || request.frame !== window.webContents.mainFrame ||
          !request.userGesture || !request.audioRequested || !request.videoRequested || recording !== 'idle') {
        callback(null)
        return
      }
      const displayId = String(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id)
      void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then((sources) => {
        const source = sources.find((candidate) => candidate.display_id === displayId) ?? sources[0]
        callback(source && !window.isDestroyed() ? { video: source, audio: 'loopback' } : null)
      }, () => callback(null))
    })
  }
  if (platform === 'darwin' || platform === 'win32') window.setContentProtection(true)
  if (platform === 'darwin') {
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    window.setAlwaysOnTop(true, 'floating')
  }
  const stopOnRendererChange = () => {
    rendererVersion++
    void stopRecording()
  }
  window.webContents.on('render-process-gone', stopOnRendererChange)
  window.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) stopOnRendererChange()
  })
  window.on('closed', () => {
    win = null
    void stopRecording()
  })
  void window.loadFile(RENDERER).catch((error: unknown) => {
    dialog.showErrorBox(APP_NAME, t(locale, messageOf(error)))
    app.quit()
  })
}

function hideOverlay(): void {
  if (platform === 'darwin') win?.hide()
  else win?.minimize()
}

function showOverlay(): void {
  if (win?.isMinimized()) win.restore()
  else win?.showInactive()
}

function registerShortcuts(): void {
  const shortcuts: Record<string, () => void> = {
    'CommandOrControl+Shift+H': () => {
      if (win?.isVisible() && !win.isMinimized()) hideOverlay()
      else showOverlay()
    },
    'CommandOrControl+Shift+B': () => void grabClipboardIntoContext().catch((error) => reportError(error)),
  }
  for (const [key, action] of Object.entries(shortcutActions)) {
    shortcuts[key] = () => {
      if (action !== 'screen' && win && (!win.isVisible() || win.isMinimized())) showOverlay()
      void runTutorAction(action).finally(() => {
        if (action === 'screen' && win && (!win.isVisible() || win.isMinimized())) showOverlay()
      })
    }
  }
  const unavailable = Object.entries(shortcuts).filter(([key, handler]) => !globalShortcut.register(key, handler))
  if (unavailable.length) status('shortcutsUnavailable', { keys: unavailable.map(([key]) => key.split('+').at(-1)).join(', ') })
}

function fromOverlay(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return event.sender === win?.webContents && event.senderFrame === event.sender.mainFrame
}

function handle<Args extends unknown[], Result>(channel: string, handler: (...args: Args) => Result): void {
  ipcMain.handle(channel, (event, ...args: Args) => {
    if (!fromOverlay(event)) throw new AppMessageError('invalidRequest')
    return handler(...args)
  })
}

handle('get-state', getState)
handle('check-for-update', async () => {
  if (!app.isPackaged) return
  await refreshUpdates()
  if (!update) status('updateCurrent')
})
handle('download-update', async () => {
  const offer = update
  if (!app.isPackaged || !offer) return
  updateDownload ??= downloadInstaller(path.join(app.getPath('userData'), 'updates'), offer)
    .finally(() => { updateDownload = undefined })
  const installer = await updateDownload
  if (update?.name === offer.name && update.sha256 === offer.sha256) {
    downloadedInstaller = installer
    broadcastState()
  }
})
handle('open-update', async () => {
  ensureCanSwitch()
  if (!app.isPackaged || !update || !downloadedInstaller) return
  const installer = downloadedInstaller
  const offer = update
  if (!await verifyInstaller(installer, offer)) {
    if (downloadedInstaller === installer) downloadedInstaller = undefined
    broadcastState()
    throw new AppMessageError('updateVerificationFailed')
  }
  ensureCanSwitch()
  if (platform === 'linux') {
    shell.showItemInFolder(installer)
  } else if (await shell.openPath(installer)) {
    throw new AppMessageError('updateOpenFailed')
  }
})
handle('save-api-key', (key: unknown) => {
  ensureCanSwitch()
  saveApiKey(app.getPath('userData'), key)
  broadcastState()
  status('apiKeySaved')
})
handle('open-key-page', () => shell.openExternal('https://openrouter.ai/keys'))
handle('set-locale', (next: unknown) => {
  if (!isLocale(next)) throw new AppMessageError('invalidRequest')
  if (next !== locale) saveLocale(next)
  broadcastState()
})
handle('confirm', async (message: string) => {
  if (!win || typeof message !== 'string' || message.length > 500) return false
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', message, buttons: [t(locale, { key: 'cancel' }), t(locale, { key: 'continue' })], defaultId: 0, cancelId: 0,
  })
  return response === 1
})
handle('select-student', (id: string) => {
  ensureCanSwitch()
  if (!store.getById(id)) throw new AppMessageError('studentNotFound')
  manualSelection = true
  switchStudent(id)
  broadcastState()
})
handle('save-student', (input: Parameters<StudentStore['upsert']>[0]) => {
  if (!input?.id || input.id !== activeStudentId) ensureCanSwitch()
  const saved = store.upsert(input)
  if (saved.id !== activeStudentId) {
    manualSelection = true
    switchStudent(saved.id)
  }
  broadcastState()
})
handle('delete-student', (id: string) => {
  ensureCanSwitch()
  if (store.delete(id) && activeStudentId === id) switchStudent(store.getAll()[0]?.id ?? '')
  broadcastState()
})
handle('update-topic', (id: string, topic: string) => {
  const student = store.getById(id)
  if (!student || typeof topic !== 'string') throw new AppMessageError('topicSaveFailed')
  store.upsert({ id, name: student.name, currentTopic: topic })
  broadcastState()
})
handle('new-lesson', () => {
  ensureCanSwitch()
  resetLesson()
  manualSelection = false
  broadcastState()
  status('newLessonReady')
  void syncCalendarNow()
})
handle('sync-calendar', () => syncCalendarNow(true))
handle('grab-clipboard-context', grabClipboardIntoContext)
handle('clear-clipboard-context', () => {
  lesson.notes = ''
  broadcastState()
})
handle('copy-text', async (text: string) => {
  if (typeof text !== 'string') throw new AppMessageError('invalidRequest')
  await clipboard.writeText(text)
  status('copied')
})
handle('set-recording', (active: boolean, mic: boolean, system: boolean) => {
  if (typeof active !== 'boolean' || typeof mic !== 'boolean' || typeof system !== 'boolean') {
    throw new AppMessageError('invalidRequest')
  }
  return setRecording(active, mic, system)
})
handle('set-automatic-answers', (enabled: unknown) => {
  if (typeof enabled !== 'boolean') throw new AppMessageError('invalidRequest')
  automaticAnswers = enabled
  if (!enabled) automaticAnswerController?.abort()
  broadcastState()
})
handle('system-ended', () => {
  if (platform === 'win32') loseSystemAudio()
})
handle('mic-ended', () => {
  micAvailable = false
  if (recording !== 'active') return
  teacherVad.flush()
  if (systemAvailable) status('micLost')
  else void stopRecording('recordingInterrupted')
})
handle('trigger-action', (action: TutorAction, question?: string) => {
  if (
    !(action === 'custom' || Object.values(shortcutActions).includes(action)) ||
    (question !== undefined && (typeof question !== 'string' || question.length > 3000))
  ) throw new AppMessageError('invalidRequest')
  return runTutorAction(action, question)
})

function receivePcm(event: IpcMainEvent, pcm: unknown, enabled: boolean, segmenter: VadSegmenter): void {
  if (!fromOverlay(event) || recording !== 'active' || !enabled) return
  if (pcm instanceof Uint8Array && pcm.byteLength <= 8192 && pcm.byteLength % 2 === 0) {
    segmenter.push(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength))
  }
}
ipcMain.on('mic-pcm', (event, pcm: unknown) => receivePcm(event, pcm, micAvailable, teacherVad))
ipcMain.on('system-pcm', (event, pcm: unknown) =>
  receivePcm(event, pcm, platform === 'win32' && systemAvailable, studentVad))
ipcMain.on('hide-window', (event) => { if (fromOverlay(event)) hideOverlay() })
ipcMain.on('quit-app', (event) => { if (fromOverlay(event)) app.quit() })

app.whenReady().then(() => {
  try {
    locale = loadLocale()
    const userData = app.getPath('userData')
    loadApiKey(userData)
    store = new StudentStore(app.isPackaged ? userData : PROJECT_ROOT)
    activeStudentId = store.getAll()[0]?.id ?? ''
    lastCalendarSync.configured = Boolean(calendarUrl)
    createOverlay()
    win?.webContents.once('did-finish-load', registerShortcuts)
    void syncCalendarNow()
    if (app.isPackaged) {
      void refreshUpdates().catch(() => {})
      updateTimer = setInterval(() => void refreshUpdates().catch(() => {}), 6 * 60 * 60 * 1000)
    }
    calendarTimer = setInterval(() => void syncCalendarNow(), 5 * 60 * 1000)
  } catch (error) {
    dialog.showErrorBox(APP_NAME, t(locale, messageOf(error)))
    app.quit()
  }
})

app.on('activate', showOverlay)
app.on('second-instance', showOverlay)
app.on('window-all-closed', () => app.quit())
app.on('before-quit', (event) => {
  if (!quitting) {
    quitting = true
    clearInterval(calendarTimer)
    clearInterval(updateTimer)
    lesson.controller.abort()
    if (nativeAudio) {
      event.preventDefault()
      void nativeAudio.stop().finally(() => app.quit())
    }
  }
})
app.on('will-quit', () => globalShortcut.unregisterAll())
