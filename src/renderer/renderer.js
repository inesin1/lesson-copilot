const state = {
  students: [],
  activeStudentId: '',
  classroomNotes: '',
  isRecording: false,
  recordingBusy: false,
  tutorBusy: false,
  automaticAnswers: false,
  summarySaved: false,
  hasLesson: false,
  lastRawAnswer: '',
  pendingCalendarName: null,
  locale: 'en',
  keyConfigured: false,
  update: null,
  updatesEnabled: false,
};
const copy = (key, params) => window.lessonCopilotLocale.t(state.locale, key, params);
let visibleStatus = { key: 'ready' };
let visibleMeta = null;
const message = (value) => value && typeof value === 'object' && value.key
  ? (Object.hasOwn(window.lessonCopilotLocale.dictionaries[state.locale], value.key)
    ? copy(value.key, value.params)
    : window.i18n.t(state.locale, value))
  : String(value ?? '');

const liveDot = document.getElementById('liveDot');
const recBtn = document.getElementById('recBtn');
const studentSelect = document.getElementById('studentSelect');
const topicInput = document.getElementById('topicInput');
const calBanner = document.getElementById('calBanner');
const calText = document.getElementById('calText');
const calCreateBtn = document.getElementById('calCreateBtn');
const ctxInfo = document.getElementById('ctxInfo');
const answerEl = document.getElementById('answer');
const answerMeta = document.getElementById('answerMeta');
const copyAnswerBtn = document.getElementById('copyAnswerBtn');
const transcriptEl = document.getElementById('transcript');
const statusText = document.getElementById('statusText');
const customAskInput = document.getElementById('customAskInput');
const automaticAnswers = document.getElementById('automaticAnswers');
const checkForUpdateBtn = document.getElementById('checkForUpdateBtn');
const updateNotice = document.getElementById('updateNotice');
const updateText = document.getElementById('updateText');
const updateActionBtn = document.getElementById('updateActionBtn');
let updateBusy = null;

// Modal elements
const studentModal = document.getElementById('studentModal');
const modalTitle = document.getElementById('modalTitle');
const mId = document.getElementById('mId');
const mName = document.getElementById('mName');
const mAliases = document.getElementById('mAliases');
const mLevel = document.getElementById('mLevel');
const mSubject = document.getElementById('mSubject');
const mResponseLanguage = document.getElementById('mResponseLanguage');
const mInterests = document.getElementById('mInterests');
const mGoals = document.getElementById('mGoals');
const mNotes = document.getElementById('mNotes');
const historyWrap = document.getElementById('historyWrap');
const mHistory = document.getElementById('mHistory');
const deleteStudentBtn = document.getElementById('deleteStudentBtn');

let micStream = null;
let systemStream = null;
let micCapture = null;
let systemCapture = null;
let togglingRecording = false;
let topicStudentId = '';
let topicTimer;
const newLessonBtn = document.getElementById('newLessonBtn');
const addStudentBtn = document.getElementById('addStudentBtn');
const editStudentBtn = document.getElementById('editStudentBtn');
const modalError = document.getElementById('modalError');
const saveStudentBtn = document.getElementById('saveStudentBtn');

function showStatus(text) {
  visibleStatus = text;
  statusText.textContent = message(text);
  statusText.title = statusText.textContent;
}

function errorMessage(error) {
  return window.i18n.decodeError(state.locale, error);
}

async function run(work) {
  try {
    return await work();
  } catch (error) {
    showStatus(errorMessage(error));
  }
}

function contextLocked() {
  return state.isRecording || state.recordingBusy || togglingRecording || state.tutorBusy;
}

