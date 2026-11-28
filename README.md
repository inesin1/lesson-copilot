# Lesson Copilot

[![CI](https://github.com/inesin1/lesson-copilot/actions/workflows/ci.yml/badge.svg)](https://github.com/inesin1/lesson-copilot/actions/workflows/ci.yml) [Beta release](https://github.com/inesin1/lesson-copilot/releases/tag/v2.0.0-beta.1) · [MIT license](LICENSE) · [Contributing](CONTRIBUTING.md)

A desktop copilot for online teachers on macOS, Windows, and Linux. Follow a live transcript, get a question or exercise when a student gets stuck, and prepare a recap with homework after the lesson.

Use it for a programming lesson, language tutoring, or any other subject. A student profile holds the subject, level, goals, and lesson history. The interface and teacher-facing answers are available in English, Russian, and German. Set a separate language for each student's recap if needed. The transcript preserves the languages spoken during the call.

<img src="docs/lesson-copilot.png" width="440" alt="Lesson Copilot during a Python lesson, showing a Python snippet, a copy-code action, and the latest two transcript lines.">

[Russian lesson on a light background](docs/language-lesson-light.png)

## Quick start

You need Node.js 22 or newer and an [OpenRouter API key](https://openrouter.ai/keys).

```sh
git clone --branch v2.0.0-beta.1 https://github.com/inesin1/lesson-copilot.git
cd lesson-copilot
npm ci
```

Copy `.env.example` to `.env` (`cp .env.example .env` on macOS and Linux, or `Copy-Item .env.example .env` in PowerShell). Set `OPENROUTER_API_KEY` in `.env`, then run `npm start`. Choose a language in the overlay and add a student. Enter a subject such as **Intro to Python** or **Russian as a foreign language**, then enter the topic for this lesson.

### Audio setup

| Platform | System audio |
| --- | --- |
| macOS 14.2+ | Allow microphone access and **System Audio Recording Only** under **System Settings → Privacy & Security**. If macOS skips the system audio prompt, add the terminal or editor used to launch the copilot, then restart it. |
| Windows 10/11 | Captures the playback device through Windows audio loopback. Allow desktop apps to use the microphone in Windows privacy settings. |
| Linux | Captures the default playback monitor with `parec`. Install `pulseaudio-utils` on Debian or Ubuntu and use PulseAudio or PipeWire with its PulseAudio-compatible server running. |

If Ubuntu blocks Electron's sandbox helper when launching from source, add a per-application AppArmor profile for the absolute path to `node_modules/electron/dist/electron` in your checkout. Grant that profile `userns,` and reload it with `sudo apparmor_parser -r /etc/apparmor.d/lesson-copilot-electron`. See the [Ubuntu AppArmor example](https://documentation.ubuntu.com/release-notes/24.04/#unprivileged-user-namespace-restrictions).

Headphones help keep the two channels separate. If one source is unavailable, the copilot can record the other source and shows which one is active.

## During a lesson

1. Select a student and start recording. The transcript marks microphone audio as **Teacher** and system audio as **Student**.
2. Ask a question, start an exercise, or request an explanation from the panel. Find discussion prompts, feedback, and screen help in the menu. Open **Notes** to attach copied material, or expand **Transcript** to see earlier lines. Turn on **Solid background** in the menu if the material behind the overlay makes it harder to read.
3. Pause the recording to keep the current lesson open. When you ask for a recap, the copilot waits for the last audio, saves the recap and homework to the student's history, and copies the student-facing message for you to review and share.
4. Choose **New lesson** or switch students when you're ready to clear the current transcript and notes.

| macOS | Windows / Linux | Action |
| --- | --- | --- |
| `⌘⇧H` | `Ctrl+Shift+H` | Show or hide the overlay |
| `⌘⇧1` | `Ctrl+Shift+1` | Suggest discussion prompts |
| `⌘⇧2` | `Ctrl+Shift+2` | Suggest a short exercise |
| `⌘⇧3` | `Ctrl+Shift+3` | Review student responses |
| `⌘⇧4` | `Ctrl+Shift+4` | Explain a concept |
| `⌘⇧5` | `Ctrl+Shift+5` | Generate a recap and homework |
| `⌘⇧S` | `Ctrl+Shift+S` | Ask about what is on screen |
| `⌘⇧B` | `Ctrl+Shift+B` | Add clipboard text as lesson notes |

Global shortcuts and screen capture on Wayland depend on the desktop portal. The overlay controls stay available if a shortcut cannot be registered.

## Optional calendar

Set `CALENDAR_ICAL_URL` to a private iCalendar feed. For Google Calendar, use the **Secret address in iCal format** under **Integrate calendar**. You can use a separate lesson calendar or set `CALENDAR_KEYWORDS` to match your own event titles. Add the names used in event titles as aliases on student profiles.

Calendar sync looks for a current lesson or one starting within 25 minutes. It selects an unambiguous match when the current lesson context is clear. It supports one-time events, weekly repeats, and individual reschedules or cancellations. `GOOGLE_CALENDAR_ICAL_URL` remains available as a fallback for earlier installs.

## Data and screen sharing

- Student profiles and completed recaps stay in `data/students.json`. Interface settings are saved in the app's per-user data directory. Active lesson transcripts and audio are kept in memory.
- OpenRouter receives audio during recording. Copilot requests send relevant profile details, notes, and transcript excerpts. The screen action also sends an image of the selected display. Allow screen capture if the system prompts you. Wayland may show a display picker. Get the participants' consent before recording and check what is visible before sending a screenshot.
- Overlay exclusion from screen sharing depends on the operating system and the sharing app. The overlay can appear in a full-display share, including on Linux and in macOS apps using ScreenCaptureKit. To keep it off the shared display, share a specific window or hide the overlay. See the [Electron documentation](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows).

You can override the default models with `STT_MODEL` and `TUTOR_MODEL`. The transcription model needs audio input. The copilot model needs image input for screen help and JSON mode for recaps.

## Development

Run `npm test` to compile the app and run the offline tests. Run `npm run test:smoke` after building to exercise Electron with simulated audio and API responses. The CI matrix runs both checks on macOS, Windows, and Linux. The sample file at `data/students.example.json` shows the student profile format. A new install starts with an empty student list.

See the [contributor guide](CONTRIBUTING.md) for the source layout and the [changelog](CHANGELOG.md) for release notes.
