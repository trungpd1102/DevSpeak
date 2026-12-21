# DevSpeak build plan, from the beginning

Date: 2026-12-18. Based on `architecture.en.md`. Vietnamese version: `plan.md`.
Status: M0 and M1 built (2026-12-18); M1 waits for a week of real use. Each step ends with a checkbox and a test that proves it works.

## The frame

| fact | effect on the plan |
| --- | --- |
| 8 to 12 free hours a week, no nights | a week is about 10 hours; a milestone is 2 to 3 weeks |
| the app already works (cards, FSRS, dictation, pairs, speaking) | nothing is thrown away; each step keeps the app usable |
| `npm test`, `npm run typecheck` and `npm run e2e` must stay green | run all three before every commit; every step ships with unit tests (`*.test.ts` next to the code) and an e2e test of its user flow (`e2e/*.spec.ts`, Playwright on the web build in Chrome at 360 px) |
| strict TypeScript rules (no loops, no `let`, no `switch`, no `any`) | pure functions in `lib/`, tested with `node --test` |
| the user, not Claude, signs in to AWS, Expo and Google | those steps are marked **user** |

Deploying on top of the existing folder: `src/app` (expo-router screens), `src/components/ui.tsx`, `src/lib`, `src/data`. The server goes in a sibling folder, `server/`, in the same repository.

## Folder layout

```
dev-speak/                      repository root
├── replica/                    design docs
├── .claude/skills/             ui-ux-pro-max, devspeak-security
├── dev-speak/                  the Expo app
│   └── src/
│       ├── app/                routes only: (tabs)/, (auth)/ (login, signup, reset), round, settings, my-cards; `@/` alias → src
│       ├── components/         ui.tsx, Planet.tsx, round/ (QuizStep, SayStep, Feedback, Results)
│       ├── data/               cards.ts (first-start copy of the shared set), listening.ts, speaking.ts
│       ├── i18n/               vi.ts, en.ts, index.ts (useT, startLang, formatters)
│       ├── lib/                pure functions + tests: srs, progress, quiz, round, events, cards, profile,
│       │                       auth, api, sync, reminders; store.tsx is the only stateful file
│       └── shared/             imported by the server too; no React, Expo or AWS: validate.ts, types.ts, errorCodes.ts
└── server/                     own package.json, Node 22
    ├── template.yaml           SAM: api and remind Lambdas, 7 tables, schedule, IAM, function URL, CloudFront
    ├── samconfig.toml          dev and prod
    ├── src/domain/            pure rules, no I/O: password, token, batch numbering, reminder timing
    ├── src/usecases/           one function per route and job: signup … suggest, remind
    ├── src/ports/              interfaces the use cases need: UserStore, CardStore, SessionStore, Suggester, Pusher, Clock
    ├── src/adapters/           dynamodb/ (items, one function per access pattern), bedrock, webpush, ssm
    ├── src/entry/              http/ (router + api), scheduled/remind, cli/ (invite, reset, users, cards; all require --stage)
    ├── test/                   node --test; DynamoDB Local; Bedrock stubbed
    └── web/                    CloudFront headers and the expo export upload script
```

Rules: screens render and call `store.tsx`; `store.tsx` calls pure functions in `lib/`. `src/shared/` is the contract between app and server, bundled into the Lambda by SAM's esbuild. `entry/http/router.ts` is the only file that sees the function-URL event. `adapters/dynamodb/` is the only place that builds DynamoDB commands; use cases talk to ports. See "Patterns" in the architecture. Owner commands use the owner's AWS login, never the URL.

## Milestones

| M | name | result when done | weeks |
| --- | --- | --- | --- |
| M0 | Ground | own git repository, two languages, new fonts and colours | 2 |
| M1 | Round | quizzes and speaking in one round, D01 to D04 | 3 |
| M2 | Server | AWS stack, accounts, profile, sync on PC and Android web | 4 |
| M3 | Reminders | Web Push on PC and Android, app opens offline | 2 |
| M4 | Android app and cards | APK, offline reminders, gap quizzes, memory chart, the path | 3 |
| M5 | Voice check (optional) | speech recognition suggests a grade | 2 |

About 16 weeks at 10 hours a week, to the end of M4. Weeks are estimates; after M0 and M1, re-estimate from the real speed.