async function confirmReset(message) {
  return !state.hasLesson || state.summarySaved || await window.api.confirm(copy(message));
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderLightMarkdown(text) {
  let html = '';
  let inList = false;
  let inCode = false;

  for (const rawLine of text.split(/\r?\n/)) {
    if (/^\s*`{3}(?:[\w+-]+)?\s*$/.test(rawLine)) {
      if (inList) { html += '</ul>'; inList = false; }
      html += inCode ? '</code></pre>' : '<pre><code>';
      inCode = !inCode;
      continue;
    }
    const escaped = escapeHtml(rawLine);
    if (inCode) {
      html += escaped + '\n';
      continue;
    }
    const line = escaped.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bullet) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${bullet[1]}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      if (line.trim()) html += `<p>${line}</p>`;
    }
  }
  if (inList) html += '</ul>';
  if (inCode) html += '</code></pre>';
  return html;
}

function getActiveStudent() {
  return state.students.find((s) => s.id === state.activeStudentId);
}

const overlayMenu = document.getElementById('overlayMenu');
const settingsDialog = document.getElementById('settingsDialog');
const apiKeyInput = document.getElementById('apiKeyInput');
const settingsError = document.getElementById('settingsError');
const saveApiKeyBtn = document.getElementById('saveApiKeyBtn');

function openSettings() {
  overlayMenu.hidePopover();
  if (settingsDialog.open) return;
  settingsError.textContent = '';
  settingsDialog.showModal();
  apiKeyInput.focus();
}

document.getElementById('settingsBtn').onclick = openSettings;
document.getElementById('closeSettingsBtn').onclick = () => settingsDialog.close();
document.getElementById('openKeyPage').onclick = () => run(window.api.openKeyPage);
settingsDialog.onclose = () => { apiKeyInput.value = ''; };
document.getElementById('settingsForm').onsubmit = async (event) => {
  event.preventDefault();
  settingsError.textContent = '';
  saveApiKeyBtn.disabled = true;
  try {
    await window.api.saveApiKey(apiKeyInput.value);
    settingsDialog.close();
  } catch (error) {
    settingsError.textContent = errorMessage(error);
  } finally {
    saveApiKeyBtn.disabled = false;
  }
};

const notesPanel = document.getElementById('notesPanel');
const conversation = document.getElementById('conversation');
const transcriptToggle = document.getElementById('transcriptToggle');
const solidBackground = document.getElementById('solidBackground');

solidBackground.checked = localStorage.getItem('solidBackground') === 'true';
document.body.classList.toggle('solid-background', solidBackground.checked);
solidBackground.onchange = () => {
  document.body.classList.toggle('solid-background', solidBackground.checked);
  localStorage.setItem('solidBackground', String(solidBackground.checked));
};

transcriptToggle.onclick = () => {
  const expanded = transcriptToggle.getAttribute('aria-expanded') === 'false';
  transcriptToggle.setAttribute('aria-expanded', String(expanded));
  conversation.classList.toggle('expanded', expanded);
  transcriptEl.scrollTop = transcriptEl.scrollHeight;
};

function renderAnswer(answer) {
  answerEl.classList.remove('empty-answer');
  answerEl.innerHTML = renderLightMarkdown(answer);
  for (const block of answerEl.querySelectorAll('pre')) {
    const text = block.textContent;
    const copyButton = document.createElement('button');
    copyButton.type = 'button';
    copyButton.className = 'text-button code-copy';
    copyButton.textContent = copy('copyCode');
    copyButton.onclick = () => run(() => window.api.copyText(text));
    const snippet = document.createElement('div');
    snippet.className = 'code-snippet';
    block.replaceWith(snippet);
    snippet.append(copyButton, block);
  }
}

function renderState() {
  window.lessonCopilotLocale.apply(state.locale);
  checkForUpdateBtn.hidden = !state.updatesEnabled;
  checkForUpdateBtn.disabled = Boolean(updateBusy);
  checkForUpdateBtn.textContent = copy(updateBusy === 'checking' ? 'checkingForUpdates' : 'checkForUpdates');
  updateNotice.hidden = !state.updatesEnabled || !state.update;
  if (state.update) {
    updateText.textContent = updateBusy === 'downloading' && !state.update.downloaded
      ? copy('downloadingUpdate', { version: state.update.version })
      : copy(state.update.downloaded ? 'updateReady' : 'updateAvailable', { version: state.update.version });
    updateActionBtn.textContent = copy(state.update.downloaded
      ? (state.platform === 'linux' ? 'showUpdatePackage' : 'openUpdateInstaller')
      : 'downloadUpdate');
    updateActionBtn.disabled = Boolean(updateBusy);
  }
  const shortcutPrefix = state.platform === 'darwin' ? '⌘⇧' : 'Ctrl+Shift+';
  for (const key of ['1', '2', '3', '4', 'S', '5']) {
    const shortcut = document.querySelector(`[data-shortcut="${key}"]`);
    if (shortcut) shortcut.textContent = `${shortcutPrefix}${key}`;
  }
  studentSelect.replaceChildren();
  if (!state.students.length) studentSelect.add(new Option(copy('noLearners'), ''));
  for (const s of state.students) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.name}${s.level ? ` · ${s.level}` : ''}`;
    if (s.id === state.activeStudentId) opt.selected = true;
    studentSelect.appendChild(opt);
  }

  const active = getActiveStudent();
  studentSelect.title = active?.subject || '';
  if (!state.lastRawAnswer) {
    answerEl.textContent = active ? copy('emptyAnswer') : '';
    answerEl.classList.add('empty-answer');
  }
  if (topicStudentId !== state.activeStudentId || document.activeElement !== topicInput) {
    topicStudentId = state.activeStudentId;
    topicInput.value = active?.currentTopic || '';
  }
  topicInput.disabled = !active;
  studentSelect.hidden = !active;
  document.getElementById('firstStudentBtn').hidden = Boolean(active);
  studentSelect.disabled = !active || contextLocked();
  addStudentBtn.disabled = contextLocked();
  editStudentBtn.disabled = !active;
  calCreateBtn.disabled = contextLocked();
  deleteStudentBtn.disabled = contextLocked();
  newLessonBtn.disabled = contextLocked() || !state.hasLesson;
  document.getElementById('settingsBtn').disabled = contextLocked();
  recBtn.disabled = !active || state.recordingBusy || togglingRecording ||
    (!state.isRecording && (state.summarySaved || state.tutorBusy));
  recBtn.classList.toggle('active', state.isRecording);
  recBtn.textContent = state.isRecording ? `■ ${copy('pause')}` : state.recordingBusy
    ? copy('waiting') : state.lessonStarted && !state.summarySaved ? `▶ ${copy('resume')}` : `● ${copy('record')}`;
  liveDot.classList.toggle('live', state.isRecording);
  const actionDisabled = !active || state.tutorBusy || state.recordingBusy || togglingRecording;
  for (const button of document.querySelectorAll('[data-act]')) {
    button.disabled = actionDisabled || (button.dataset.act === 'summary_hw' && (state.isRecording || state.summarySaved));
  }
  document.querySelector('.recap').hidden = !active || state.isRecording || state.summarySaved ||
    (!state.hasLesson && !active.currentTopic);
  document.querySelector('.notes-trigger').classList.toggle('has-notes', Boolean(state.classroomNotes));
  customAskInput.disabled = actionDisabled;
  document.getElementById('customAskBtn').disabled = actionDisabled;
  automaticAnswers.checked = state.automaticAnswers;
  automaticAnswers.disabled = !active;
  document.getElementById('automaticAnswersSetting').hidden = !active;
  document.getElementById('grabClipBtn').disabled = !active;

  if (state.classroomNotes) {
    ctxInfo.replaceChildren();
    const chip = document.createElement('span');
    chip.className = 'ctx-chip';
    const preview = document.createElement('span');
    preview.className = 'context-preview';
    preview.textContent = state.classroomNotes;
    chip.append(preview);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = copy('clearContext');
    remove.setAttribute('aria-label', copy('clearContext'));
    remove.onclick = () => run(window.api.clearClipboardContext);
    chip.append(remove);
    ctxInfo.append(chip);
  } else {
    ctxInfo.replaceChildren();
  }
}

checkForUpdateBtn.onclick = () => run(async () => {
  updateBusy = 'checking';
  renderState();
  try { await window.api.checkForUpdate(); }
  finally { updateBusy = null; renderState(); }
});

automaticAnswers.onchange = async () => {
  try {
    await window.api.setAutomaticAnswers(automaticAnswers.checked);
  } catch (error) {
    automaticAnswers.checked = state.automaticAnswers;
    showStatus(errorMessage(error));
  }
};
updateActionBtn.onclick = () => run(async () => {
  if (!state.update) return;
  updateBusy = state.update.downloaded ? 'opening' : 'downloading';
  renderState();
  try {
    if (state.update.downloaded) await window.api.openUpdate();
    else await window.api.downloadUpdate();
  } finally { updateBusy = null; renderState(); }
});

function renderCalendar(cal) {
  state.pendingCalendarName = null;
  if (!cal || !cal.configured) {
    calBanner.classList.remove('show');
    return;
  }
  if (cal.error) {
    calBanner.classList.add('show');
    calText.textContent = message(cal.error);
    calCreateBtn.style.display = 'none';
    return;
  }
  if (!cal.lesson) {
    calBanner.classList.remove('show');
    return;
  }

  const start = window.lessonCopilotLocale.formatDate(state.locale, cal.lesson.startsAt, { hour: '2-digit', minute: '2-digit' });
  const end = window.lessonCopilotLocale.formatDate(state.locale, cal.lesson.endsAt, { hour: '2-digit', minute: '2-digit' });
  const prefix = cal.lesson.status === 'active' ? copy('calendarActive') : copy('calendarUpcoming');
  calBanner.classList.add('show');
  if (cal.lesson.matchedStudentName) {
    calText.textContent = `${prefix} · ${start}–${end} · ${cal.lesson.matchedStudentName}`;
    calCreateBtn.style.display = 'none';
    state.pendingCalendarName = null;
  } else {
    calText.textContent = cal.lesson.title ? `${prefix} · ${start}–${end} · ${cal.lesson.title}` : `${prefix} · ${start}–${end}`;
    state.pendingCalendarName = cal.lesson.extractedName || cal.lesson.title;
    calCreateBtn.style.display = 'inline-block';
  }
}

// === Shared 16kHz mono PCM AudioWorklet capture ===
async function attachPcmCapture(stream, send, onFailure) {
  const context = new AudioContext({ sampleRate: 16000 });
  let node;
  const workletCode = `
    class PcmProcessor extends AudioWorkletProcessor {
      constructor() { super(); this.buf = []; }
      process(inputs) {
        const ch = inputs[0]?.[0];
        if (!ch) return true;
        for (let i = 0; i < ch.length; i++) {
          const s = Math.max(-1, Math.min(1, ch[i]));
          this.buf.push(s < 0 ? s * 32768 : s * 32767);
        }
        if (this.buf.length >= 2000) {
          const out = new Int16Array(this.buf);
          this.port.postMessage(out.buffer, [out.buffer]);
          this.buf = [];
        }
        return true;
      }
    }
    registerProcessor('pcm-processor', PcmProcessor);
  `;
  const blobUrl = URL.createObjectURL(
    new Blob([workletCode], { type: 'application/javascript' }),
  );
  try {
    await context.audioWorklet.addModule(blobUrl);
  } catch (error) {
    if (context.state !== 'closed') await context.close();
    throw error;
  } finally { URL.revokeObjectURL(blobUrl); }

  try {
    const src = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, 'pcm-processor', {
      channelCount: 1,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
    });
    node.port.onmessage = (event) => send(event.data);
    node.onprocessorerror = onFailure;
    const muted = context.createGain();
    muted.gain.value = 0;
    src.connect(node).connect(muted).connect(context.destination);
    await context.resume();
    return { context, node, src, muted };
  } catch (error) {
    if (context.state !== 'closed') await context.close();
    throw error;
  }
}

async function stopCapture(kind) {
  const capture = kind === 'mic' ? micCapture : systemCapture;
  const stream = kind === 'mic' ? micStream : systemStream;
  if (kind === 'mic') { micCapture = null; micStream = null; }
  else { systemCapture = null; systemStream = null; }
  stream?.getTracks().forEach((track) => track.stop());
  if (capture?.context && capture.context.state !== 'closed') await capture.context.close();
}

async function startMic() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
  });
  micStream = stream;
  const track = stream.getAudioTracks()[0];
  track.addEventListener('ended', () => {
    if (micStream !== stream) return;
    void run(async () => { await stopCapture('mic'); await window.api.micEnded(); });
  });
  try {
    const capture = await attachPcmCapture(stream, (samples) => window.api.sendMicPcm(samples), () => {
      if (micStream === stream) void run(async () => { await stopCapture('mic'); await window.api.micEnded(); });
    });
    if (micStream !== stream) {
      if (capture.context.state !== 'closed') await capture.context.close();
      return;
    }
    micCapture = capture;
  } catch (error) {
    await stopCapture('mic');
    throw error;
  }
}

