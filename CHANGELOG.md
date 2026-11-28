# Changelog

## 2.0.0-beta.2 (2026-11-28)

- Prebuilt installers for macOS (Apple silicon and Intel), Windows x64, and Debian/Ubuntu x64.
- First-launch OpenRouter setup in the overlay, with local key storage.
- Installed copies keep learner data in the user's application data directory.
- SHA-256 checksums are included with the release downloads.

See the [installation guide](https://github.com/inesin1/lesson-copilot/blob/v2.0.0-beta.2/README.md#install-the-beta) for platform requirements.

## 2.0.0-beta.1 (2026-11-28)

The first public beta of Lesson Copilot is available as a source release for macOS, Windows, and Linux. Follow the setup guide to run it with Node.js and an OpenRouter API key.

- Live audio transcription with separate learner and teacher channels, plus a microphone-only fallback.
- In-lesson questions, exercises, explanations, screen context, and saved recaps with homework.
- English, Russian, and German interfaces, with the recap language set per learner.
- A compact translucent overlay, an expandable transcript, and a copy action for individual code snippets.
- Optional iCalendar sync for upcoming lessons, reschedules, and cancellations.

Automated tests use synthetic audio and mocked API responses. See the [README](https://github.com/inesin1/lesson-copilot/blob/v2.0.0-beta.1/README.md) for platform requirements and audio permissions.