## M0 Ground (2 weeks)

Goal: the app looks like the mockups and speaks both languages, with no change in what it does.

1. [x] **user** Create a git repository for `dev-speak/` alone (the folder now sits inside a repository covering the whole E drive). Add `.gitignore` for `node_modules`, `.expo`, `.playwright-mcp`, exported sessions and `ke-hoach-12-thang.md`. Done 2026-12-18 (Claude ran `git init`; first commit made).
2. [~] Install `@expo-google-fonts/baloo-2`, `@expo-google-fonts/nunito`, `react-native-svg`, `expo-localization`. Remove Be Vietnam Pro and JetBrains Mono. Installed 2026-12-18. The two old font packages are no longer imported but still in `package.json`: removing them needs `npm uninstall`, which the user runs.
3. [x] `lib/theme.ts`: the colour table from "Visual style", light and dark, plus the four activity colours. Test: every pair listed in the spec has contrast 4.5:1 or more (a small script, run once). Done: colours in `lib/palette.ts` (no React, so `palette.test.ts` checks every pair on each test run), hooks in `lib/theme.ts`.
4. [x] `components/ui.tsx`: clay buttons with a hard bottom edge and a 120 ms press, cards, round buttons, the sliding panel, the planet (SVG). Reduced motion respected. Done; planet in `components/Planet.tsx`.
5. [x] `lib/i18n/vi.ts`, `en.ts`, `index.ts`, `useT()`. Move every string from the four tabs and `my-cards.tsx` into the dictionary. Test: `en` has the type of `vi`; `startLang(['vi-VN'])` is `vi`, `startLang(['en-US'])` is `en`, `startLang([])` is `en`. Done in `src/i18n/` (the folder-layout place). `useT()` returns the dictionary itself (`t.cards.flip`, `t.myCards.saved(3)`), so every key and argument is type-checked.
6. [x] `DeviceSettings.lang` in `store.tsx`, with a language switch on the Today tab for now (it moves to D05 in M1). Dates and intervals through `Intl` in the chosen language. Done. Intervals: `intervalBetween` gives a number and unit; the words come from the dictionary.
7. [~] Walk every screen in both languages at 360 px wide, light and dark. Fix overflow. Done in Chrome at 360 px and on an Android 14 emulator (360 dp phone, `DevSpeak_Phone_API_34`). Fixes: English "Sound pairs" tab; grade buttons broke words on Android ("Agai/n"), so buttons sharing a row now keep each line whole. A real phone is still worth one look.

Done when: `npm test`, `npm run typecheck` green; the app in Chrome and on an Android phone (Expo Go) matches the mockups' colours and fonts; switching language changes every label.

## M1 Round (3 weeks)

Goal: a mixed round of quizzes and speaking, with results. Only speaking changes the schedule.