async function startWindowsSystemAudio(request) {
  if (!request) return;
  const stream = await request;
  // Electron requires a video track for display capture; this app only uses audio.
  stream.getVideoTracks().forEach((track) => track.stop());
  const track = stream.getAudioTracks()[0];
  if (!track) { stream.getTracks().forEach((item) => item.stop()); throw new Error('No system audio track'); }
  systemStream = stream;
  track.addEventListener('ended', () => {
    if (systemStream !== stream) return;
    void run(async () => { await stopCapture('system'); await window.api.systemEnded(); });
  });
  try {
    const capture = await attachPcmCapture(stream, (samples) => window.api.sendSystemPcm(samples), () => {
      if (systemStream === stream) void run(async () => { await stopCapture('system'); await window.api.systemEnded(); });
    });
    if (systemStream !== stream) {
      if (capture.context.state !== 'closed') await capture.context.close();
      return;
    }
    systemCapture = capture;
  } catch (error) {
    await stopCapture('system');
    throw error;
  }
}

// === Modal ===
function openStudentModal(student, prefillName = '') {
  overlayMenu.hidePopover();
  if (student) {
    modalTitle.textContent = student.name;
    mId.value = student.id;
    mName.value = student.name;
    mAliases.value = (student.calendarAliases || []).join(', ');
    mLevel.value = student.level || '';
    mSubject.value = student.subject || '';
    mResponseLanguage.value = student.responseLanguage || '';
    mInterests.value = student.interests || '';
    mGoals.value = student.goals || '';
    mNotes.value = student.notes || '';
    deleteStudentBtn.style.display = 'inline-block';

    if (student.history && student.history.length > 0) {
      historyWrap.style.display = 'flex';
      mHistory.innerHTML = student.history
        .slice()
        .reverse()
        .map(
          (h) => `
          <div class="history-item">
            <strong>${escapeHtml(window.lessonCopilotLocale.formatDate(state.locale, h.date))}</strong> · ${escapeHtml(h.topic || copy('newLesson'))}<br/>
            ${escapeHtml(h.summary)}
            ${h.homework ? `<details><summary>${copy('historyHomework')}</summary><p>${escapeHtml(h.homework)}</p></details>` : ''}
          </div>`,
        )
        .join('');
    } else {
      historyWrap.style.display = 'none';
    }
  } else {
    modalTitle.textContent = copy('newLearner');
    mId.value = '';
    mName.value = prefillName;
    mAliases.value = prefillName;
    mLevel.value = '';
    mSubject.value = '';
    mResponseLanguage.value = '';
    mInterests.value = '';
    mGoals.value = '';
    mNotes.value = '';
    deleteStudentBtn.style.display = 'none';
    historyWrap.style.display = 'none';
  }
  modalError.textContent = '';
  studentModal.showModal();
  mName.focus();
}

