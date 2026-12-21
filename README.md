# DevSpeak

DevSpeak is an app that helps Vietnamese software developers **say** the English they need at work: daily stand-ups, code reviews, client calls, explaining a bug, interviews.

Many vocabulary apps only teach you to recognise a word. DevSpeak makes you produce the whole sentence out loud. Each card is a work situation described in Vietnamese ("You didn't hear the client clearly; ask them to repeat the last part"). You say the English, record yourself, compare with the model sentence, and grade how it went.

## What it does

- **Short mixed rounds.** Each round mixes quick quizzes (recognise the sentence) with speaking (say it yourself). Pick 5, 10, 20 or 50 cards.
- **Spaced repetition that only trusts your voice.** Reviews are scheduled with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs), and only your speaking grade moves a card's next review. Getting a multiple-choice question right doesn't prove you can say the sentence.
- **New cards are met before they are spoken.** A new card is quizzed first, then spoken a few cards later. A card you miss gets a second quiz in another form, then you say it again.
- **Quiz-only mode** for when you can't talk out loud (on the bus, in the office): 10 questions, no schedule changes.
- **Listen tab:** dictation, sound pairs and IT words, to train your ear for fast American speech. **Speak tab:** free speaking practice.
- **72 built-in sentences** in 8 topics: client calls, stand-up, code review, explaining technical work, fintech, small talk, daily life, interviews. You can add your own cards.
- **Vietnamese or English interface**, light or dark, four colour themes.
- **Your data stays on your device.** No account yet; you can export everything to a JSON file from Settings.

## Screenshots

| Today | Cards | Quiz | Speaking |
| --- | --- | --- | --- |
| <img src="docs/screenshots/today.png" width="200" alt="Today tab: the week's streak and today's activities"> | <img src="docs/screenshots/cards.png" width="200" alt="Cards tab: today's cards, a short round, and quiz-only mode"> | <img src="docs/screenshots/quiz-right.png" width="200" alt="A quiz answered right, with the sentence, its situation and a tip"> | <img src="docs/screenshots/say-flipped.png" width="200" alt="A speaking card flipped to the model sentence, with Again, Hard, Good and Easy grades"> |

| Round done | Listen | Settings (dark, Ocean) | Today (dark) |
| --- | --- | --- | --- |
| <img src="docs/screenshots/results.png" width="200" alt="Results after a round: cards recognised and spoken"> | <img src="docs/screenshots/listen.png" width="200" alt="Listen tab: dictation, sound pairs and IT words"> | <img src="docs/screenshots/settings-dark.png" width="200" alt="Settings in dark mode with the four colour themes"> | <img src="docs/screenshots/today-dark.png" width="200" alt="Today tab in dark mode with the Ocean theme"> |

## Repository layout

```text
.
├── dev-speak/          the app (Expo, React Native, TypeScript)
│   ├── src/app/        screens (expo-router)
│   ├── src/components/ UI building blocks
│   ├── src/lib/        app logic as pure functions, with unit tests next to each file
│   ├── src/data/       built-in cards and practice sentences
│   ├── src/i18n/       Vietnamese and English text
│   └── e2e/            Playwright end-to-end tests
├── docs/screenshots/   the pictures in this README
├── replica/            design docs: architecture, data model, build plan
├── .claude/skills/     project skills for Claude Code
└── index.html          the first prototype, a single HTML page
```

## Running the app

All commands are run from the `dev-speak/` folder.

### What you need

- **Node.js 22** or newer, with npm.
- **Git.**
- For the phone: the **Expo Go** app for **SDK 58** ([Android](https://play.google.com/store/apps/details?id=host.exp.exponent), [iOS](https://apps.apple.com/app/expo-go/id982107779)).
- For the Android emulator: **Android Studio**.
- For the end-to-end tests: **Google Chrome**.

Install the packages once:

```bash
cd dev-speak
npm install
```

### In a web browser (PC or Mac)

```bash
npm run web
```

Open <http://localhost:8081>. The app is built for a phone, so it looks best with the browser narrowed down, or in the browser's device mode (F12, then the phone icon).

The browser asks for the microphone the first time you record. It only allows the microphone on `localhost` or over `https`.

### On your own phone (Android or iPhone)

1. Put the phone and the computer on the same Wi-Fi.
2. Start the dev server:

   ```bash
   npm start
   ```

3. Scan the QR code shown in the terminal:
   - **Android:** open Expo Go and tap "Scan QR code".
   - **iPhone:** open the Camera app and tap the link that appears.

The app reloads by itself when you save a file. Press `r` in the terminal to reload by hand.

If the phone can't reach the computer (a different network, or office Wi-Fi that blocks devices from seeing each other), use a tunnel instead:

```bash
npx expo start --tunnel
```

### On the Android emulator

1. In Android Studio, open **Device Manager** and create a phone with a recent system image (API 34 or newer works).
2. Start the emulator and wait for the home screen.
3. Run:

   ```bash
   npm run android
   ```

   Expo installs Expo Go on the emulator the first time, then opens the app. If the dev server is already running, press `a` in its terminal instead.

The emulator uses your computer's microphone for recording. If recording stays silent, open the emulator's **Extended controls** (`...`) → **Microphone** and turn on "Virtual microphone uses host audio input".

### On the iOS Simulator (Mac only)

With Xcode installed:

```bash
npm run ios
```

iPhone support is not tested as carefully as Android and web yet. Reminders on iPhone come in a later milestone.

## Tests

```bash
npm test            # unit tests (Node's built-in test runner)
npm run typecheck   # TypeScript, no output files
npm run e2e         # end-to-end tests in Chrome
```

- **Unit tests** sit next to the code they test (`src/lib/round.ts` → `src/lib/round.test.ts`) and run straight on Node, with no build step.
- **End-to-end tests** start the web app on port 8081 (or reuse a running one) and drive it in your installed Chrome at a phone's size, 360 × 800. They use a fake microphone and a fake English voice, so no sound plays. The account and sync tests also start the server on port 3000 (`npm run serve` in `server/`), which needs DynamoDB Local in Docker: run `npm run db:start` in `server/` first.

All three should pass before every commit.

## Accounts and sync

Progress, cards and the profile can follow you between devices once you log in. Sign-up is by invite code from the owner. On your own machine, the app talks to the local server (`server/README.md`); for a build, set `EXPO_PUBLIC_API_URL` to the deployed URL. Without a login everything stays on the device, as before.

## Good to know

- **Expo Go must match the SDK.** This project uses Expo SDK 58. An Expo Go from another SDK says "incompatible" and won't open it.
- **Hermes, the JavaScript engine on phones, lags behind Node.** For example, it has no `Array.prototype.toSorted`. Code in `src/` uses `[...items].sort()` instead. Tests run on Node, so they won't catch this; try changes on a phone or emulator too.
- **Saved data:** on a phone it is kept in the app's storage; on the web it is kept in the browser's local storage for `localhost:8081`. Clearing site data on the web starts you fresh.

## Design docs

- [replica/architecture.en.md](replica/architecture.en.md): how rounds, scheduling, sync, accounts and reminders work, and why.
- [replica/dynamodb.md](replica/dynamodb.md): the server data model for M2.
- [replica/plan.en.md](replica/plan.en.md): the build plan, step by step.

Vietnamese versions sit next to each one (`architecture.md`, `plan.md`).
