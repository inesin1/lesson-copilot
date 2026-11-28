import assert from 'node:assert/strict'
import test from 'node:test'
import { AppMessageError, decodeError, isLocale, t } from '../dist/shared/i18n.cjs'
import { buildSummaryHwPrompt, buildTutorPrompt } from '../dist/main/copilot/prompts.js'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const [programming, russian] = JSON.parse(readFileSync(new URL('../data/students.example.json', import.meta.url), 'utf8'))

test('keeps subject, interface language, and learner recap language independent', () => {
  assert.match(buildTutorPrompt('exercise', programming, '[Student]: Python question', '', 'de'), /Reply to the teacher in German/)
  assert.match(buildTutorPrompt('exercise', programming, '', '', 'en'), /Subject: Python programming/)
  const prompt = buildSummaryHwPrompt(russian, '', '', 'ru')
  assert.match(prompt, /Subject: Russian as a foreign language/)
  assert.match(prompt, /chatMessage in German/)
  assert.match(prompt, /internalSummary in Russian/)
  assert.match(buildSummaryHwPrompt({ ...russian, responseLanguage: '' }, '', '', 'en'), /chatMessage in English/)
})

test('formats translated backend statuses and errors across the Electron bridge', () => {
  assert.ok(['en', 'ru', 'de'].every(isLocale))
  assert.equal(isLocale('fr'), false)
  const message = new AppMessageError('calendarHttpError', { status: 404 })
  assert.match(decodeError('de', new Error(`Error invoking remote method: Error: ${message.message}`)), /Kalender-Feed.*404/)
  assert.match(t('ru', { key: 'calendarSelected', params: { name: 'Morgan' } }), /выбран ученик Morgan/)
  assert.match(t('en', { key: 'apiHttpError', params: { status: 401 } }), /rejected the API key/)
})

test('ships every overlay label in English, Russian, and German', () => {
  const files = (file) => readFileSync(new URL(`../src/renderer/${file}`, import.meta.url), 'utf8')
  const scope = { window: {} }
  runInNewContext(files('locale.js'), scope)
  const dictionaries = scope.window.lessonCopilotLocale.dictionaries
  const html = files('index.html')
  const labels = [
    ...[...html.matchAll(/data-copy(?:-placeholder)?="([^"]+)"/g)].map((match) => match[1]),
    ...[...html.matchAll(/data-copy-attr="([^"]+)"/g)].flatMap((match) =>
      match[1].split(',').map((entry) => entry.split(':')[1])),
  ]
  for (const [locale, dictionary] of Object.entries(dictionaries)) {
    assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(dictionaries.en).sort())
    for (const key of labels) assert.ok(dictionary[key], `${locale}: missing ${key}`)
  }
})
