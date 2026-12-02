# Lesson Copilot

[![CI](https://github.com/inesin1/lesson-copilot/actions/workflows/ci.yml/badge.svg)](https://github.com/inesin1/lesson-copilot/actions/workflows/ci.yml) [Download beta](https://github.com/inesin1/lesson-copilot/releases/tag/v2.0.0-beta.3) · [MIT license](LICENSE) · [Contributing](CONTRIBUTING.md)

A desktop copilot for online teachers on macOS, Windows, and Linux. Follow a live transcript, get a question or exercise when a student gets stuck, and prepare a recap with homework after the lesson.

Use it for a programming lesson, language tutoring, or any other subject. A student profile holds the subject, level, goals, and lesson history. The interface and teacher-facing answers are available in English, Russian, and German. Set a separate language for each student's recap if needed. The transcript preserves the languages spoken during the call.

<img src="docs/lesson-copilot.png" width="440" alt="Lesson Copilot during a Python lesson, showing a Python snippet, a copy-code action, and the latest two transcript lines.">

[Russian lesson on a light background](docs/language-lesson-light.png)

## Install the beta

Download the installer for your computer from [GitHub Releases](https://github.com/inesin1/lesson-copilot/releases/tag/v2.0.0-beta.3). The installers include the Electron runtime.

| Platform | Installer |
| --- | --- |
| macOS 14.2+ | Open the `.dmg` for Apple silicon (`arm64`) or Intel (`x64`). Drag **Lesson Copilot** to **Applications**. |
| Windows 10/11 (x64) | Run the `.exe` installer, then open **Lesson Copilot** from the Start menu. |
| Debian or Ubuntu (x64) | Install the downloaded `.deb` with `sudo apt install ./Lesson-Copilot-2.0.0-beta.3-linux-x64.deb`, then open **Lesson Copilot** from the app menu. |

The macOS beta is not notarized, and the Windows installer is not Authenticode-signed. macOS Gatekeeper or Windows SmartScreen may show a warning. The release includes SHA-256 checksums. On macOS, see [Apple's guidance](https://support.apple.com/en-us/102445) for opening a trusted app from outside the App Store.

On first launch, paste your [OpenRouter API key](https://openrouter.ai/keys) into **OpenRouter settings** and save it. Add a learner and enter the lesson topic. Use the overlay menu to change the key or switch interface languages.

To build from source, install Node.js 22 or newer and run these commands.

```sh
git clone --branch v2.0.0-beta.3 https://github.com/inesin1/lesson-copilot.git
cd lesson-copilot
npm ci
npm start
```

Source installs also accept `OPENROUTER_API_KEY` in a local `.env` copied from `.env.example`.

### Update an installed copy

Installed copies with the update checker look for a new release at launch and periodically while running. You can also use **Check for updates** in the overlay menu. When a compatible release is available, choose **Download** to fetch the installer. The app verifies its SHA-256 checksum before offering to open it. On Linux, **Show package** reveals the downloaded `.deb` so you can install it through your package manager.

The checker follows your release channel. Beta builds can see newer beta and stable releases. Stable builds only see stable releases. If your older build has no update command, download its replacement from [GitHub Releases](https://github.com/inesin1/lesson-copilot/releases).

### Audio setup

| Platform | System audio |
| --- | --- |
| macOS 14.2+ | Allow microphone access and **System Audio Recording Only** under **System Settings → Privacy & Security**. If macOS skips the system audio prompt, add Lesson Copilot, or the terminal or editor for a source checkout, then restart it. |
| Windows 10/11 | Captures the playback device through Windows audio loopback. Allow desktop apps to use the microphone in Windows privacy settings. |
| Linux | Captures the default playback monitor with `parec`. Install `pulseaudio-utils` on Debian or Ubuntu and use PulseAudio or PipeWire with its PulseAudio-compatible server running. |

If Ubuntu blocks Electron's sandbox helper when launching from source, add a per-application AppArmor profile for the absolute path to `node_modules/electron/dist/electron` in your checkout. Grant that profile `userns,` and reload it with `sudo apparmor_parser -r /etc/apparmor.d/lesson-copilot-electron`. See the [Ubuntu AppArmor example](https://documentation.ubuntu.com/release-notes/24.04/#unprivileged-user-namespace-restrictions).

Headphones help keep the two channels separate. If one source is unavailable, the copilot can record the other source and shows which one is active.

## During a lesson

1. Select a student and start recording. The transcript marks microphone audio as **Teacher** and system audio as **Student**.
2. Ask a question, start an exercise, or request an explanation from the panel. Find discussion prompts, feedback, and screen help in the menu. Open **Notes** to attach copied material, or expand **Transcript** to see earlier lines. Turn on **Solid background** in the menu if the material behind the overlay makes it harder to read.
3. Pause the recording to keep the current lesson open. When you ask for a recap, the copilot waits for the last audio, saves the recap and homework to the student's history, and copies the student-facing message for you to review and share.
4. Choose **New lesson** or switch students when you're ready to clear the current transcript and notes.

Turn on **Auto-answer questions** for short suggested replies while recording. When the system audio transcript marks a student turn as a question, the copilot sends it and recent lesson context to OpenRouter and shows a draft in the overlay. Replies arrive after transcription and depend on the connection and model. Manual actions take priority, and pausing the recording stops automatic replies.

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

Set `CALENDAR_ICAL_URL` in `.env` to a private iCalendar feed. Use the app user-data directory for an installed copy and the checkout root when running from source. For Google Calendar, use the **Secret address in iCal format** under **Integrate calendar**. You can use a separate lesson calendar or set `CALENDAR_KEYWORDS` to match your own event titles. Add the names used in event titles as aliases on student profiles.

Calendar sync looks for a current lesson or one starting within 25 minutes. It selects an unambiguous match when the current lesson context is clear. It supports one-time events, weekly repeats, and individual reschedules or cancellations. `GOOGLE_CALENDAR_ICAL_URL` remains available as a fallback for earlier installs.

## Data and screen sharing

- Student profiles and completed recaps stay in `data/students.json`. For installed copies, that path is relative to the app user-data directory. Source checkouts keep their existing file in the checkout.
- The app user-data directory is normally `~/Library/Application Support/Lesson Copilot` on macOS, `%APPDATA%/Lesson Copilot` on Windows, and `$XDG_CONFIG_HOME/Lesson Copilot` (default `~/.config/Lesson Copilot`) on Linux. To move from the source beta, close the app and copy the existing `data/students.json` into that directory's `data` folder.
- Keys saved in the UI use the operating system's keyring when available. Otherwise the key is stored in the local settings file with owner-only access on Linux. Active lesson transcripts and audio are kept in memory.
- OpenRouter receives audio during recording. Copilot requests send relevant profile details, notes, and transcript excerpts. The screen action also sends an image of the selected display. Allow screen capture if the system prompts you. Wayland may show a display picker. Get the participants' consent before recording and check what is visible before sending a screenshot.
- Overlay exclusion from screen sharing depends on the operating system and the sharing app. The overlay can appear in a full-display share, including on Linux and in macOS apps using ScreenCaptureKit. To keep it off the shared display, share a specific window or hide the overlay. See the [Electron documentation](https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows).

By default, OpenRouter tries Gemini 3.1 Flash Lite first. The fallback is Voxtral Small 24B for transcription and GPT-4.1 Mini for copilot actions. Your OpenRouter privacy and provider settings apply to both models in each request. You can choose a different model with `STT_MODEL` or `TUTOR_MODEL`. The transcription model needs audio input through the Responses API. The copilot model needs image input for screen help and JSON mode for recaps.

## Development

Run `npm test` to compile the app and run the offline tests. Run `npm run test:smoke` after building to exercise Electron with simulated audio and API responses. The CI matrix runs both checks on macOS, Windows, and Linux. The sample file at `data/students.example.json` shows the student profile format. A new install starts with an empty student list.

See the [contributor guide](CONTRIBUTING.md) for the source layout and the [changelog](CHANGELOG.md) for release notes.