function closeStudentModal() {
  studentModal.close();
}

recBtn.onclick = () => run(async () => {
  if (togglingRecording) return;
  if (!state.isRecording && !state.keyConfigured) return openSettings();
  const active = !state.isRecording;
  togglingRecording = true;
  renderState();
  try {
    if (!active) {
      try {
        await Promise.all([stopCapture('mic'), stopCapture('system')]);
      } finally {
        await window.api.setRecording(false, false, false);
      }
      return;
    }
    // Invoke display capture while the Record click still supplies a user gesture.
    let systemRequest;
    if (state.platform === 'win32') {
      try { systemRequest = navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }); }
      catch (error) { systemRequest = Promise.reject(error); }
    }
    const systemStartup = state.platform === 'win32'
      ? startWindowsSystemAudio(systemRequest).then(() => true, (error) => { showStatus(errorMessage(error)); return false; })
      : Promise.resolve(false);
    let micError;
    try {
      showStatus({ key: 'recordingStarting' });
      await startMic();
    } catch (error) {
      micError = errorMessage(error);
      await stopCapture('mic');
    }
    try {
      await systemStartup;
      const hasSystem = !!systemStream?.getAudioTracks().some((track) => track.readyState === 'live');
      const hasMic = !!micStream?.getAudioTracks().some((track) => track.readyState === 'live');
      await window.api.setRecording(true, hasMic, hasSystem);
      if (micError && hasSystem) showStatus({ key: 'systemOnlyMicDenied' });
    } catch (error) {
      await Promise.all([stopCapture('mic'), stopCapture('system')]);
      throw error;
    }
  } finally {
    togglingRecording = false;
    renderState();
  }
});

