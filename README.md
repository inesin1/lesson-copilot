# Lesson Copilot

A macOS desktop copilot for online teachers. Follow a live transcript, get a question or exercise when a student gets stuck, and prepare a recap with homework after the lesson.

Use it for a programming lesson, language tutoring, or any other subject. A student profile holds the subject, level, goals, and lesson history. The interface and teacher-facing answers are available in English, Russian, and German. Set a separate language for each student's recap if needed. The transcript preserves the languages spoken during the call.

<img src="docs/lesson-copilot.png" width="470" alt="Lesson Copilot during a Python lesson, showing an exercise prompt and a transcript with learner and teacher labels.">

## Quick start

You need macOS 14.2 or newer, Node.js 22 or newer, and an [OpenRouter API key](https://openrouter.ai/keys).

```sh
git clone https://github.com/inesin1/lesson-copilot.git
cd lesson-copilot
npm ci
cp .env.example .env
```

Set `OPENROUTER_API_KEY` in `.env`, then run `npm start`. Choose a language in the overlay and add a student. Enter a subject such as **Intro to Python** or **Russian as a foreign language**, then enter the topic for this lesson.

When prompted, allow microphone and system audio access in **System Settings → Privacy & Security**. If macOS skips the system audio prompt, add the app used to launch the copilot under **Screen & System Audio Recording → System Audio Recording Only**, then restart the copilot. If a source fails to start, the other source can still run. Headphones help keep your microphone separate from the audio coming from the call.

## During a lesson

1. Select a student and start recording. The transcript marks microphone audio as **Teacher** and system audio as **Student**.
2. Use the copilot controls to get discussion prompts, an exercise, feedback on student responses, or an explanation. You can also ask a question or attach copied material as lesson notes.
3. Pause the recording to keep the current lesson open. When you ask for a recap, the copilot waits for the last audio, saves the recap and homework to the student's history, and copies the student-facing message for you to review and share.
4. Choose **New lesson** or switch students when you're ready to clear the current transcript and notes.

| Shortcut | Action |
| --- | --- |
| `⌘⇧H` | Show or hide the overlay |
| `⌘⇧1` | Suggest discussion prompts |
| `⌘⇧2` | Suggest a short exercise |
| `⌘⇧3` | Review student responses |
| `⌘⇧4` | Explain a concept |
| `⌘⇧5` | Generate a recap and homework |
| `⌘⇧S` | Ask about the display under the pointer |
| `⌘⇧B` | Add clipboard text as lesson notes |

## Optional calendar

Set `CALENDAR_ICAL_URL` to a private iCalendar feed. For Google Calendar, use the **Secret address in iCal format** under **Integrate calendar**. You can use a separate lesson calendar or set `CALENDAR_KEYWORDS` to match your own event titles. Add the names used in event titles as aliases on student profiles.

Calendar sync looks for a current lesson or one starting within 25 minutes. It selects an unambiguous match when the current lesson context is clear. It supports one-time events, weekly repeats, and individual reschedules or cancellations. `GOOGLE_CALENDAR_ICAL_URL` remains available as a fallback for earlier installs.

## Data and screen sharing

- Student profiles and completed recaps stay in `data/students.json`. Interface settings are saved in the app's macOS user-data directory. Active lesson transcripts and audio are kept in memory.
- OpenRouter receives audio during recording. Copilot requests send relevant profile details, notes, and transcript excerpts. The screen action also sends an image of the selected display and requires macOS Screen Recording permission. Get the participants' consent before recording and check what is visible before sending a screenshot.
- Apps using ScreenCaptureKit can include the overlay in a full-display share. Share a specific window or hide the overlay before sharing the display. See the [Electron documentation](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows).

You can override the default models with `STT_MODEL` and `TUTOR_MODEL`. The transcription model needs audio input. The copilot model needs image input for screen help and JSON mode for recaps.

## Development

Run `npm test` to compile the app and run the offline tests. The sample file at `data/students.example.json` shows the student profile format. A new install starts with an empty student list.
