import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { generateSummaryAndHomework, transcribeAudio } from '../dist/main/copilot/openrouter.js'
import { decodeError } from '../dist/shared/i18n.cjs'
import { StudentStore } from '../dist/main/storage.js'
import { VadSegmenter } from '../dist/main/audio/wav.js'

function temporaryStore(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'rki-store-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

test('stores real cards and one complete lesson without replacing history when editing', (t) => {
  const root = temporaryStore(t)
  const store = new StudentStore(root)
  assert.deepEqual(store.getAll(), [])
  const student = store.upsert({ name: ' Taylor ', subject: 'Programming', level: 'Beginner', responseLanguage: 'en', calendarAliases: ['Tay'] })
  assert.equal(student.name, 'Taylor')
  const lesson = { date: '2026-11-28', topic: 'Variables', summary: 'Reviewed variables', homework: 'Practice variable naming', topErrors: [] }
  store.appendLessonNote(student.id, lesson)
  store.upsert({ id: student.id, name: 'Taylor', currentTopic: 'Functions' })
  const reloaded = new StudentStore(root)
  assert.deepEqual(reloaded.getById(student.id).history, [lesson])
  assert.equal(reloaded.getById(student.id).currentTopic, 'Functions')
  assert.equal(reloaded.matchFromCalendar('Lesson with Tay', '', 'Tay').id, student.id)
  assert.equal(reloaded.matchFromCalendar('Lesson with Taylorish', '', 'Taylorish'), null)
  reloaded.upsert({ name: 'Taylor 2', calendarAliases: ['Tay'] })
  assert.equal(reloaded.matchFromCalendar('Lesson with Tay', '', 'Tay'), null)
})

test('loads an older bare card and preserves unreadable data', (t) => {
  const root = temporaryStore(t)
  const dir = path.join(root, 'data')
  const file = path.join(dir, 'students.json')
  mkdirSync(dir)
  writeFileSync(file, '[{"id":"abc","name":"Taylor"}]')
  assert.deepEqual(new StudentStore(root).getById('abc').history, [])
  writeFileSync(file, '[{"id":')
  assert.throws(() => new StudentStore(root), /APP_MESSAGE:/)
  assert.equal(readFileSync(file, 'utf8'), '[{"id":')
})


test('migrates old RKI cards in memory and preserves saved lesson history', (t) => {
  const root = temporaryStore(t)
  const directory = path.join(root, 'data')
  mkdirSync(directory)
  const file = path.join(directory, 'students.json')
  const history = [{ date: '2026-11-28', topic: 'Cases', summary: 'Reviewed cases', homework: 'Practice cases', topErrors: [] }]
  writeFileSync(file, JSON.stringify([{ id: 'legacy', name: 'Morgan', level: 'A2', supportLang: 'Simple Russian', history }]))
  const student = new StudentStore(root).getById('legacy')
  assert.equal(student.subject, 'Russian as a foreign language')
  assert.equal(student.responseLanguage, 'ru')
  assert.deepEqual(student.history, history)
  assert.equal(JSON.parse(readFileSync(file, 'utf8'))[0].supportLang, 'Simple Russian')
})

test('retains a short answer and clears staged audio on reset', () => {
  const result = []
  const vad = new VadSegmenter((wav) => result.push(wav))
  const speech = Buffer.alloc(8000)
  for (let index = 0; index < speech.length; index += 2) speech.writeInt16LE(1000, index)
  vad.push(speech)
  vad.reset()
  vad.flush()
  assert.equal(result.length, 0)
  vad.push(speech)
  vad.flush()
  assert.equal(result[0].toString('ascii', 0, 4), 'RIFF')
  assert.equal(result[0].readUInt32LE(40), speech.length)
})

test('sends WAV through Responses API and parses text and silence', async (t) => {
  const originalKey = process.env.OPENROUTER_API_KEY
  process.env.OPENROUTER_API_KEY = 'test-only'
  t.after(() => {
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = originalKey
  })
  const olderModel = process.env.STT_MODEL
  process.env.STT_MODEL = 'google/gemini-2.5-flash'
  t.after(() => {
    if (olderModel === undefined) delete process.env.STT_MODEL
    else process.env.STT_MODEL = olderModel
  })
  let text = 'The student made a mistake'
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/responses')
    const body = JSON.parse(options.body)
    assert.deepEqual(body.models, ['google/gemini-3.1-flash-lite', 'mistralai/voxtral-small-24b-2507'])
    assert.deepEqual(body.input[0].content[1], {
      type: 'input_audio', input_audio: { data: 'AQI=', format: 'wav' },
    })
    return Response.json({
      status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    })
  })
  const { signal } = new AbortController()
  assert.equal(await transcribeAudio(Buffer.from([1, 2]), signal, { subject: 'Programming', topic: 'Variables' }), text)
  text = '<no_speech>'
  assert.equal(await transcribeAudio(Buffer.from([1, 2]), signal, { subject: 'Programming', topic: 'Variables' }), '')
})