studentSelect.onchange = () => {
  const id = studentSelect.value;
  studentSelect.value = state.activeStudentId;
  void run(async () => {
    if (await confirmReset('confirmSwitch')) {
      await window.api.selectStudent(id);
    }
  });
};
function scheduleTopicSave(delay) {
  const id = topicStudentId;
  const topic = topicInput.value.trim();
  clearTimeout(topicTimer);
  if (!id || topic === getActiveStudent()?.currentTopic) return;
  topicTimer = setTimeout(() => { void run(() => window.api.updateTopic(id, topic)); }, delay);
}
topicInput.oninput = () => scheduleTopicSave(300);
topicInput.onchange = () => scheduleTopicSave(0);
topicInput.onkeydown = (event) => {
  if (event.key === 'Enter') topicInput.blur();
};

document.getElementById('calSyncBtn').onclick = () => run(async () => {
  overlayMenu.hidePopover();
  showStatus({ key: 'calendarChecking' });
  const result = await window.api.syncCalendar();
  if (!result.configured) showStatus({ key: 'calendarSetup' });
  else if (result.error) showStatus(result.error);
  else if (!result.lesson) showStatus({ key: 'emptyCalendar' });
  else showStatus({ key: 'calendarReady' });
});

calCreateBtn.onclick = () => openStudentModal(null, state.pendingCalendarName || '');
editStudentBtn.onclick = () => openStudentModal(getActiveStudent());
addStudentBtn.onclick = document.getElementById('firstStudentBtn').onclick = () => openStudentModal(null);
document.getElementById('closeModalBtn').onclick = closeStudentModal;
document.getElementById('cancelModalBtn').onclick = closeStudentModal;

