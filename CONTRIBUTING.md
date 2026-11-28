# Contributing

## Set up the project

Install Node.js 22 or newer and run `npm ci`. See the [README](README.md) for platform-specific audio setup. To try the app with OpenRouter, copy `.env.example` to `.env` and add your API key. The test suite uses synthetic audio and stubbed API responses.

```sh
npm test
npm run test:smoke
```

Run the smoke test from a desktop session or with `xvfb-run -a npm run test:smoke` on Linux. On Ubuntu, follow the AppArmor setup in the [README](README.md#audio-setup). GitHub Actions checks the lesson workflow on macOS, Windows, and Ubuntu.

## Find the code

| Path | Responsibility |
| --- | --- |
| `src/main/` | Electron lifecycle, IPC, calendar, and student storage |
| `src/main/audio/` | System audio capture on Linux and WAV segmentation |
| `src/main/copilot/` | Prompt construction and OpenRouter requests |
| `src/preload/` | The API exposed to the renderer |
| `src/renderer/` | Overlay, microphone capture, Windows loopback, and interface translations |
| `src/shared/` | Shared types and localized backend messages |

## Open a pull request

- Keep changes focused and describe how you verified them.
- Update English, Russian, and German strings together when changing visible controls.
- Include screenshots for visual changes. Use fictional profiles and transcripts.
- Keep `.env`, private calendar URLs, student data, and real lesson transcripts out of commits, issues, and screenshots.

For bug reports, include the OS, app version or commit, reproduction steps, and the relevant error with sensitive values removed. Use [private vulnerability reporting](SECURITY.md) for security issues.
