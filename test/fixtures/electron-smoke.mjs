import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, clipboard, safeStorage } from 'electron'
import { AudioTee } from 'audiotee'
import { LinuxAudio } from './dist/main/audio/linux-audio.js'

const platform = process.platform
const fail = (error) => {
  console.error(error)
  app.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)
setTimeout(() => fail(new Error('Electron smoke timed out')), 35000).unref()

app.setPath('userData', fileURLToPath(new URL('./profile', import.meta.url)))
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
delete process.env.OPENROUTER_API_KEY
delete process.env.STT_MODEL
delete process.env.TUTOR_MODEL
safeStorage.isEncryptionAvailable = () => true
safeStorage.getSelectedStorageBackend = () => 'test-keyring'
safeStorage.encryptString = () => Buffer.from('encrypted-test-value')
delete process.env.CALENDAR_ICAL_URL
delete process.env.GOOGLE_CALENDAR_ICAL_URL

let copied
let transcribedText = 'Practice a short example.'
let automaticRequests = 0
clipboard.writeText = async (text) => { copied = text }
let nativeAudio
let systemUnavailable = false
const Capture = platform === 'darwin' ? AudioTee : LinuxAudio
Capture.prototype.start = async function () {
  nativeAudio = this
  if (systemUnavailable) throw new Error('Test audio unavailable')
  this.emit('start')
}
Capture.prototype.stop = async () => {}
Capture.prototype.isActive = () => true

globalThis.fetch = async (url, { body }) => {
  const request = JSON.parse(body)
  if (url.endsWith('/responses')) {
    assert.deepEqual(request.models, ['google/gemini-3.1-flash-lite', 'mistralai/voxtral-small-24b-2507'])
    const audio = request.input[0].content[1].input_audio
    assert.equal(audio.format, 'wav')
    const wav = Buffer.from(audio.data, 'base64')
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.equal(wav.readUInt32LE(24), 16000)
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: transcribedText }] }],
    })
  }
  assert.deepEqual(request.models, ['google/gemini-3.1-flash-lite', 'openai/gpt-4.1-mini'])
  if (!request.response_format) {
    automaticRequests++
    assert.match(request.messages[1].content, /\[Student\]: Why do we use a loop\?/)
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'A loop repeats a block of code.' } }] })
  }
  return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
    chatMessage: 'Practice a short example.',
    internalSummary: 'Practiced an example.',
    topErrors: [],
  }) } }] })
}