saveStudentBtn.onclick = async () => {
  const name = mName.value.trim();
  if (!name) {
    modalError.textContent = copy('errorName');
    mName.focus();
    return;
  }
  saveStudentBtn.disabled = true;
  modalError.textContent = '';
  try {
    if (mId.value !== state.activeStudentId && !await confirmReset('confirmSwitch')) return;
    await window.api.saveStudent({
      id: mId.value || undefined,
      name,
      calendarAliases: mAliases.value.split(',').map((alias) => alias.trim()).filter(Boolean),
      level: mLevel.value.trim(),
      subject: mSubject.value.trim(),
      responseLanguage: mResponseLanguage.value,
      interests: mInterests.value.trim(),
      goals: mGoals.value.trim(),
      notes: mNotes.value.trim(),
    });
    closeStudentModal();
    showStatus({ key: 'profileSaved' });
  } catch (error) {
    modalError.textContent = errorMessage(error);
  } finally {
    saveStudentBtn.disabled = false;
  }
};

deleteStudentBtn.onclick = async () => {
  const id = mId.value;
  try {
    if (id && await window.api.confirm(copy('confirmDelete', { name: mName.value.trim() }))) {
      await window.api.deleteStudent(id);
      closeStudentModal();
      showStatus({ key: 'profileDeleted' });
    }
  } catch (error) {
    modalError.textContent = errorMessage(error);
  }
};

