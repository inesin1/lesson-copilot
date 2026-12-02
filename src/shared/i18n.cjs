;(() => {
  const messages = {
    unexpectedError: ['Something went wrong. Try again.', 'Возникла ошибка. Попробуйте ещё раз.', 'Ein Fehler ist aufgetreten. Versuchen Sie es erneut.'],
    ready: ['Ready', 'Готово', 'Bereit'],
    paused: ['Paused', 'Пауза', 'Pausiert'],
    recordingBoth: ['Recording microphone and system audio', 'Запись микрофона и системного звука', 'Mikrofon und Systemaudio werden aufgezeichnet'],
    recordingMic: ['Recording microphone only', 'Запись только микрофона', 'Nur das Mikrofon wird aufgezeichnet'],
    recordingSystem: ['Recording system audio only', 'Запись только системного звука', 'Nur das Systemaudio wird aufgezeichnet'],
    systemAudioUnavailable: ['System audio is unavailable. Recording microphone only.', 'Системный звук недоступен. Идёт запись только с микрофона.', 'Systemaudio ist nicht verfügbar. Nur das Mikrofon wird aufgezeichnet.'],
    systemAudioLost: ['System audio stopped. The microphone is still recording.', 'Системный звук прервался. Микрофон продолжает запись.', 'Systemaudio unterbrochen. Das Mikrofon zeichnet weiter auf.'],
    recordingInterrupted: ['Audio was disconnected. Recording stopped.', 'Источник звука отключился. Запись остановлена.', 'Audioquelle getrennt. Aufnahme angehalten.'],
    recordingFailed: ['Could not start recording. Check microphone and system audio permissions.', 'Не удалось начать запись. Проверьте разрешения на микрофон и системный звук.', 'Die Aufnahme konnte nicht gestartet werden. Prüfen Sie die Berechtigungen für Mikrofon und Systemaudio.'],
    micLost: ['Microphone disconnected. System audio is still recording.', 'Микрофон отключился. Запись системного звука продолжается.', 'Mikrofon getrennt. Das Systemaudio wird weiter aufgezeichnet.'],
    transcriptOverloaded: ['Transcription is behind. Some audio was skipped.', 'Распознавание отстаёт. Часть аудио пропущена.', 'Die Transkription ist im Rückstand. Ein Teil des Audios wurde übersprungen.'],
    selectStudentFirst: ['Add or select a student first.', 'Сначала добавьте или выберите ученика.', 'Fügen Sie zuerst einen Lernenden hinzu oder wählen Sie einen aus.'],
    waitForCopilot: ['Wait for the copilot to finish.', 'Дождитесь ответа копилота.', 'Warten Sie auf die Antwort des Copiloten.'],
    pauseToSwitch: ['Pause recording and wait for the copilot before switching.', 'Поставьте запись на паузу и дождитесь ответа копилота.', 'Pausieren Sie die Aufnahme und warten Sie auf die Antwort des Copiloten.'],
    lessonAlreadySaved: ['This recap is already saved. Start a new lesson to record again.', 'Итог уже сохранён. Начните новый урок, чтобы снова записывать.', 'Diese Zusammenfassung ist bereits gespeichert. Beginnen Sie eine neue Stunde, um erneut aufzunehmen.'],
    calendarSelected: ['Selected {name} from the calendar', 'По календарю выбран ученик {name}', '{name} wurde aus dem Kalender ausgewählt'],
    screenshotFailed: ['Could not capture a screen. Check your screen capture permissions.', 'Не удалось получить снимок. Проверьте разрешения на захват экрана.', 'Der Bildschirm konnte nicht erfasst werden. Prüfen Sie die Berechtigung für Bildschirmaufnahmen.'],
    pauseForRecap: ['Pause recording before generating the recap.', 'Поставьте запись на паузу перед созданием итога.', 'Pausieren Sie die Aufnahme, bevor Sie die Zusammenfassung erstellen.'],
    recordingChanging: ['Wait for recording to finish switching.', 'Дождитесь переключения записи.', 'Warten Sie, bis der Aufnahmestatus gewechselt hat.'],
    noStudentSpeech: ['No student speech has been transcribed yet.', 'Реплики ученика пока не распознаны.', 'Es wurde noch kein Beitrag des Lernenden transkribiert.'],
    finishingTranscript: ['Transcribing the last audio…', 'Распознаю последние реплики…', 'Letzte Audiobeiträge werden transkribiert…'],
    preparingRecap: ['Preparing the recap…', 'Готовлю итог урока…', 'Zusammenfassung wird vorbereitet…'],
    recapNeedsContext: ['Add a lesson topic or notes before generating the recap.', 'Добавьте тему или заметки к уроку, чтобы создать итог.', 'Fügen Sie ein Stundenthema oder Notizen hinzu, bevor Sie die Zusammenfassung erstellen.'],
    preparingAnswer: ['Preparing an answer…', 'Готовлю ответ…', 'Antwort wird vorbereitet…'],
    automaticAnswer: ['Suggested reply', 'Черновик ответа', 'Antwortvorschlag'],
    recapCopied: ['Saved to {name}’s history and copied', 'Сохранено в истории ученика {name} и скопировано', 'Im Verlauf von {name} gespeichert und kopiert'],
    recapSavedNotCopied: ['Saved to history. Use Copy to copy the recap.', 'Итог сохранён. Нажмите «Копировать», чтобы взять текст.', 'Im Verlauf gespeichert. Verwenden Sie „Kopieren“, um den Text zu übernehmen.'],
    recapSaved: ['Recap saved', 'Итог сохранён', 'Zusammenfassung gespeichert'],
    clipboardEmpty: ['The clipboard is empty.', 'Буфер обмена пуст.', 'Die Zwischenablage ist leer.'],
    notesAdded: ['Clipboard notes added', 'Заметки из буфера добавлены', 'Notizen aus der Zwischenablage hinzugefügt'],
    shortcutsUnavailable: ['Shortcuts already in use ({keys})', 'Горячие клавиши уже заняты ({keys})', 'Tastenkürzel sind bereits belegt ({keys})'],
    invalidRequest: ['Invalid request.', 'Некорректный запрос.', 'Ungültige Anfrage.'],
    cancel: ['Cancel', 'Отмена', 'Abbrechen'],
    continue: ['Continue', 'Продолжить', 'Fortfahren'],
    studentNotFound: ['Student not found.', 'Ученик не найден.', 'Lernender wurde nicht gefunden.'],
    topicSaveFailed: ['Could not save the lesson topic.', 'Не удалось сохранить тему урока.', 'Das Stundenthema konnte nicht gespeichert werden.'],
    newLessonReady: ['Ready for a new lesson', 'Всё готово к новому уроку', 'Bereit für eine neue Stunde'],
    copied: ['Copied to the clipboard', 'Скопировано в буфер обмена', 'In die Zwischenablage kopiert'],
    preferencesSaveFailed: ['Could not save language preference.', 'Не удалось сохранить язык интерфейса.', 'Die Spracheinstellung konnte nicht gespeichert werden.'],
    untitledLesson: ['Untitled lesson', 'Урок без названия', 'Stunde ohne Titel'],
    storeReadFailed: ['Could not read {path}. Check the file or restore a backup.', 'Не удалось прочитать {path}. Проверьте файл или восстановите его из копии.', '{path} konnte nicht gelesen werden. Prüfen Sie die Datei oder stellen Sie ein Backup wieder her.'],
    storeWriteFailed: ['Could not save {path}. Check folder permissions.', 'Не удалось сохранить {path}. Проверьте права на папку.', '{path} konnte nicht gespeichert werden. Prüfen Sie die Ordnerberechtigungen.'],
    profileInvalid: ['Check the student profile fields.', 'Проверьте поля карточки ученика.', 'Prüfen Sie die Felder im Lernprofil.'],
    profileNameRequired: ['Enter the student’s name.', 'Введите имя ученика.', 'Geben Sie den Namen der lernenden Person ein.'],
    profileNotFound: ['Student profile not found.', 'Карточка ученика не найдена.', 'Das Lernprofil wurde nicht gefunden.'],
    updateCurrent: ['You have the latest version.', 'Установлена актуальная версия.', 'Sie verwenden die neueste Version.'],
    updateCheckFailed: ['Could not check GitHub for updates.', 'Не удалось проверить обновления на GitHub.', 'Auf GitHub konnte nicht nach Updates gesucht werden.'],
    updateDownloadFailed: ['Could not download the installer. Try again.', 'Не удалось скачать установщик. Попробуйте снова.', 'Das Installationsprogramm konnte nicht heruntergeladen werden. Versuchen Sie es erneut.'],
    updateVerificationFailed: ['The installer failed verification. Download it again.', 'Установщик не прошёл проверку. Скачайте его заново.', 'Die Prüfung des Installationsprogramms ist fehlgeschlagen. Laden Sie es erneut herunter.'],
    updateOpenFailed: ['Could not open the downloaded installer.', 'Не удалось открыть скачанный установщик.', 'Das heruntergeladene Installationsprogramm konnte nicht geöffnet werden.'],
    apiKeyMissing: ['Add an OpenRouter API key in Settings.', 'Добавьте ключ OpenRouter в настройках.', 'Fügen Sie in den Einstellungen einen OpenRouter-API-Schlüssel hinzu.'],
    apiKeyInvalid: ['Enter a valid OpenRouter API key.', 'Введите корректный ключ OpenRouter.', 'Geben Sie einen gültigen OpenRouter-API-Schlüssel ein.'],
    apiKeySaveFailed: ['Could not save the API key on this device.', 'Не удалось сохранить ключ на этом устройстве.', 'Der API-Schlüssel konnte auf diesem Gerät nicht gespeichert werden.'],
    apiKeySaved: ['OpenRouter key saved', 'Ключ OpenRouter сохранён', 'OpenRouter-Schlüssel gespeichert'],
    apiRequestFailed: ['OpenRouter could not process the request.', 'OpenRouter не смог обработать запрос.', 'OpenRouter konnte die Anfrage nicht verarbeiten.'],
    apiHttpError: ['OpenRouter returned HTTP {status}.', 'OpenRouter вернул HTTP {status}.', 'OpenRouter hat HTTP {status} zurückgegeben.'],
    apiUnauthorized: ['OpenRouter rejected the API key. Enter a valid key in OpenRouter settings.', 'OpenRouter отклонил ключ. Введите действующий ключ в настройках OpenRouter.', 'OpenRouter hat den API-Schlüssel abgelehnt. Geben Sie in den OpenRouter-Einstellungen einen gültigen Schlüssel ein.'],
    apiBalance: ['OpenRouter reported insufficient credits (HTTP 402). Check your balance and API key spending limit.', 'OpenRouter сообщил о нехватке средств (HTTP 402). Проверьте баланс и лимит расходов для ключа API.', 'OpenRouter meldet unzureichendes Guthaben (HTTP 402). Prüfen Sie Ihr Guthaben und das Ausgabenlimit des API-Schlüssels.'],
    apiModelUnavailable: ['OpenRouter found no eligible provider for {model} (HTTP 404). Check your OpenRouter privacy and provider settings.', 'OpenRouter не нашёл доступного провайдера для {model} (HTTP 404). Проверьте настройки конфиденциальности и провайдеров в OpenRouter.', 'OpenRouter hat keinen verfügbaren Anbieter für {model} gefunden (HTTP 404). Prüfen Sie die Datenschutz- und Anbietereinstellungen in OpenRouter.'],
    apiRateLimited: ['OpenRouter rate limit reached. Try again shortly.', 'Достигнут лимит запросов OpenRouter. Повторите попытку чуть позже.', 'OpenRouter-Anfragelimit erreicht. Versuchen Sie es gleich erneut.'],
    apiTimeout: ['OpenRouter took too long to respond.', 'OpenRouter не ответил вовремя.', 'OpenRouter hat nicht rechtzeitig geantwortet.'],
    apiUnavailable: ['Could not connect to OpenRouter.', 'Не удалось подключиться к OpenRouter.', 'Die Verbindung zu OpenRouter ist fehlgeschlagen.'],
    transcriptionFailed: ['The model could not transcribe this audio.', 'Модель не смогла распознать аудио.', 'Das Modell konnte dieses Audio nicht transkribieren.'],
    modelIncomplete: ['The model returned an incomplete answer. Try again.', 'Модель вернула неполный ответ. Попробуйте ещё раз.', 'Das Modell hat unvollständig geantwortet. Versuchen Sie es erneut.'],
    recapInvalidFormat: ['The model returned an invalid recap. Try again.', 'Модель вернула итог в неверном формате. Попробуйте ещё раз.', 'Die Zusammenfassung hat ein ungültiges Format. Versuchen Sie es erneut.'],
    calendarTimeout: ['The calendar feed took too long to respond.', 'Календарь не ответил вовремя.', 'Der Kalender-Feed hat nicht rechtzeitig geantwortet.'],
    calendarUnavailable: ['Could not connect to the calendar feed.', 'Не удалось подключиться к календарю.', 'Die Verbindung zum Kalender-Feed ist fehlgeschlagen.'],
    calendarHttpError: ['The calendar feed returned HTTP {status}.', 'Календарь вернул HTTP {status}.', 'Der Kalender-Feed hat HTTP {status} zurückgegeben.'],
    calendarInvalidFeed: ['The calendar URL did not return an iCalendar feed.', 'По ссылке календаря не получен файл iCalendar.', 'Die Kalender-URL liefert keinen iCalendar-Feed.'],
  }

  const locales = ['en', 'ru', 'de']
  const apiErrors = { 401: 'apiUnauthorized', 402: 'apiBalance', 429: 'apiRateLimited' }
  const prefix = 'APP_MESSAGE:'

  /** Tests whether a value is a supported interface language. */
  function isLocale(value) {
    return locales.includes(value)
  }

  /** Translates a message and interpolates values as plain text. */
  function t(locale, message) {
    const key = message?.key === 'apiHttpError' ? (apiErrors[message.params?.status] ?? message.key) : message?.key
    const variants = Object.hasOwn(messages, key) ? messages[key] : messages.unexpectedError
    const index = locales.indexOf(locale)
    return (variants[index] ?? variants[0]).replace(/\{(\w+)\}/g, (_, name) => String(message?.params?.[name] ?? ''))
  }

  class AppMessageError extends Error {
    constructor(key, params) {
      const payload = { key, params }
      super(prefix + JSON.stringify(payload))
      this.payload = payload
    }
  }

  /** Translates an app error serialized by Electron's invoke bridge. */
  function decodeError(locale, error) {
    const text = typeof error === 'string' ? error : error?.message
    const index = typeof text === 'string' ? text.indexOf(prefix) : -1
    if (index >= 0) {
      try { return t(locale, JSON.parse(text.slice(index + prefix.length))) } catch { /* Use the generic error. */ }
    }
    return t(locale, { key: 'unexpectedError' })
  }

  const api = { t, isLocale, AppMessageError, decodeError }
  if (typeof module === 'object') {
    module.exports.t = t
    module.exports.isLocale = isLocale
    module.exports.AppMessageError = AppMessageError
    module.exports.decodeError = decodeError
  } else globalThis.i18n = api
})()