1. [x] `lib/quiz.ts`: `buildQuestion(card, kind, deck, seed)` for `choose` and `listen`. Tests: 4 different answers, the right one included, same seed gives same question, cards from other topics preferred for wrong answers. Done; the order comes from a seeded hash, not `Math.random`.
2. [x] `lib/round.ts`: `buildRound`, `nextSteps`, `roundSummary`. Tests: due cards first; new cards capped by `newPerDay`; a new card is quizzed before it is spoken, with at least 2 other steps between; Again or Hard adds a quiz in another form then speaking, at most 2 times; quiz results never touch `srs`. Done; `round.ts` never reads or writes `srs`, only the screen grades a speaking step.
3. [x] `progress.ts`: `quiz` count in `DayLog`. Old saves load with defaults (test with a saved object from today's app).
4. [x] D01 Cards: "Start 20 cards", "Just 5 cards". Round size in settings (5, 10, 20, 50).
5. [x] D02 Round: progress bar; quiz step; speaking step reusing today's speaking screen (microphone, metering wave, flip, model with "Listen slowly", self-grade).
6. [x] D03 Feedback panel: slides up, right or wrong with tick or cross, full sentence, note, listen. "I don't remember" counts as wrong.
7. [x] D04 Results: recognized, spoken, cards to say again. Leaving midway keeps graded cards.
8. [x] D05 Settings: round size, language, reminder time field (does nothing yet), export data to a file. Done; on Android the export opens the share sheet, on the web it downloads a file.
9. [x] Quiz-only mode: 10 questions, no schedule change, results say how many cards still wait for speaking.

Done when: 20 cards go through a round on the phone without a crash; tests cover every rule in "Key decisions"; the user has studied with it for a week and the round length feels right.

Checked 2026-12-18 on the Android emulator: a mixed round, a quiz-only round, relearning after Again, results, settings, export, both languages. Fixes: `toSorted` and `findLast` are missing in Hermes on Expo Go, so the code uses a spread copy instead; the "My voice" wave now sits under its button. E2E tests added: `e2e/round.spec.ts` and `e2e/settings.spec.ts`, 18 tests covering every M1 step. They found a bug: the round was built before the voice check finished, so a device with no English voice still got listening questions; the round now waits for the check. Still to do: a 20-card round on a real phone (the deck gave 8 new cards a day) and a week of real use.

## M2 Server (4 weeks)

Goal: log in on PC and phone, study on either, see the same progress on both.

Week 1, shared code and events:

1. [x] `lib/events.ts`: event types, `applyEvent(state, event)`. Tests: shuffling events gives the same state; the later grade wins; counts add up; `removeCard` sticks.
   Done 2026-12-18. Event types live in `src/shared/types.ts`, so the server can import them. The shuffle test applies every order of a mixed set from two devices (120 orders). Paused cards keep the time of the change, so the later change wins in any order. `removeCard` is no longer an event (see "How sync works"); deletions are tombstones, tested in step 3.
2. [x] Route every change in `store.tsx` through events; add the send queue (queued only after login).
   Done 2026-12-18. Grades and practice go through events; cards, recordings and settings don't, since they don't travel in the event log. Reading a save moved to `lib/saved.ts`, so M1 saves are tested: own cards in `custom` gain an owner and an update time. `account` stays null until login (week 4), so the queue stays empty for now. e2e: an M1 card is still listed and studied first; a grade survives a reload. Also checked on the Android emulator, on an existing M1 save.
3. [x] `lib/cards.ts`: `mergeCards(local, downloaded)` with tombstones; cards get `owner` and `updatedAt`; `data/cards.ts` becomes the first-start copy. Tests: later edit wins, tombstone removes, shared and own cards don't collide.
   Done 2026-12-18. Before login, own cards have the owner `me` (no username is that short); any card not owned by `shared` counts as the user's own when merging. `deckOf` also leaves out paused cards. e2e: a deleted card stays deleted after a reload.
4. [x] `lib/validate.ts`: `checkUsername`, `checkPassword`, `checkProfile`, `checkCard`, event and batch checks. Shared by app and server. Tests for each rule in `dynamodb.md`.
   Done 2026-12-18, as `src/shared/validate.ts` with `errorCodes.ts`. Two rules added to `dynamodb.md`: the username `shared` is reserved, because that account would own the built-in cards; card ids are 3 to 80 characters (the built-in `daily-1` has 7), and own cards start with `mine-`. Also enforced: a `seed` event travels alone, in the batch `seed-<deviceId>`.

Week 2, server logic without AWS:

4. [x] `server/` with its own `package.json` (Node 22, TypeScript, `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`). Handlers as plain functions: `signup`, `login`, `logout`, `logoutAll`, `changePassword`, `reset`, `getProfile`, `putProfile`, `deleteAccount`, `getCards`, `putCard`, `deleteCard`, `postEvents`, `getEvents`, `putReminder`, `deleteReminder`.
   Done 2026-12-21, in the hexagonal layout: `src/domain`, `ports/stores.ts`, `usecases/`, `adapters/memory` and `adapters/dynamodb`, `entry/http`. The server's `tsconfig.json` includes `dev-speak/src/shared` directly, so app and server can't drift. All 16 use cases are tested against the memory stores, with a clock the tests move by hand.
5. [x] `server/lib/password.ts`: `hashPassword`, `verifyPassword` with scrypt N=2^17; `server/lib/token.ts`. Tests: wrong password fails, stored format parses, old parameters are reported.
   Done 2026-12-21 as `domain/password.ts` (`makeHasher`) and `domain/secrets.ts` (tokens, codes, SHA-256). Tests run at N=2^10, with one check that the real cost writes `scrypt$17$8$1$`. Codes use Crockford's alphabet; `checkCode` reads O/I/L as 0/1/1.
6. [x] DynamoDB Local in Docker; tests for `appendBatch` (duplicate batch id answers "already received"; two writers racing produce consecutive numbers), download (reads up to the counter), account deletion (nothing left for that username in any table).
   Done 2026-12-21: `npm run db:start`, then `npm run test:db` (15 tests, each file on its own set of tables). Three writers racing get 1, 2, 3; six at once hit the 3-retry limit and some answer `busy`, as designed.
7. [x] Lambda wrapper: function URL event → handler → JSON, error codes, 64 KB limit, CORS.
   Done 2026-12-21. `entry/http/router.ts` and `lambda.ts`; the allowed origin comes from `WEB_ORIGIN`, the stage from `STAGE`. 11 tests, including that a log line never carries a body, token, name or code.

Week 3, into AWS:

8. [ ] **user** On the AWS account: MFA for root, an IAM user for deploying (`AdministratorAccess` for now, narrowed later), AWS CLI signed in with `aws configure sso` or an access key kept outside the repository, budget alert at 1 USD.
9. [x] `server/template.yaml` (SAM): seven tables per stage with the units from `dynamodb.md` (`prod` 18 + 18, `dev` 7 + 7), TTL on `expiresAt`, `api` Lambda 1,024 MB with function URL and CORS, least-privilege role, log retention 14 days. `sam deploy --config-env dev`.
   Written 2026-12-21, not yet deployed (step 8 first). Units per table come from a `Mappings` block, so both stages share one template. The Lambda is bundled by `npm run build` (esbuild), because SAM's own esbuild can't reach `../dev-speak/src/shared`. The SAM CLI isn't installed on this PC, so `sam validate --lint` still has to run; the bundle was smoke-tested end to end against DynamoDB Local through the live code path (sign-up, login, events, download), one full-strength hash about 370 ms here.
10. [ ] Measure one hash on Lambda; aim under 1 second.
11. [x] Owner commands: `npm run invite`, `npm run reset -- <username>`, `npm run users`, `npm run cards -- import`, each requiring `--stage`. Import the 72 built-in cards into `dev`.
   Done 2026-12-21 as `src/entry/cli/`, run with `node --experimental-strip-types`. 12 tests. `cards.shared.json` holds the 72 built-in cards; imported and exported on DynamoDB Local. The import into AWS `dev` waits for step 8. Usage in `server/README.md`.
12. [ ] S3 bucket + CloudFront for `expo export --platform web`; strict CSP headers. **user** Check CloudFront free usage on the account.

Week 4, app side:

13. [x] `lib/auth.ts`, `lib/api.ts` (fetch with token, error codes to `t()`), expo-secure-store on phones.
   Done 2026-12-21. `lib/api.ts` (one `request` plus a typed function per route; network trouble is `offline`), `lib/auth.ts` (form checks, device names, profile/settings mirroring), `lib/session.ts` + `.web.ts` (expo-secure-store on phones, localStorage on the web). 6 + 8 tests.
14. [x] D06 Log in, D07 Sign up, D08 Reset. First login sends existing progress as `seed`. Session expiry pauses sync only.
   Done 2026-12-21: `app/login.tsx`, `signup.tsx`, `reset.tsx` with `components/auth.tsx` (planet frame, error text). The seed is queued at the first login and sent as `seed-<deviceId>`. `badSession` sets `sync.isSessionEnded`; Today and Settings offer the login with the username filled. Tested against the local server (`npm run serve`): 7 end-to-end tests in `e2e/auth.spec.ts`.
15. [x] D09 My cards: edit, delete with tombstone, download on sync; the "Suggest" button comes in step 19.
   Done 2026-12-21: edit in place (`CardForm`), tombstones sent as `DELETE`, download merged with `mergeCards`. Suggest waits for step 19.
16. [x] D05 gains profile fields, "Sync now", last sync, change password, log out, log out everywhere, delete account.
   Done 2026-12-21: `components/AccountSettings.tsx` (profile, sync, account cards). Logging out syncs first and, offline, says how many changes would be lost.
17. [x] Sync on open, on round end, on return, on "Sync now". Offline queue kept; retry with backoff.
   Done 2026-12-21: `lib/sync.ts` (`runSync`: upload, download, push cards, pull cards, profile; own batches skipped; retry 5 s doubling to 10 min) and the store's `syncNow`. 9 tests, two of them a real two-device round trip through the server's router in memory. Not yet on AWS: all of week 4 ran on DynamoDB Local.
18. [ ] **user** Turn the salary and Expensify cards into user-added cards before `prod`.
19. [ ] "Suggest" on D09: `POST /v1/suggest` calling Claude Haiku 5.5 through Bedrock (`@aws-sdk/client-bedrock-runtime`, global inference profile), `bedrock:InvokeModel` on that one model in `template.yaml`, daily cap of 30, three sentence choices. Tests run with the model call stubbed. **user** Enables Claude Haiku 5.5 model access in the Bedrock console.
20. [ ] Deploy `prod`; the user signs up with the first invite code; log in on PC (web) and phone (web in Chrome); study on one, see it on the other.

Done when: two devices agree after studying offline on both; a wrong password 5 times locks for 15 minutes; deleting a test account leaves nothing in the table; `tsc` and tests green in both `dev-speak/` and `server/`.

## M3 Reminders (2 weeks)

1. [ ] Web manifest, service worker (notification click opens D01; files cached for offline opening).
2. [ ] `remind` Lambda: `dueReminders(now)` tested without AWS; `web-push` with VAPID key from SSM; EventBridge Scheduler `rate(15 minutes)` in `template.yaml`.
3. [ ] `reminderSupport()`; D05 "Turn on reminders" asks permission only on press; `PUT /v1/reminder` with offset and language.
4. [ ] Handle 404 and 410 by deleting the reminder; the app re-registers on open.
5. [ ] **user** Test on Windows (browser in background, Do Not Disturb off) and on an Android phone in Chrome.

Done when: a reminder arrives on both devices on a day without study, and none arrives on a day with study on either device.

## M4 Android app and cards (3 weeks)

1. [ ] **user** Expo account; `eas build --platform android --profile preview` for an APK. Install on the phone.
2. [ ] `expo-notifications`: schedule 7 days ahead, reschedule after each round. On Android use only one of web or APK reminders.
3. [ ] Pick the `gap` phrase for all 72 built-in cards (by hand; test that each appears exactly once in `en`). Add `gap` and `gapAudio` to `buildQuestion`.
4. [ ] Pause a card (`pauseCard` event) in My cards.
5. [ ] D01 memory chart, `strengthGroups` tested.
6. [ ] Today tab becomes the path of 4 round buttons with "Continue" and ticks.
7. [ ] Expo Updates for JavaScript changes without reinstalling.

Done when: the APK reminds you offline; a round can use all four quiz kinds; the Today path works in both languages.

## M5 Voice check (optional, 2 weeks)

1. [ ] Check first: does a speech recognition library work with Expo SDK 58 and a custom build; does audio leave the device (Google or Apple servers)? Write the answer into the architecture before coding.
2. [ ] If acceptable: compare recognized words with `lib/diff.ts`, suggest a grade, user decides.

## Working rules for every step

- Write the test, then the function, then the screen.
- Commit after each checkbox; message says what changed and why.
- Before each commit: `npm test`, `npm run typecheck`, `npm run e2e`, and in `server/` the same.
- After each milestone: update `architecture.md`, `architecture.en.md`, `features.csv` (`clone` column) and this plan. Re-estimate the remaining weeks.
- Nothing from MochiVocab, Duolingo or ELSA other than layout ideas.
- No secrets in the repository; AWS keys stay in the AWS CLI's own files.

## Risks and what to do early

| risk | when it bites | early check |
| --- | --- | --- |
| scrypt too slow on Lambda | M2 week 3 | measure once, in step 10, before building the app side |
| `react-native-svg` or new fonts break Expo Go | M0 | install in the first session of M0 |
| Web Push blocked on the user's Android phone | M3 | try a tiny push test in M3 step 1 before writing the Lambda |
| EAS free builds per month run out | M4 | plan at most 5 builds a month |
| the user's time drops below 8 hours a week | any | M0 to M2 still give a usable app; M3 and M4 can wait |