document.getElementById('grabClipBtn').onclick = () => run(window.api.grabClipboardContext);
for (const button of document.querySelectorAll('[data-act]')) {
  button.onclick = () => {
    if (!state.keyConfigured) return openSettings();
    overlayMenu.hidePopover();
    void run(() => window.api.triggerAction(button.dataset.act));
  };
}
function sendCustomAsk() {
  const question = customAskInput.value.trim();
  if (!question) return;
  if (!state.keyConfigured) return openSettings();
  void run(() => window.api.triggerAction('custom', question));
}
copyAnswerBtn.onclick = () => run(() => window.api.copyText(state.lastRawAnswer));
newLessonBtn.onclick = () => run(async () => {
  overlayMenu.hidePopover();
  if (await confirmReset('confirmNew')) {
    await window.api.newLesson();
  }
});
document.getElementById('hideBtn').onclick = () => { overlayMenu.hidePopover(); window.api.hideWindow(); };
document.getElementById('quitBtn').onclick = () => run(async () => {
  if (await confirmReset('confirmQuit')) window.api.quitApp();
});

function appendTranscript(line) {
  const row = document.createElement('div');
  row.className = 'line';
  const speaker = document.createElement('span');
  speaker.className = 'line-speaker';
  speaker.textContent = line.speaker === 'student' ? copy('studentSpeaker') : copy('teacherSpeaker');
  const time = document.createElement('time');
  time.className = 'line-time';
  time.dateTime = line.time;
  time.textContent = window.lessonCopilotLocale.formatDate(state.locale, line.time, { hour: '2-digit', minute: '2-digit' });
  row.classList.toggle('teacher-line', line.speaker === 'teacher');
  row.append(time, speaker, document.createTextNode(line.text));
  transcriptEl.appendChild(row);
  conversation.hidden = false;
  if (transcriptEl.childElementCount > 100) transcriptEl.firstElementChild.remove();
}
window.api.onTranscript((line) => {
  appendTranscript(line);
  transcriptEl.scrollTop = transcriptEl.scrollHeight;
});

window.api.onAnswer(({ answer, meta }) => {
  state.lastRawAnswer = answer;
  renderAnswer(answer);
  document.getElementById('answerPanel').scrollTop = 0;
  copyAnswerBtn.classList.add('show');
  visibleMeta = meta || null;
  answerMeta.textContent = message(visibleMeta);
  answerMeta.classList.toggle('show', !!meta);
});

window.api.onStatus(showStatus);
window.api.onLessonReset(() => {
  transcriptEl.replaceChildren();
  conversation.hidden = true;
  conversation.classList.remove('expanded');
  transcriptToggle.setAttribute('aria-expanded', 'false');
  notesPanel.hidePopover();
  answerEl.replaceChildren();
  state.lastRawAnswer = '';
  copyAnswerBtn.classList.remove('show');
  answerMeta.classList.remove('show');
  visibleMeta = null;
  customAskInput.value = '';
  showStatus({ key: 'ready' });
});

function applyState(next) {
  const previousLocale = state.locale;
  Object.assign(state, next);
  renderState();
  renderCalendar(next.calendar);
  if (previousLocale !== state.locale) {
    if (state.lastRawAnswer) renderAnswer(state.lastRawAnswer);
    answerMeta.textContent = message(visibleMeta);
    showStatus(visibleStatus);
    transcriptEl.replaceChildren();
    for (const line of state.transcript ?? []) appendTranscript(line);
  }
  if (!state.isRecording && !state.recordingBusy && !togglingRecording && (micStream || systemStream)) {
    void run(async () => { await Promise.all([stopCapture('mic'), stopCapture('system')]); });
  }
}
document.getElementById('localeSelect').onchange = async (event) => {
  try { await window.api.setLocale(event.target.value); }
  catch (error) {
    event.target.value = state.locale;
    showStatus(errorMessage(error));
  }
};
document.getElementById('askForm').onsubmit = (event) => {
  event.preventDefault();
  sendCustomAsk();
};
window.api.onStateSync(applyState);
renderState();
void run(async () => {
  const initial = await window.api.getState();
  applyState(initial);
  if (!state.keyConfigured) openSettings();
  transcriptEl.replaceChildren();
  for (const line of initial.transcript) appendTranscript(line);
  transcriptEl.scrollTop = transcriptEl.scrollHeight;
});