await import('./dist/main/index.js')
void app.whenReady().then(async () => {
  const window = BrowserWindow.getAllWindows()[0]
  if (window.webContents.isLoading()) {
    await new Promise((resolve) => window.webContents.once('did-finish-load', resolve))
  }
  const evaluate = (source) => window.webContents.executeJavaScript(source, true)
  async function until(condition) {
    for (let attempt = 0; attempt < 140; attempt++) {
      if (await evaluate(condition)) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const status = await evaluate("document.querySelector('#statusText')?.textContent")
    throw new Error(`Timed out waiting for ${condition}. Status: ${status}`)
  }

  await until("document.querySelector('#settingsDialog').open")
  await evaluate("document.querySelector('#apiKeyInput').value='invalid key'; document.querySelector('#settingsForm').requestSubmit(); true")
  await until("document.querySelector('#settingsError').textContent.includes('valid OpenRouter')")
  await evaluate("document.querySelector('#apiKeyInput').value='offline-smoke-test'; document.querySelector('#settingsForm').requestSubmit(); true")
  await until("!document.querySelector('#settingsDialog').open")
  const configured = await evaluate('window.api.getState()')
  assert.equal(configured.keyConfigured, true)
  assert.equal(JSON.stringify(configured).includes('offline-smoke-test'), false)
  assert.deepEqual(JSON.parse(readFileSync(new URL('./profile/openrouter-key.json', import.meta.url), 'utf8')), {
    encrypted: true,
    value: Buffer.from('encrypted-test-value').toString('base64'),
  })
  await until("document.querySelector('#studentSelect').options.length > 0")
  assert.equal((await evaluate('window.api.getState()')).platform, platform)
  assert.match(await evaluate('document.querySelector(".tool-button kbd").textContent'),
    platform === 'darwin' ? /⌘⇧/ : /Ctrl.*Shift/)

  await evaluate(`(async () => {
    await window.api.saveStudent({ name: 'Jamie', subject: 'Programming', currentTopic: 'Loops' });
    const audio = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const track of audio.getTracks()) track.stop();

    async function tone(silent = false) {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      const gain = context.createGain();
      gain.gain.value = silent ? 0 : 1;
      oscillator.connect(gain).connect(destination);
      oscillator.start();
      await context.resume();
      destination.stream.getTracks()[0].addEventListener('ended', () => context.close(), { once: true });
      return destination.stream;
    }

    navigator.mediaDevices.getUserMedia = () => tone();
    navigator.mediaDevices.getDisplayMedia = async () => {
      if (window.testSystemUnavailable) throw new Error('Test loopback unavailable');
      const audio = await tone(true);
      const canvas = document.createElement('canvas');
      canvas.getContext('2d').fillRect(0, 0, canvas.width, canvas.height);
      window.testVideoTrack = canvas.captureStream(1).getVideoTracks()[0];
      audio.addTrack(window.testVideoTrack);
      return audio;
    };
    document.querySelector('#recBtn').click();
    return true;
  })()`)
  await until("document.querySelector('#statusText').textContent.includes('microphone and system audio')")
  if (platform === 'win32') {
    assert.equal(await evaluate('window.testVideoTrack.readyState'), 'ended')
  }

  async function sendStudentClip(text) {
    transcribedText = text
    if (platform === 'win32') {
      await evaluate(`window.api.sendSystemPcm(new Int16Array(4000).fill(1200).buffer);
        for (let i = 0; i < 6; i++) window.api.sendSystemPcm(new Int16Array(4000).buffer); true`)
    } else {
      const sound = Buffer.alloc(8000)
      for (let offset = 0; offset < sound.length; offset += 2) sound.writeInt16LE(1200, offset)
      nativeAudio.emit('data', { data: sound.subarray(0, 3287) })
      nativeAudio.emit('data', { data: sound.subarray(3287) })
      nativeAudio.emit('data', { data: Buffer.alloc(48000) })
    }
    await until(`document.querySelector('#transcript').textContent.includes(${JSON.stringify(text)})`)
  }

  assert.equal((await evaluate('window.api.getState()')).automaticAnswers, false)
  await sendStudentClip('Can we use a loop?')
  assert.equal(automaticRequests, 0)
  await evaluate("document.querySelector('#automaticAnswers').click(); true")
  await until("(async () => (await window.api.getState()).automaticAnswers)()")
  await sendStudentClip("I think it's a loop.")
  assert.equal(automaticRequests, 0)
  await sendStudentClip('Why do we use a loop?')
  await until("document.querySelector('#answerMeta').textContent === 'Suggested reply'")
  await until("document.querySelector('#answer').textContent.includes('A loop repeats a block of code.')")
  assert.equal(automaticRequests, 1)
  transcribedText = 'Practice a short example.'
  await new Promise((resolve) => setTimeout(resolve, 900))
  await evaluate("document.querySelector('#recBtn').click(); true")
  await until("(async () => { const state = await window.api.getState(); return !state.recordingBusy && state.transcript.length === 4 })()")
  const { transcript } = await evaluate('window.api.getState()')
  assert.deepEqual(transcript.map(({ speaker }) => speaker).sort(), ['student', 'student', 'student', 'teacher'])

  systemUnavailable = true
  await evaluate("window.testSystemUnavailable = true; document.querySelector('#recBtn').click(); true")
  await until("document.querySelector('#statusText').textContent.includes('microphone only')")
  await evaluate("document.querySelector('#recBtn').click(); true")
  await until("(async () => { const state = await window.api.getState(); return !state.recordingBusy && !state.isRecording })()")
  await evaluate("window.api.triggerAction('summary_hw')")
  assert.equal(copied, 'Practice a short example.')
  window.webContents.send('transcript-line', { speaker: 'teacher', text: 'Third line', time: new Date().toISOString() })
  await until("document.querySelector('#transcript')?.children.length === 5")
  assert.equal(await evaluate("[...document.querySelectorAll('#transcript .line')].filter((row) => row.offsetHeight).length"), 2)
  await evaluate("document.querySelector('#transcriptToggle').click(); true")
  assert.equal(await evaluate("[...document.querySelectorAll('#transcript .line')].filter((row) => row.offsetHeight).length"), 5)

  window.webContents.send('tutor-answer', { answer: '```js\n  const example = 42\n```' })
  await until("Boolean(document.querySelector('.code-copy'))")
  await evaluate("document.querySelector('.code-copy').click(); true")
  await until("document.querySelector('#statusText').textContent.includes('Copied')")
  assert.equal(copied, '  const example = 42\n')

  await evaluate("document.querySelector('.menu-trigger').click(); document.querySelector('#solidBackground').click(); true")
  assert.equal(await evaluate("document.body.classList.contains('solid-background')"), true)
  console.log(`Electron smoke passed on ${platform}: microphone, student channel, automatic replies, fallback, and recap.`)
  app.quit()
}).catch(fail)