test('rejects incomplete and malformed homework responses', async (t) => {
  const originalKey = process.env.OPENROUTER_API_KEY
  process.env.OPENROUTER_API_KEY = 'test-only'
  t.after(() => {
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = originalKey
  })
  const store = new StudentStore(temporaryStore(t))
  const student = store.upsert({ name: 'Alex', subject: 'Mathematics' })
  let content = '{"chatMessage":"","internalSummary":"Summary","topErrors":[]}'
  let finishReason = 'stop'
  const previousModel = process.env.TUTOR_MODEL
  delete process.env.TUTOR_MODEL
  t.after(() => {
    if (previousModel !== undefined) process.env.TUTOR_MODEL = previousModel
  })
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions')
    const body = JSON.parse(options.body)
    assert.deepEqual(body.models, ['google/gemini-3.1-flash-lite', 'openai/gpt-4.1-mini'])
    assert.deepEqual(body.response_format, { type: 'json_object' })
    return Response.json({ choices: [{ finish_reason: finishReason, message: { content } }] })
  })
  const { signal } = new AbortController()
  const generate = () => generateSummaryAndHomework(student, 'Learner: Hello', '', 'en', signal)
  await assert.rejects(generate(), /APP_MESSAGE:/)
  content = '{"chatMessage":"Practice problems","internalSummary":"Summary","topErrors":[]}'
  finishReason = 'length'
  await assert.rejects(generate(), /APP_MESSAGE:/)
  finishReason = 'stop'
  assert.equal((await generate()).chatMessage, 'Practice problems')
})

test('gives installed users actionable OpenRouter errors without referring to .env', async (t) => {
  const key = process.env.OPENROUTER_API_KEY
  process.env.OPENROUTER_API_KEY = 'test-only'
  t.after(() => {
    if (key === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = key
  })
  let status = 404
  const previousModel = process.env.STT_MODEL
  process.env.STT_MODEL = 'custom/model'
  t.after(() => {
    if (previousModel === undefined) delete process.env.STT_MODEL
    else process.env.STT_MODEL = previousModel
  })
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'custom/model')
    assert.equal(body.models, undefined)
    return new Response(null, { status })
  })
  const transcribe = () => transcribeAudio(Buffer.from([1, 2]), new AbortController().signal)
  for (const locale of ['en', 'ru', 'de']) {
    await assert.rejects(transcribe(), (error) => {
      assert.doesNotMatch(decodeError(locale, error), /\.env/)
      assert.ok(decodeError(locale, error).includes('custom/model'))
      return true
    })
  }
  status = 401
  await assert.rejects(transcribe(), (error) => {
    assert.doesNotMatch(decodeError('en', error), /\.env/)
    assert.match(decodeError('en', error), /OpenRouter settings/)
    return true
  })
})
