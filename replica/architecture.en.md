# Architecture: DevSpeak quizzes, speaking, accounts, sync and reminders

These features extend the existing DevSpeak app, based on `recon.md` and `features.csv`. This is not a rebuild of MochiVocab.
Date: 2026-12-17, updated 2026-12-18: server moved to AWS; accounts, profiles and two interface languages added.
Status: design complete, no code written yet.
Translated from `architecture.md` (Vietnamese). Both files are kept in step.

Related files:

- `plan.en.md`: the step-by-step build plan with checkboxes and checks (Vietnamese: `plan.md`).
- `recon.md`: research on MochiVocab (Vietnamese).
- `features.csv`: feature list and what DevSpeak has so far (Vietnamese).
- `dynamodb.md`: server data layout, access patterns and capacity (English).
- `schema.sql`: the earlier Cloudflare D1 design, replaced by `dynamodb.md` and kept only for reference.

The app's interface is in Vietnamese today; English is added in phase 1. This document uses English names for buttons and screens, with the Vietnamese label in parentheses where it helps you find them in the app.

| term | meaning |
| --- | --- |
| Card | a situation in Vietnamese and the English sentence to say for it |
| Round | one study session with a fixed number of cards |
| New card | a card that has never been studied |
| Due card | a card whose review date has arrived |
| FSRS | the spaced repetition algorithm that sets each card's next review date |
| Grades | Again (Quên), Hard (Khó), Good (Được), Easy (Dễ); learners grade themselves after speaking |
| Owner | the person who runs the AWS account and invites other users; for now, the user |
| Session token | a random secret the server gives a device at login; the device sends it with every request |
| Invite code, reset code | one-time codes the owner creates with a command, for signing up and for setting a new password |

## Decisions

| topic | decision | decided by |
| --- | --- | --- |
| Study method | both quizzes and speaking | user |
| Review schedule | keep FSRS; only speaking changes the schedule | proposed |
| Sync | yes, through a separate, free server | user |
| Server | AWS, Singapore region: Lambda with a function URL, DynamoDB, EventBridge Scheduler, S3 and CloudFront, staying within the always-free usage | user |
| Users | several accounts; sign-up only with an invite code from the owner | user |
| Login | username and password; the password is stored only as a scrypt hash | user |
| Forgotten password | the owner runs a command that gives a one-time reset code; no email | user |
| Profile | display name, learning goal, interface language, daily target | user |
| Cards | all cards live on the server: a shared set from the owner, plus each person's own; devices keep a copy | user |
| Adding a card | type a word; Claude writes three new developer-English sentences with Vietnamese; the user picks one, edits and saves | user |
| Interface language | Vietnamese and English; starts in the phone's language; switchable in the profile; card content stays in Vietnamese | user |
| Notifications | PC and Android first | user |
| iPhone | not needed yet, but leave room for it | user |
| Visual style | claymorphism in galaxy colours, with layout ideas from Duolingo, MochiVocab and ELSA | user |
| Voice recordings | stay on the device, not synced | proposed |

## System diagrams

### The whole system

Solid border: already built. Dashed border: planned, most with a phase number. Grey: reserved for iPhone.

```mermaid
flowchart TB
  subgraph devices["Your devices"]
    direction LR
    pc["PC<br/>web version · phase 2"]
    androidWeb["Android<br/>web version · phase 2"]
    androidApk["Android<br/>APK app · phase 4"]
    iphone["iPhone<br/>reserved"]
  end

  subgraph app["DevSpeak app, running on each device"]
    direction TB
    screens["Screens<br/>Today · Cards · Listen · Speak"]
    round["Round<br/>quizzes and speaking · phase 1"]
    fsrs["FSRS schedule"]
    voice["Text-to-speech and recording"]
    store[("Data on device")]
    takes[("Recordings<br/>never leave the device")]
    sync["Sync<br/>event queue · phase 2"]
    auth["Login and profile<br/>token in secure storage · phase 2"]
    lang["Vietnamese or English<br/>interface · phase 1"]
    localReminder["Reminder set on the phone<br/>APK only · phase 4"]

    screens --> round
    screens --> voice
    screens --> lang
    round -->|"speaking only"| fsrs
    round -->|"quiz count"| store
    fsrs --> store
    voice --> takes
    store <--> sync
    auth --> sync
    store --> localReminder
  end

  subgraph cloud["AWS, Singapore region, always-free usage"]
    direction TB
    static["S3 and CloudFront<br/>web app files · phase 2"]
    api["Lambda api, function URL<br/>accounts, profile, events · phase 2"]
    sched["EventBridge Scheduler<br/>every 15 minutes · phase 3"]
    remind["Lambda remind · phase 3"]
    ddb[("DynamoDB, seven tables<br/>users · sessions · cards<br/>events · batches · reminders · invites")]
    ssm["SSM Parameter Store<br/>push signing key"]

    api <--> ddb
    sched --> remind
    remind <-->|"who is due but has not studied"| ddb
    remind --> ssm
  end

  owner["Owner's PC<br/>invite and reset commands"]
  push["Push services<br/>Google · Microsoft · Mozilla · Apple"]

  devices --> app
  static -->|"load web app"| devices
  auth <-->|"HTTPS, username and password"| api
  sync <-->|"HTTPS and session token"| api
  owner -->|"AWS credentials"| ddb
  remind -->|"reminder, no study content"| push
  push -->|"notification · phase 3"| devices

  classDef built fill:#d5f0ec,stroke:#0f766e,stroke-width:2px,color:#12312e
  classDef planned fill:#fff4d6,stroke:#b45309,stroke-width:2px,stroke-dasharray:6 4,color:#3b2506
  classDef later fill:#e5e7eb,stroke:#6b7280,stroke-width:2px,stroke-dasharray:2 4,color:#374151
  classDef outside fill:#e0e7ff,stroke:#4338ca,stroke-width:2px,color:#1e1b4b
  class screens,fsrs,voice,store,takes built
  class pc,androidWeb,androidApk,round,sync,auth,lang,localReminder,static,api,sched,remind,ddb,ssm,owner planned
  class iphone later
  class push outside
```

### One card's path through a round

```mermaid
flowchart LR
  pick{"Which card?"}
  quizNew["Quiz<br/>choose or listen"]
  others["A few other cards"]
  say["Say it aloud,<br/>then self-grade"]
  grade{"Which grade?"}
  again["Quiz<br/>in another form"]
  schedule[("Update schedule")]
  done(["Card done"])

  pick -->|"new"| quizNew --> others --> say
  pick -->|"due"| say
  say --> schedule
  say --> grade
  grade -->|"Good, Easy"| done
  grade -->|"Again, Hard<br/>2 times at most"| again --> say
```

### Sync and reminders over time

```mermaid
sequenceDiagram
  autonumber
  participant A as Android
  participant L as Lambda api
  participant D as DynamoDB
  participant P as PC
  participant R as Lambda remind
  participant N as Push service

  Note over A,L: Once per device, needs a connection
  A->>L: Log in with username and password
  L->>D: Read login, check the scrypt hash
  L->>D: Save a hash of the new session token
  L-->>A: Session token and profile
  A->>A: Keep the token in secure storage

  Note over A: Studying offline
  A->>A: Save on device and add to queue
  Note over A,L: Back online
  A->>L: Send a batch of events with the token
  L->>L: Check token, then type and size of the data
  L->>D: One transaction: next sequence number, events, batch marker
  L-->>A: Received, clear from queue

  P->>L: Anything new after number 41?
  L->>D: Read the counter, then the events up to it
  L-->>P: Events from Android
  P->>P: Apply to data on device

  Note over R,N: Every 15 minutes, started by EventBridge Scheduler
  R->>D: Who is due, and when did they last study?
  alt Not studied today
    R->>N: Send reminder
    N-->>P: Show notification
  else Studied on any device
    R->>R: Send nothing
  end
  R->>D: Move each reminder to the next day
```

## Goal

Every round includes both **quizzes** (recognizing a sentence) and **speaking** (producing it yourself), and is short enough for a tired day.

## Key decisions

### 1. Only speaking changes the review schedule

Picking the right answer out of four is much easier than producing the sentence. If quizzes also pushed reviews further out, the app would assume you can already say it.

| result | effect on the FSRS schedule |
| --- | --- |
| Self-grade after speaking: Again, Hard, Good, Easy | yes, as it works today |
| Quiz answered right or wrong | none; only recorded in the daily log |

### 2. The order of quiz and speaking depends on the card

| card | order in the round | reason |
| --- | --- | --- |
| New | quiz, then speaking a few cards later | you can't say a sentence you haven't met |
| Due | speaking first | a quiz first would reveal the answer and distort the schedule |
| Due, graded Again or Hard | quiz in another form, then speak again | relearn by a different route, much as MochiVocab re-asks missed words |
| Due, graded Good or Easy | done | no extra time spent |

### 3. There is a quiz-only mode

For places where you can't speak aloud: 10 questions, no schedule changes. Due cards still wait for speaking, and the results screen says so.

### 4. Every round has a limit

Choose 5, 10, 20 or 50 cards; the default is 20. Due cards go in first, and new cards fill any remaining space, up to the daily target in the profile (0 to 20 new cards a day; the default is 8, as today). The screen shows only the number of cards in this round, not the total backlog.

## Quiz types

| code | question | answers | new data needed |
| --- | --- | --- | --- |
| `choose` | a situation in Vietnamese | 4 English sentences | none |
| `listen` | an English sentence, played aloud | 4 situations in Vietnamese | none |
| `gap` | a sentence with a phrase missing | 4 phrases | the phrase to hide |
| `gapAudio` | a sentence with a phrase missing | 4 audio clips | the phrase to hide |

- New cards use `choose` or `listen`. Cards being relearned use `gap`, then `gapAudio` the next time.
- Cards the user added have no phrase to hide, so they only use `choose` and `listen`.
- Wrong answers come from other cards. For `gap`, prefer cards from other topics, to avoid two correct answers.
- If the device has no English voice, skip `listen` and `gapAudio`.
- There is always an "I don't remember" (Tôi không nhớ) button, which counts as wrong.

## Technology

| layer | choice | reason |
| --- | --- | --- |
| App | Expo, React Native (in use) | runs on iOS, Android and web |
| Review schedule | ts-fsrs (in use) | calculates each card separately |
| Storage | AsyncStorage on the device (in use) | works offline |
| Interface language | own typed dictionary in `lib/i18n/`, `expo-localization` to read the phone's language | two languages need no library; TypeScript catches a missing translation |
| Server | AWS Lambda, Node.js, one `api` function with a function URL | always free; no CPU limit per request, so a strong password hash fits; the URL itself costs nothing |
| Database | DynamoDB, seven plain tables (users, sessions, cards, events, batches, reminders, invites), provisioned capacity | always free up to 25 GB and 25 read and 25 write units; no machine to manage |
| Passwords | `crypto.scrypt` built into Node.js | no extra library; OWASP's recommended setting for scrypt |
| Scheduled job | EventBridge Scheduler starts a `remind` Lambda | always free up to 14 million starts a month; this uses about 2,900 |
| Web hosting | S3 bucket behind CloudFront | HTTPS, so phones can use the microphone |
| Secrets | SSM Parameter Store, SecureString | keeps the push signing key out of the code |
| Card suggestions | Claude Haiku 5.5 through Amazon Bedrock, global inference profile, from the `api` Lambda | writes new developer-English sentences for a word; about 0.0002 USD a call; no API key, IAM permission only |
| Deployment | AWS SAM (`template.yaml`) | the whole server is described in one file and deployed with one command |
| Token storage on the device | expo-secure-store (iOS, Android); browser storage on the web | keeps the session token out of ordinary storage on phones |
| Text-to-speech | expo-speech (in use) | free |
| Reminders in the Android app (APK) | expo-notifications | scheduled on the device, no server needed |
| Reminders in the web version (PC, Android) | Web Push, sent by the `remind` Lambda | free, and can be reused for iPhone later |
| Speech recognition | later, see phase 5 | compatibility must be checked first |

The server does three things: it checks who you are, it passes events between devices, and it sends review reminders to the web version. All schedule calculations still run on the device.

## Data

```ts
// data/cards.ts: the built-in set, now only the first-start copy of the server's `shared` cards
type CardItem = {
  id: string; topic: TopicId; vi: string; en: string; note: string;
  /** Phrase hidden in fill-the-gap questions. Must appear exactly once in `en`. */
  gap?: string;
  word?: string;                 // the vocabulary word the card was made for, if any
  owner: 'shared' | string;      // username for a person's own card
  updatedAt: string;             // the later write wins, on the device and on the server
  deleted?: true;                // tombstone from the server; hidden, then dropped
};

// lib/quiz.ts
type QuizKind = 'choose' | 'listen' | 'gap' | 'gapAudio';
type QuizQuestion = { cardId: string; kind: QuizKind; options: { cardId: string; text: string }[] };

// lib/round.ts
type RoundMode = 'mixed' | 'quizOnly';
type RoundStep = { type: 'quiz'; cardId: string; kind: QuizKind } | { type: 'say'; cardId: string };
type Round = {
  mode: RoundMode;
  steps: RoundStep[];
  results: { cardId: string; type: 'quiz' | 'say'; isRecalled: boolean }[];
};

// lib/i18n/index.ts
type Lang = 'vi' | 'en';
// vi.ts is the source; en.ts has the type `typeof vi`, so a missing key fails `tsc`.
// A value is a string, or a function for text with numbers: (n: number) => string.

// lib/profile.ts: kept on the server, copied to each device
type LearningGoal = 'interview' | 'clientCalls' | 'standupReview' | 'dailyChat';
type Profile = {
  displayName: string;           // 1 to 40 characters
  goal: LearningGoal;
  lang: Lang;
  newPerDay: number;             // 0 to 20, default 8
  roundSize: 5 | 10 | 20 | 50;   // default 20
  updatedAt: string;             // ISO time in UTC; the later edit wins
};

// lib/auth.ts
type Session = { username: string; token: string };   // token: '<username>.<secret>'; the username is the user id

// lib/store.tsx: added to AppState
type DeviceSettings = {
  reminderAt: string | null;     // '21:00', null means off; this device only
  lang: Lang;                    // used before login; after login the profile's language wins
};
// paused: Record<cardId, { isPaused: boolean; at: string }>  the time lets the later change win in any order

// lib/progress.ts: added to DayLog
// quiz: number      quiz questions answered
```

**Keeping existing data:** the app still uses the `devspeak.v1` key. Older saves lack the new fields, so loading must fill in defaults rather than treat the data as corrupt. The `roundSize` setting from phase 1 moves into the profile at first login.

## Accounts and profile

Arrives in phase 2, together with sync. Until then the app works without an account, as it does today.

**Signing up:** only with an invite code. The owner runs `npm run invite`, which prints a code valid for 7 days and usable once, and passes it on by chat or in person. There is no open sign-up, so strangers can't create accounts on the owner's AWS bill.

| field | rule |
| --- | --- |
| Username | 3 to 30 characters: a to z, 0 to 9 and `_`; stored in lower case; can't be changed |
| Password | 12 to 128 characters with a lowercase letter, an uppercase letter, a digit and a symbol; not containing the username; not a common password (look-alikes such as `P@ssw0rd` count); no runs like `aaaa` or `1234`. The owner chose these rules over OWASP's length-only advice on 2026-12-21. Entered twice at sign-up; the form ticks each rule as it is met. Passwords set before the change still log in |
| Display name | 1 to 40 characters, shown in the app only |

**Storing passwords:** the request was "encrypted passwords". Passwords are hashed, not encrypted: a hash can't be turned back into the password, so not even the owner, with full access to the database, can read them.

- `crypto.scrypt` with N = 2^17, r = 8, p = 1 (OWASP's minimum for scrypt, about 128 MiB of memory per hash), a random 16-byte salt per user and a 32-byte result. Node's default memory cap is too low for this, so set `maxmem` to 256 MB and give the Lambda 1,024 MB.
- Stored as one text value: `scrypt$17$8$1$<salt>$<hash>`, so the setting can be raised later. After a successful login with an older setting, hash the password again with the new one.
- Compare with `crypto.timingSafeEqual`. For a username that doesn't exist, still run one hash against a fixed dummy value, so both cases take the same time.
- Passwords are normalised to Unicode NFC before hashing, so the same password typed on two keyboards matches.
- Measure the time of one hash on Lambda in phase 2. The target is under 1 second; if it is slower, give the function more memory, which also gives it more CPU.

**Logging in:**

- The same message for an unknown username and a wrong password: "Wrong username or password" (Sai tên đăng nhập hoặc mật khẩu).
- After 5 failures in a row, that username is locked for 15 minutes. Someone who knows your username can lock you out for 15 minutes; that is accepted for an invite-only app.
- Success returns a session token `<username>.<secret>`, where the secret is 32 random bytes. The server keeps only the SHA-256 of the secret. The device keeps the whole token: expo-secure-store on phones, browser storage on the web.
- A session ends 180 days after it was last used. "Last used" is written at most once a day, to save writes.
- Login needs a connection once per device. After that the app works offline, and an expired session only pauses sync; it never deletes data on the device.

**Forgotten password:** there is no email. The person asks the owner, who runs `npm run reset -- <username>`. It prints a 12-character code, valid for 24 hours and usable once. In the app: "Forgot password?" (Quên mật khẩu?) → enter username, code and the new password twice. Wrong codes count as failed logins, so 5 of them lock the account for 15 minutes. A successful reset ends every other session.

**Profile:**

| field | values | used for |
| --- | --- | --- |
| Display name | text | greeting on the Today tab |
| Learning goal | interviews, client calls, standups and code review, daily chat | new cards from matching topics are offered first |
| Interface language | Vietnamese, English | see "Interface language" |
| Daily target | new cards per day (0 to 20, default 8); cards per round (5, 10, 20, 50, default 20) | building rounds |

- The reminder time is not in the profile: it belongs to each device.
- An edit is saved on the device at once and sent when online. The server keeps it only if its `updatedAt` is later than the stored one, so the later edit wins.

**Other account actions, all in D05:** change password (needs the current one; ends other sessions), log out, log out on every device, delete account (needs the password; deletes the login, profile, sessions, events and reminders), export data to a file.

**Logging out:** first sends any unsent changes. If the device is offline, it warns how many changes would be lost. Then it removes the token and this account's study data from the device, so the next person to log in on it starts clean.

**The owner can read everything** in the database, because it is their AWS account. Tell invited people this before they join. Card content and progress are not secret, but they are personal.

## Adding a card

Today's My cards screen (Thẻ của tôi) asks for the English sentence, the Vietnamese situation and a note, all typed by hand. MochiVocab lets you type one word and fills in the rest before you save. DevSpeak does the same for its own kind of card, decided 2026-12-18:

1. Type a **word or short phrase** you met and want to keep, for example `deprecate`, `flaky`, `push back on`.
2. Press "Suggest" (Gợi ý). The server asks Claude for **three new sentences that use the word the way developers use it** (in a standup, a code review, a Slack thread, a client call), each with a natural Vietnamese version, plus a one-line meaning of the word in Vietnamese. The sentences are written fresh for this request; they are not looked up in a dictionary or copied from anywhere.
3. Pick one sentence. The card is filled in: `en` = the sentence, `vi` = the Vietnamese version, `note` = the meaning, `word` = the word, `gap` = the word as it appears in the sentence, `topic` = the closest topic. Edit anything, then save.

Rules for the suggestions:

- The prompt asks for everyday spoken English of software teams, 8 to 18 words, no textbook examples, no definitions in the sentence, American spelling, and the word used in a form that fits (`deprecated`, `deprecating`). The Vietnamese is how a Vietnamese developer would say it, not a word-for-word translation.
- The model is Claude Haiku 5.5, the smallest current model: good enough for one sentence, cheapest. It is called **through Amazon Bedrock on the same AWS account** (decided 2026-12-18), with the global inference profile `global.anthropic.claude-haiku-5-5`, because Singapore is not on the model's region list. There is no API key: the `api` Lambda gets an IAM permission to invoke that one model and nothing else. The call runs inside `POST /v1/suggest`, with the session checked first. Fallback if Bedrock access is refused for the account: an Anthropic Console account in the owner's own name, with the key in SSM.
- Limits: the word is 1 to 60 characters; 30 suggestions per person per day, counted on the `users` row; a 10-second timeout; on any failure the fields stay empty and the user types by hand.
- Cost: about 400 input and 250 output tokens per call. At Bedrock rates read on 2026-12-18 from third-party pages (Haiku 5.5: about 0.11 USD per million input tokens, 0.55 per million output), that is about 0.0002 USD a call: 0.03 USD a month for one person adding 5 cards a day, 0.27 USD for 10 people adding 5 a day, about 1.60 USD for 10 people at the daily cap. Billed on the AWS account with everything else; no free tier covers it. Confirm the rate on the Bedrock pricing page before phase 2.
- Privacy: the word goes to the model provider; nothing else does. Say so once, under the button.
- The call: one request for all three sentences; fixed instructions in the system prompt, the word alone in the user message; JSON answer with a fixed schema (`{ meaning, sentences: [{ en, vi }] }`), so a malformed answer becomes an error code; `max_tokens` about 400, effort low; 10-second timeout, no retries beyond the SDK's. Prompt caching and the batch API don't apply: the prompt is far below the cacheable minimum, and the user is waiting. If the Bedrock line ever matters, cache answers by lower-cased word for 30 days; not in phase 2.
- "Suggest" is a shortcut. The fields stay editable, saving works without it, and offline the button is disabled.

## Interface language

Starts in phase 1, as part of the new visual style, because every screen is being touched anyway.

- **Two languages:** Vietnamese and English.
- **First start:** the phone's first language, read with `expo-localization`. Vietnamese gives Vietnamese; anything else gives English.
- **Switching:** a switch on the login screen (D06), and the language field in D05. It changes at once, without a restart. Before login it is a device setting; after login it is saved in the profile and follows the account to every device.
- **What changes:** every button, label, message and error; dates, numbers and intervals such as "in 3 days" (3 ngày nữa); the reminder notification, whose language is saved with each reminder.
- **What stays in Vietnamese:** card situations and notes. They are the prompts, and an English prompt would give away the English answer. In the English interface, a small "Situation (Vietnamese)" label sits above each one.
- **How:** `lib/i18n/vi.ts` and `en.ts` with the same keys; a `useT()` hook returns `t(key, values)`. English needs singular and plural forms ("1 card", "2 cards"); Vietnamese does not. Dates use `Intl.DateTimeFormat` with the chosen language.
- **The server never sends text** to show. It sends error codes such as `badLogin`, `locked`, `usernameTaken`, `inviteInvalid`, `resetInvalid`, `weakPassword`, `invalidInput`, `sessionExpired` and `tooLarge`, and the app shows them in the chosen language.
- Baloo 2 and Nunito cover both languages.

## Syncing several devices

### Choosing a server

Free plan limits were read from the official pages on 2026-12-17 and 2026-12-18.

| option | free usage includes | issues for this app |
| --- | --- | --- |
| **AWS: Lambda, DynamoDB, EventBridge, CloudFront (chosen)** | Lambda 1 million requests and 400,000 GB-seconds a month; DynamoDB 25 GB, 25 read and 25 write units; EventBridge Scheduler 14 million starts a month; all always free | needs a card; costs only if usage goes past these, so a 1 USD budget alert is part of the setup |
| Cloudflare Workers + D1 (chosen before 2026-12-18) | 100,000 requests/day; 100,000 rows written/day; 500 MB per database | **only 10 ms of CPU per request** on the free plan (5 minutes on the paid plan), too little for a strong password hash |
| AWS Cognito for logins | 10,000 monthly users free on the Lite and Essentials tiers | passwords would live in Cognito, not in our own database as requested, and it adds its SDK and screens; not chosen |
| Supabase | 500 MB of data, 2 projects | **paused after 1 week without use**, and must be turned back on by hand; no automatic backups |
| Firebase Firestore | 1 GiB, 20,000 writes/day, no card required | works well, but ties the app to Google's SDK and storage model |
| PocketBase on Oracle Cloud | 2 Arm cores, 12 GB RAM | idle machines **may be reclaimed**, and a single-user app is almost always idle; you patch it yourself; PocketBase has not reached 1.0 |
| A computer at home | electricity only | no sync when it is off; needs a way in from outside the home network |

Things to know about AWS's free usage:

- **Choose the Paid plan when creating the account.** Accounts created since 2025-07-15 pick a Free plan or a Paid plan, and both get 100 USD of credits, plus up to 100 USD more for trying services. A Free plan account closes after about 6 months unless it is upgraded. The always-free amounts above carry on under the Paid plan.
- **Use a Lambda function URL, not API Gateway.** API Gateway's free usage lasts only 12 months; function URLs cost nothing beyond the Lambda itself.
- **DynamoDB must use provisioned capacity** (Standard table class). The free 25 units don't cover on-demand mode. Keep auto scaling off, so capacity can't grow past the free amount.
- **CloudFront** has always-free usage of 1 TB out and 10 million requests a month on pay-as-you-go pricing. Its newer flat-rate plans include a 0 USD tier, but one AWS guide says Free plan accounts can't use flat-rate plans. Not needed here; check when setting up.
- **S3** holds a few MB of web files; storage and requests cost well under 0.10 USD a month (estimate).

Sources: [AWS free usage questions](https://aws.amazon.com/free/faqs/), [AWS free plans since 2025](https://builder.aws.com/content/3Iv9tJEEumjb9aFubl1zmd53SlP/the-aws-free-tier-changed-what-every-new-account-gets-in-2026-and-the-five-things-to-set-up-on-day-one), [Lambda pricing](https://aws.amazon.com/lambda/pricing/), [function URLs](https://docs.aws.amazon.com/lambda/latest/dg/lambda-urls.html), [API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/), [DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/), [EventBridge pricing](https://aws.amazon.com/eventbridge/pricing), [CloudFront flat-rate plans](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html), [Cognito pricing](https://aws.amazon.com/cognito/pricing/), [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Supabase](https://supabase.com/docs/guides/platform/free-project-pausing), [Firebase](https://firebase.google.com/pricing), [Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [PocketBase](https://pocketbase.io/docs/).

### How sync works: send events, not the whole save

If each device sent its whole save and the newest one won, studying 10 cards on the phone and then 5 on the PC would lose one side. So each study action is a small event, and devices exchange events.

```
Grade a card -> save on the device at once -> add to the send queue
Online       -> send the queue -> download new events from other devices -> apply them here
```

| event | contents | when two devices both make changes |
| --- | --- | --- |
| `grade` | card id, the card's new schedule, date, whether the card was new | schedule: the later grade wins; daily card count: added together |
| `practice` | date, exercise type (including quizzes), amount | added together |
| `pauseCard` | card id, paused or resumed | the later change wins |
| `seed` | data that existed on the device before its first login | card schedule: the later one wins; exercise counts: added together |

- Sync starts after login. When to sync: when the app opens, when a round ends, when you return to the app, and when you press "Sync now" (Đồng bộ ngay).
- The earlier `setting`, `addCard` and `removeCard` events are gone: settings live in the profile and cards in the `cards` table, each with its own route. The event log carries progress only.
- The reminder time belongs to each device and is not synced.
- Each login creates a new device id. A device downloads its own events too, and skips those with its current device id, because it applied them when they happened. After logging out and in again, the device starts empty and applies everything, including what it sent before.
- Events travel in **batches** of up to 100. The device gives each batch an id and resends the same batch with the same id until the server confirms it, so a batch is never stored twice.
- The `seed` batch is sent alone, with the id `seed-<deviceId>`, and its marker never expires, so logging in again on the same device can't add the old progress twice.
- **Recordings are not synced.** They are large, and they are your voice. If this is needed later, they could go to S3.

### Server API

The data layout is in `dynamodb.md`. All routes are on one Lambda function URL. Every request and answer is JSON, at most 64 KB. "Logged in" means the request carries `Authorization: Bearer <session token>` for a live session; the user id always comes from that token, never from the request body.

| route | what it does | who can call it | input | output |
| --- | --- | --- | --- | --- |
| `POST /v1/auth/signup` | create an account | anyone with an invite code | invite code, username, password, display name, language, device name | session token, profile |
| `POST /v1/auth/login` | log in | anyone | username, password, device name | session token, profile |
| `POST /v1/auth/logout` | end this session | logged in | none | done |
| `POST /v1/auth/logout-all` | end every session of the account | logged in | none | done |
| `POST /v1/auth/password` | change password | logged in | current password, new password | new session token; other sessions ended |
| `POST /v1/auth/reset` | set a new password with a reset code | anyone with a reset code | username, code, new password, device name | session token; other sessions ended |
| `GET /v1/profile` | read the profile | logged in | none | profile |
| `PUT /v1/profile` | change the profile | logged in | the whole profile with `updatedAt` | the profile as stored |
| `DELETE /v1/account` | delete the account and all its data | logged in | password | done |
| `GET /v1/cards?since=<time>` | shared cards and my cards changed since then | logged in | last download time | cards, including deleted ones as tombstones |
| `PUT /v1/cards/<cardId>` | add or edit one of my cards | logged in | the card with `updatedAt` | the card as stored |
| `DELETE /v1/cards/<cardId>` | delete one of my cards | logged in | none | done |
| `POST /v1/suggest` | three developer-English sentences for a word, with Vietnamese and a meaning | logged in, 30 a day | the word | sentences, or an error code |
| `POST /v1/events` | receive one batch of events | logged in | batch id, device id, up to 100 events | its sequence number, or "already received" |
| `GET /v1/events?after=<seq>` | return newer batches | logged in | last sequence number downloaded | up to 50 batches, and whether there are more |
| `PUT /v1/reminder` | turn on reminders or change the time | logged in | push address and keys, reminder time, UTC offset, language | saved |
| `DELETE /v1/reminder` | turn off reminders | logged in | push address | deleted |

Errors come back as an HTTP status and a code, such as `{ "error": "badLogin" }`; the app turns the code into text (see "Interface language").

**Owner commands**, run on the owner's PC with their own AWS login. They are not on the internet.

| command | what it does |
| --- | --- |
| `npm run invite` | prints a new invite code: one use, valid 7 days |
| `npm run reset -- <username>` | prints a reset code for that user: one use, valid 24 hours; replaces any earlier one |
| `npm run users` | lists usernames, when each was created and when each last logged in |
| `npm run cards -- import <file>` | loads or updates the shared card set from a TypeScript or JSON file; `--export` writes it back out |

**Scheduled job:** every 15 minutes, EventBridge Scheduler starts the `remind` Lambda. It finds reminders whose time has come, reads in one batch when each of those people last studied, sends notifications to those who haven't studied today, and moves each reminder to the next day in one batch write. No database call runs once per person.

### Reminders

| device | how it reminds | needs a connection at reminder time | phase |
| --- | --- | --- | --- |
| PC | web version, Web Push from the server | yes | 3 |
| Android, web version in Chrome | Web Push from the server | yes | 3 |
| Android, app installed from the APK | scheduled on the phone | no | 4 |
| iPhone | reserved, see below | yes, if using the web version | not scheduled |

For the web version:

- Add a manifest file and a service worker to show notifications.
- The web version can't schedule notifications on the device, so the server has to send them.
- The notification is a fixed reminder with no card content, in the language saved with the reminder. Study data never passes through Google's, Microsoft's or Mozilla's servers.
- The service worker also stores the app's files, so the app opens offline.
- Ask for permission only when the user presses "Turn on reminders" (Bật nhắc ôn).
- Sending uses the `web-push` library in the `remind` Lambda. Its signing key (VAPID) is created once and kept in SSM Parameter Store; the public half goes into the app.
- EventBridge Scheduler runs `rate(15 minutes)`, so reminders arrive up to 15 minutes after the chosen time ([pricing](https://aws.amazon.com/eventbridge/pricing)).
- Each reminder stores the device's UTC offset. The app sends it again whenever it changes, for example when daylight saving starts in another country.

What the user needs to know:

- PC: the browser must be running, though it can be in the background. Chrome and Edge have an option to keep running after the window is closed. Do Not Disturb in Windows hides the notifications.
- Android: from Android 13, notifications must be allowed. Aggressive battery saving on some phones can delay them; if so, turn off battery optimization for the app.
- Each device that has reminders turned on gets them. On Android, turn them on in only one version, web or APK.
- The APK app only knows you studied on another device after it has been opened and synced.

### Room left for iPhone

Not being built now. It can be added later without changing the server or the tables.

**Already allowed for in the design:**

- Sync: an iPhone is a device like any other, so nothing extra is needed.
- The reminder items and the list of allowed push addresses already cover Apple.
- From phase 3, the manifest sets `display: standalone` and includes an icon in Apple's size.
- `reminderSupport()` returns `ready`, `needsHomeScreen` or `unsupported`. Phase 3 only uses `ready` and `unsupported`.
- On an iPhone, D05 shows "Reminders on iPhone are coming later" (Nhắc ôn trên iPhone sẽ có sau) in place of the button.

**When work starts, choose one:**

| approach | cost | reminders | requirements |
| --- | --- | --- | --- |
| Web version on the Home Screen | 0 | Web Push, needs a connection | iOS 16.4 or later; must be added to the Home Screen, because a Safari tab can't receive notifications ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)) |
| Native app through TestFlight or the App Store | yearly Apple Developer Program fee, usually 99 USD | scheduled on the phone, no connection needed | Apple enrolment |

What remains for the first approach: instructions for adding the app to the Home Screen, turning on the `needsHomeScreen` state, and testing on a real iPhone, especially recording and text-to-speech.

Don't use Expo Go for this: Expo's documentation says it is only for trying things out, and installing it on an iPhone currently needs a paid Apple account ([source](https://docs.expo.dev/get-started/expo-go/)).

### Security

Passwords, sessions, lockout and codes are described in "Accounts and profile". On top of that:

- **HTTPS only.** Function URLs only answer HTTPS.
- **Check in this order:** session token (except sign-up, login and reset), then the type, length and range of every field, with hand-written validators shared by app and server. If anything is invalid, the whole request is rejected. Requests over 64 KB are rejected.
- **The user id comes from the session**, never from the request. Every table is keyed by username, and every query the API builds starts with the username from the session, so one user can't reach another's data.
- **Invite and reset codes** are stored only as SHA-256 hashes, like session secrets. A database leak doesn't give working codes or tokens.
- **Browsers:** CORS on the function URL allows only the CloudFront address of the web version. Phone apps aren't browsers and aren't affected.
- **The web version** keeps the token in browser storage, so a script injected into the page could steal it. The app never puts data into the page as HTML, and CloudFront sends a strict Content Security Policy. Use the web version only on your own computer.
- **Logs:** never passwords, tokens, codes or card content. Only route, status, time taken and error code. CloudWatch keeps logs for 14 days.
- **Least privilege:** the `api` Lambda may read and write only the seven DevSpeak tables and invoke only the one Bedrock model; `remind` may also read only the one SSM parameter. Neither can do anything else in the account.
- **The AWS account:** MFA on the root user, no access keys for root, a separate user for deploying and for the owner commands, and a budget alert at 1 USD.
- **Lost device:** log out on every device from another one, or change the password; both end all other sessions.
- **Leaked user data:** if the table were exposed, it would show usernames, display names, study history and password hashes. The hashes are slow to attack by design, but tell users not to reuse a password from elsewhere.

### Old and new app versions running together

The phone and the PC don't update at the same moment, so:

- Every event has a version number. An app that meets an event it doesn't understand skips it and remembers that it did; after updating, it downloads everything again from the start.
- Always deploy the new server first, then the app. A new server must still accept data from older apps.

### Expected storage

At 150 events a day and about 400 bytes per event, one person adds about 22 MB a year. The 25 GB of free storage holds roughly 1,100 person-years.

Writes matter more than storage, because the free amount is 25 write units per second. One batch of 24 events is about 10 KB, and a transaction costs about twice the normal units, so storing it uses about 24 write units: roughly one per event. DynamoDB saves up to 5 minutes of unused capacity for short bursts, which covers one person sending a day's events at once. Details in `dynamodb.md`.

## Deployment

All in AWS region `ap-southeast-1` (Singapore), the closest to Hanoi.

| part | how | cost |
| --- | --- | --- |
| Server | AWS SAM: `template.yaml` describes both Lambdas, the function URL, the table, the schedule and the permissions; `sam deploy` puts them live | 0 |
| Testing | unit tests against DynamoDB Local in Docker; then a `dev` copy of the whole stack in AWS before `prod` | 0 |
| Database capacity | seven tables per stage; `prod` 18 read and 18 write units in total, `dev` 7 and 7: together exactly the free 25 (split in `dynamodb.md`) | 0 |
| Database changes | no migrations: new attributes are optional, and old items are read with defaults | 0 |
| Web version | `expo export` for web, files uploaded to a private S3 bucket that only CloudFront can read; HTTPS on the CloudFront address, so phones can use the microphone | under 0.10 USD a month, estimated |
| Logs | CloudWatch, kept 14 days | 0 at this size |
| Cost guard | AWS Budgets: email the owner when the month's cost forecast passes 1 USD | 0 |
| Android | Expo Build creates an APK to install directly | 0, up to 15 builds a month |
| PC | open the web version in Chrome, Edge or Firefox | 0 |
| iPhone | not built yet, see "Room left for iPhone" | 0 with the web version |
| App updates | Expo Update delivers new JavaScript without a reinstall | 0, up to 1,000 users a month |

- iPhone with a free Apple account: the app expires after 7 days and must be reinstalled with Xcode on a Mac. Not worth it.
- The web version makes its address and the built-in cards public. Some interview cards mention salary and Expensify, so turn them into user-added cards before going live.
- The project needs its own git repository before anything is automated. The folder currently sits inside a repository that covers the whole E drive.

### Monthly cost on AWS

The owner's account is on the Paid plan (confirmed 2026-12-18). Estimates for the Singapore region. The DynamoDB prices come from a 2023 AWS price list for Singapore (about 0.00074 USD per write unit-hour); the on-demand and read prices are scaled from US prices. Treat every figure as within 10 to 20%, and check the AWS Pricing Calculator before growing.

| use | Lambda | DynamoDB | S3, CloudFront, logs, scheduler, SSM | total a month |
| --- | --- | --- | --- | --- |
| the owner alone | free | free (provisioned, 18 + 7 units) | under 0.05 USD; Bedrock suggestions about 0.03 USD | about 0.10 USD |
| up to about 10 people | free | free | under 0.05 USD; suggestions 0.30 to 1.60 USD | under 2 USD |
| about 100 daily learners | free | free | under 0.10 USD; suggestions about 2.70 USD | about 3 USD |
| about 1,000 daily learners | free (about 600,000 requests) | on-demand: about 4 USD; or provisioned at 50 + 5 units: about 19 USD | under 1 USD; suggestions about 27 USD | about 30 USD |

Mistakes that cost money:

- **Provisioned capacity over 25 units in total**, across all tables in the region: about 0.54 USD a month per extra write unit and 0.11 USD per extra read unit. Giving both `dev` and `prod` 20 + 20 would cost about 10 USD a month.
- Turning on auto scaling or point-in-time recovery on the table.
- Putting a Lambda inside a VPC with a NAT gateway: about 40 USD a month. Not in the design.
- A custom domain (optional): Route 53 hosted zone 0.50 USD a month, plus the domain itself, about 10 to 15 USD a year.

The account's credits cover these costs until they run out or expire; check the date in Billing, under Credits. The 1 USD budget alert catches any of the mistakes above within days.

## Patterns

Names for the structures the code will follow, so reviews and new code can refer to them. Decided 2026-12-18.

| pattern | where in DevSpeak | why |
| --- | --- | --- |
| Hexagonal (ports and adapters) | `server/src/domain`, `usecases`, `ports`, `adapters`, `entry` | business rules never import AWS; DynamoDB, Bedrock and HTTP are swappable edges |
| Use case per route, as a function | `usecases/login.ts`, `postEvents.ts`, … | one typed input, one typed result; tests call it directly with fake ports |
| Repository | `ports/UserStore`, `CardStore`, `SessionStore`, …; implemented in `adapters/dynamodb/` | use cases say what they need, not how DynamoDB does it |
| Dependency injection by parameter | `login(input, { users, sessions, clock, hasher })` | no container; the Lambda entry builds the real ports once, tests pass in-memory ones |
| Event sourcing, light | the `events` table and `applyEvent` | progress is an append-only log; each device rebuilds the current state from it |
| Last-writer-wins with tombstones | profile and cards `updatedAt`, cards `deleted` | devices editing offline converge without a server-side merge |
| Idempotency key | `batches` table, `batchId` | a resent batch can't be stored twice |
| Optimistic concurrency | the `seq = n` condition in the batch transaction | two devices uploading at once can't take the same number |
| Transaction across tables | `TransactWriteItems` in `appendBatch`, sign-up, deletion | all-or-nothing writes without a relational database |
| Parse, don't validate | `shared/validate.ts` returns typed values or an error code | past the boundary, code works with typed values, never raw strings |
| Strategy by lookup table | `applyEvent`: `{ grade: applyGrade, practice: applyPractice, … }[event.type]` | no `switch`; a new event type is a new key |
| Anti-corruption at the edge | `entry/http/router.ts` maps the function-URL event to plain input and error codes to HTTP | use cases never see Lambda or HTTP types |
| Fail closed | unknown route, bad token, bad field, oversize body: rejected before any I/O | nothing partial runs |
| Separate entry for owner commands | `entry/cli/` | same use cases, another adapter; no admin routes on the internet |

Not used, on purpose: classes, decorators, a DI container, an ORM (seven types and about fifteen use cases don't need them, and the TypeScript rules favour functions); CQRS read models, sagas, queues (nothing is slow or busy enough; SQS between `remind` and the push sender would be the first addition if reminders ever need fan-out); more Lambdas than `api` and `remind`.

## Scaling

Estimates assume each learner studies daily, makes 150 events and about 20 requests a day, and that one event costs about one write unit. These are estimates to check against real numbers from CloudWatch.

| daily learners | bottleneck | what to do | server cost |
| --- | --- | --- | --- |
| 1 to 10 | none | nothing | 0 |
| about 100 | none; storage would last about 11 years | nothing | 0 |
| about 1,000 | evening peaks pass 20 write units a second; Lambda nears 1 million requests a month; storage full in about a year | raise table capacity or switch it to on-demand; merge old events into one snapshot per person | a few USD a month, estimated |
| tens of thousands | all reminders sit in one partition; costs grow with use | split reminders by minute; recalculate from real numbers | recalculate |

When DynamoDB is busier than its capacity it refuses some writes for a moment. The AWS SDK retries, and the app keeps the batch in its queue and tries again later, so nothing is lost.

**Done from the start, because it is cheap:** user ids in every key, event version numbers, accounts and sessions, and all schedule calculations on the device.

**Not done, because it isn't needed yet:** merging events, open sign-up, email.

**No AWS lock-in:** the server is about 13 routes, one scheduled job and seven tables. The handlers are plain Node.js functions with a thin Lambda wrapper, and the data exports to JSON, so it can move to another host and database.

### If it is released to other people

The server isn't the hard part. These are:

- Open sign-up and password reset by email (needs Amazon SES and a domain), a privacy policy, and terms of use. Login, account deletion and the profile are already designed.
- Google Play: a one-time fee of 25 USD. New personal accounts need 12 testers for 14 days in a row.
- App Store: a yearly fee and app review.
- Card suggestions already cost per call; speech recognition on the server would be the same. Both grow with the number of users, quite unlike sync.

Sources: [Lambda pricing](https://aws.amazon.com/lambda/pricing/), [DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/), [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html), [Expo pricing](https://expo.dev/pricing), [Apple accounts](https://developer.apple.com/support/compare-memberships/), [Google Play fee](https://support.google.com/googleplay/android-developer/answer/6112435), [Google Play testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465).

## Main functions

All are pure functions and can be tested without opening the app.

| function | what it does | flow |
| --- | --- | --- |
| `buildRound(deck, srs, now, size, newLeft)` | picks the cards and orders the steps of a round | F01 |
| `nextSteps(round, outcome)` | adds relearning steps when a card is forgotten | F01 |
| `buildQuestion(card, kind, deck, seed)` | creates a question with 4 different answers | F01, F02 |
| `roundSummary(round)` | counts results and lists the cards to say again | F01, F02 |
| `strengthGroups(deck, srs)` | groups cards by memory strength | F04 |
| `applyEvent(state, event)` | applies one event, even if it arrives out of order | F05 |
| `reminderSupport(environment)` | tells whether this device can show reminders, and what is needed | F03 |
| `t(key, values)` through `useT()` | returns the text in the chosen language | all |
| `startLang(locales)` | Vietnamese if the phone's first language is Vietnamese, otherwise English | F08 |
| `checkUsername(text)`, `checkPassword(text)`, `checkProfile(value)` | the same input rules, shared by app and server | F05 to F09 |
| `newerProfile(stored, incoming)` | keeps the profile with the later `updatedAt` | F09 |
| `mergeCards(local, downloaded)` | later `updatedAt` wins; tombstones remove cards | F11 |

Server functions, also tested without AWS:

| function | what it does |
| --- | --- |
| `hashPassword(password)`, `verifyPassword(password, stored)` | scrypt with a random salt; constant-time compare; tells when the stored setting is out of date |
| `newToken(username)`, `readToken(header)` | creates and parses `<username>.<secret>`; only the secret's SHA-256 is stored |
| `appendBatch(username, batch)` | one transaction: next sequence number, events, batch marker |
| `dueReminders(now)` | the reminders to send now and the writes that move them to the next day |

## Visual style

**Claymorphism in galaxy colours, with layout ideas from Duolingo, MochiVocab and ELSA.** Approved by the user on 2026-12-17. [See the mockups](https://claude.ai/artifact/6SrohwWfHtHMZwD8zzVZ6R), top two rows: light and dark. Applied in M0.

**Themes (added 2026-12-18 at the user's request).** Settings has a "Look" card with two choices, kept per device in `DeviceSettings`:
- light or dark: follow the phone (default), always light, always dark;
- colour: Galaxy (default, the original), Ocean, Forest, Sunset, each in light and dark.

The three new themes are Galaxy turned to another hue, each colour kept at the same luminance, so every text pair keeps Galaxy's contrast; `palette.test.ts` checks all eight colour sets. Only the brand colours change: the coral accent (microphone), green for right and red for wrong stay the same in every theme, so they keep their meaning. The planet and the dictation, sound-pair and speaking colours also stay.

Only layout ideas are borrowed. No mascots, logos, artwork, sounds or text from those three apps. DevSpeak's own character is a pink planet with a ring, drawn for this project.

### Screen layouts

| screen | layout | idea from | phase |
| --- | --- | --- | --- |
| Today (Hôm nay) | a path of 4 large round buttons; the suggested next one has a ring and a "Continue" (Học tiếp) label; finished ones show a tick. Any of them can be done first | Duolingo | 4 |
| Cards (D01) | one large "Start 20 cards" (Bắt đầu 20 thẻ) button, with "Just 5 cards" (Chỉ 5 thẻ) below | MochiVocab | 1 |
| Cards (D01) | a 4-column chart of how long cards are remembered, and the "Quiz only" (Chỉ trắc nghiệm) button | MochiVocab | 4 |
| Quiz (D02, D03) | 4 answers; after answering, a green or red panel slides up from the bottom with a short explanation and a "Continue" (Tiếp tục) button | both Duolingo and MochiVocab | 1 |
| Speaking (D02) | the situation in the centre, a very large microphone button, a sound wave that follows your voice, and a "Flip card" (Lật thẻ) button | ELSA | 1 |
| Compare and self-grade (D02) | the English sentence in large text; a "Model" (Mẫu) row with listen and "Listen slowly" (Nghe chậm) buttons; a "My voice" (Giọng tôi) row with a listen button and sound wave; 4 grade buttons at the bottom | ELSA | 1 |

- The Today tab keeps its current list, with only new colours and fonts, until the path is built in phase 4.
- **Sound waves must be real.** Your voice: use microphone levels (`isMeteringEnabled` in expo-audio, which also works on the web). Model voice: expo-speech provides no audio data, so no wave is drawn.
- **No pronunciation score is shown.** The app can't judge individual sounds. The user listens and grades themselves.
- Cards can be flipped without recording; the "My voice" row is then left out.

### Colours

These replace the values in `lib/theme.ts`. The app follows the device's light or dark setting, as it does today.

| name | light | dark | used for |
| --- | --- | --- | --- |
| `bg` | `#F3F0FF` | `#0F0B26` | screen background |
| `card` | `#FFFFFF` | `#1F1947` | cards, secondary buttons, answers |
| `text` | `#1F1845` | `#F1EDFF` | main text |
| `muted` | `#5A5282` | `#B9B0DE` | secondary text |
| `line` | `#D6CCF7` | `#3B3273` | card borders, dots on the path, days not studied |
| `control` | `#8572CC` | `#8577C9` | borders of secondary buttons and progress bars |
| `primary` | `#6A48D7` | `#B8A1FF` | main buttons, progress, studied days |
| `onPrimary` | `#FFFFFF` | `#1D1147` | text and icons on `primary` |
| `primaryText` | `#5F3FCB` | `#CDBBFF` | English sentences, topics, active tab (new) |
| `primaryEdge` | `#43289C` | `#6C52C4` | bottom edge of main buttons (new) |
| `edge` | `#CFC3F5` | `#070416` | bottom edge of cards and secondary buttons (new) |
| `tint` | `#E9E2FF` | `#33296B` | soft highlight background |
| `onTint` | `#4B2FA8` | `#D9CCFF` | text and icons on `tint` |
| `accent` | `#FFB4A2` | `#FFB4A2` | microphone button |
| `onAccent` | `#5A1A12` | `#5A1A12` | icon on `accent` |
| `accentEdge` | `#CF7460` | `#CF7460` | bottom edge of the microphone button (new) |
| `good` | `#0F6A50` | `#7DE8C3` | right: border, tick, button in the feedback panel |
| `goodBg` | `#D3F5E8` | `#153F45` | background of the right answer and its panel |
| `onGood` | `#FFFFFF` | `#05291D` | text on a `good` button (new) |
| `goodEdge` | `#084534` | `#3FA985` | bottom edge of a `good` button (new) |
| `bad` | `#B3234B` | `#FF9DB0` | wrong and errors: border, cross, button in the feedback panel |
| `badBg` | `#FFE3EA` | `#4C1B3F` | background of the wrong answer and its panel |
| `onBad` | `#FFFFFF` | `#3D0A1A` | text on a `bad` button (new) |
| `badEdge` | `#7A1432` | `#C9637A` | bottom edge of a `bad` button (new) |

Each activity has its own colour. The fill is the same in both themes, except that Cards uses `primary`.

| activity | fill | text on fill | bottom edge | coloured text, light | coloured text, dark |
| --- | --- | --- | --- | --- | --- |
| Cards (Ôn thẻ) | `primary` | `onPrimary` | `primaryEdge` | `primaryText` | `primaryText` |
| Dictation (Nghe chép) | `#FF8FD0` | `#3D0A2B` | `#C4579A` | `#9C1F6B` | `#FFA6DC` |
| Similar sounds (Âm dễ lẫn) | `#6FDBFA` | `#06303F` | `#3499BA` | `#0B5C7C` | `#86E4FF` |
| Speaking (Nói) | `#FFC06A` | `#3D2204` | `#C98330` | `#7F4A05` | `#FFCF8A` |

- The memory chart reuses these four fills in this order, and always shows the number above each column.
- Green only ever means correct. Right and wrong always come with a tick or a cross, never colour alone.
- Rings around the microphone: `#FFE9E3` and `#FFD3C8` in light, `#3A1D38` and `#57264A` in dark.
- Stars appear only in the dark theme, and never near text, where they can look like Vietnamese accent marks.

### Type, shape and motion

| part | rule |
| --- | --- |
| Headings, English sentences | Baloo 2, bold 700 |
| Body text, buttons, numbers | Nunito, 500, 700 and 800. Both fonts cover all Vietnamese accents |
| Text sizes | screen title 32, sentence on speaking screens 27, quiz question 24, activity name 20, body 15 to 16, smallest 12 |
| Corner radius | cards 22, buttons and answers 18, feedback panel 26 on its top corners |
| Borders | 3 px; progress bars 2 px |
| Bottom edge | hard shadow with no blur (`boxShadow`): round buttons 8 px, cards 5 px, buttons and answers 4 to 5 px |
| Pressing a button | the button sinks and its bottom edge shrinks, in about 120 ms, without moving anything around it |
| Feedback panel | slides up in about 200 ms. All motion is off when the device asks for reduced motion |
| Round buttons | microphone 132, activities 84 (the suggested next one 96), listen 56 |
| Touch area | at least 48 x 48 |
| Button position | grade buttons and "Continue" sit at the bottom of the screen, within thumb reach |
| Icons | Feather, as today; no emoji |

When coding:

- Replace Be Vietnam Pro and JetBrains Mono with Baloo 2 and Nunito.
- Make the changes in `components/ui.tsx` so every screen follows.
- The planet needs the `react-native-svg` library. Everything else is drawn with `View`.

## Screens and flows

| ID | screen | route | contents |
| --- | --- | --- | --- |
| D01 | Cards (Thẻ), changed | `/cards` | buttons "Start 20 cards" (Bắt đầu 20 thẻ), "Just 5 cards" (Chỉ 5 thẻ), "Quiz only" (Chỉ trắc nghiệm); memory strength chart |
| D02 | Round (Lượt ôn), new | `/round` | progress bar, quiz question or speaking step |
| D03 | Feedback (Phản hồi), new | inside D02 | sliding panel: right or wrong, full sentence, note, listen button |
| D04 | Results (Kết quả), new | inside D02 | sentences recognized, sentences spoken, cards to say again |
| D05 | Profile and settings (Hồ sơ và cài đặt), new | `/settings` | profile: display name, learning goal, language, new cards per day, cards per round; this device: reminder time; sync: last sync, "Sync now" button; account: change password, log out, log out on every device, delete account; export data |
| D06 | Log in (Đăng nhập), new, phase 2 | `/login` | language switch, username, password, "Log in" button, "Forgot password?" and "Have an invite code?" links |
| D07 | Sign up (Đăng ký), new, phase 2 | `/signup` | invite code, username, display name, password twice |
| D08 | Reset password (Đặt lại mật khẩu), new, phase 2 | `/reset` | where to get a code, username, reset code, new password twice |
| D09 | My cards (Thẻ của tôi), changed, phase 2 | `/my-cards` | a word field and a "Suggest" (Gợi ý) button; three sentence choices, each with its Vietnamese; the chosen one fills the editable sentence, situation, note and gap fields; save; list of my cards with edit, listen, delete |

D06 to D08 use the same visual style as the rest of the app, with the planet above the form. There are no mockups for them yet. Each field has a visible label and shows its error below it in `bad` colour; the password fields have a show/hide button.

```
F01 Mixed round
    D01 -> D02 -> D03 -> ... -> D04
    leaving midway: cards already graded are still saved

F02 Quiz only
    D01 -> D02 -> D03 -> ... -> D04 (states how many cards still wait for speaking)

F03 Reminders
    turn on: D05 -> choose a time -> press the button -> allow notifications
    remind: time reached, not studied today -> notification -> D01
    permission denied: explain how to turn it back on in the browser or phone settings

F04 View memory strength
    D01: cards in 4 groups by strength: just learned, under 1 week, 1 week to 1 month, over 1 month

F05 Log in on a device
    D06 -> username and password -> send this device's existing progress as `seed` -> download profile and events -> D01
    wrong username or password: one message for both; data on the device is unchanged
    5 failures: locked for 15 minutes, the message says when to try again
    no connection: says that the first login needs a connection
    session ended later (expired, password changed elsewhere): studying goes on, sync pauses, D06 opens with the username filled in

F06 Sign up
    D06 -> "Have an invite code?" -> D07 -> invite code, username, display name, password twice -> logged in -> D05 to choose a learning goal -> D01
    invite code wrong, used or expired: say so, ask the owner for a new one
    username taken: say so, keep the other fields

F07 Forgotten password
    D06 -> "Forgot password?" -> D08 explains: ask the owner for a reset code -> username, code, new password twice -> logged in; other devices are logged out

F08 Switch language
    D06 language switch, or D05 language field -> every screen changes at once -> after login, saved to the profile and followed by other devices at their next sync

F09 Edit profile
    D05 -> change a field -> saved on the device at once -> sent when online; the later edit wins

F11 Add a card
    D09 -> type a word -> "Suggest" -> three sentences with Vietnamese -> pick one -> fields filled -> edit -> save -> card on the device at once, sent when online -> on other devices at their next sync
    no connection, daily limit reached, or the model fails: "Suggest" is disabled or shows why; the user fills the fields by hand, as today
    none of the three fits: "Suggest again" asks for three more, counted against the daily limit
    edit: tap a card in the list -> same form -> save; delete keeps a tombstone so other devices drop it too

F10 Log out or delete the account
    log out: D05 -> send unsent changes (offline: warn how many would be lost) -> remove token and study data from the device -> D06
    delete: D05 -> confirm with the password -> server deletes everything -> device data removed -> D06
```

Speaking works as it does today: read the situation, say or record the sentence, flip the card, listen to the model, grade yourself.

## Pitfalls

- **Two correct answers:** several phrases can fit the same gap. Review every phrase by hand, and test that each `gap` appears exactly once in its sentence.
- **Quizzes changing the schedule:** test that answering a quiz doesn't change `srs`.
- **Answers moving on re-render:** create each question once per step, not on every render.
- **Rounds that never end:** a card is relearned at most 2 times in a round; after that, the schedule takes over.
- **Cards still being learned when the round ends:** FSRS brings them back within minutes. They go into the next round and don't extend this one.
- **The APK reminding you after you have studied:** schedule the next 7 days in advance, and reschedule after each round to cancel today's notification.
- **Expired push addresses:** if sending returns 404 or 410, the server deletes that reminder, and the app registers again the next time it opens.
- **Fake push addresses:** accept only addresses from Apple, Google, Mozilla and Microsoft, so nobody can use the server to call other sites.
- **Studying offline:** the server doesn't know yet, so it may still send a reminder.
- **Duplicate sends:** if the connection drops after the server has received a batch, the device sends it again with the same batch id. The server finds the batch marker and answers "already received", so nothing is counted twice.
- **Sending the old progress twice:** the `seed` batch has a fixed id per device login, and its marker never expires, so a resend is ignored.
- **Wrong device clock:** a grade or profile edit recorded with a future date would win forever. The server rejects times more than 5 minutes ahead, and the app asks the user to correct the clock.
- **Two devices sending at the same moment:** both read the same sequence number. The transaction's condition lets only one win; the other retries with the next number, up to 3 times.
- **Reading events while another device writes:** read the counter first, then the events up to it, both strongly consistent. Each event item is written in the same transaction as the counter, so nothing below the counter can be missing.
- **Expired items that are still there:** DynamoDB's TTL deletes expired sessions and codes late, sometimes days late. The code always checks the expiry time itself.
- **A different person logging in on a device with data:** logging out clears the device, so their data can't mix. If a device has study data but no login (from before phase 2), the first login sends it as that account's `seed`; say so on D06.
- **Timing differences on login:** unknown usernames still run one hash, so response times don't reveal which usernames exist.
- **Deleting a large account:** the login, profile, sessions and reminders go first, in one step, so the account is gone at once. Events are then deleted in batches of 25; if time runs out, a marker lets the next scheduled run finish the job.
- **Missing translations:** `en.ts` has the type of `vi.ts`, so `tsc` fails if a key is missing. Also check every screen in both languages at 360 px wide, because English labels are often longer.
- **English plurals:** "1 card", "2 cards". Every text with a number is a function, never a string joined with a number.
- **Owner commands on the wrong stack:** the commands take `--stage dev` or `--stage prod`, with no default.
- **Shared cards edited while someone studies them:** progress is keyed by `cardId`, so an edited sentence keeps its schedule. Deleting a shared card hides it and its schedule everywhere; prefer editing to deleting.
- **A card edited on two devices offline:** the later `updatedAt` wins, the other edit is lost. Acceptable for one person's own cards; the app shows "updated from another device" once.
- **Events out of order:** test that shuffling the events gives the same result.
- **Queue growing too large:** queue events only after login, and remove them once the server confirms.
- **The event log is not a backup:** add a button in D05 to export data to a file.
- **Notification permission:** ask only when the user turns reminders on, not when the app opens.

## Build order

1. **New visual style, two languages and a mixed round, start to finish:** first change the colours, fonts and buttons across the app as described in "Visual style", and while touching each screen move its text into `lib/i18n/vi.ts` and `en.ts`; add the language switch to D05 as a device setting. Then `round.ts`, `quiz.ts`, D01 to D04, the `choose` and `listen` types, rounds of 5 or 20 cards, with tests. After this phase the app has both quizzes and speaking, in Vietnamese or English.
2. **AWS server, accounts, cards and sync:** `template.yaml`, the tables, the `api` Lambda with sign-up, login, sessions, profile, cards and events; the shared cards imported from `data/cards.ts`; D09 with suggestions; the owner commands; D05 to D08; route every change in `store.tsx` through `applyEvent`. Test with DynamoDB Local first, then the `dev` stack, then `prod`.
3. **Reminders in the web version (PC and Android):** manifest, service worker, the `remind` Lambda with EventBridge Scheduler, Web Push, opening offline. Test on real Windows and Android devices. Leave room for iPhone as described above.
4. **Android app and card management:** an APK with offline reminders; choose the phrase to hide for 72 cards, then add `gap` and `gapAudio`, quiz-only mode, pausing cards, the memory strength chart, and the path on the Today tab.
5. **The app listens and compares what you said (optional):** recognize speech, then compare it word by word with the existing `lib/diff.ts`. It only suggests a grade; you still decide. Check first whether the library works with Expo SDK 58, whether it needs a custom build instead of Expo Go, and whether your voice is sent to Google's or Apple's servers.

Before the web version goes live in phase 2:

- [ ] Give the project its own git repository.
- [ ] Turn the cards that mention salary and Expensify into user-added cards.
- [x] The user creates an AWS account on the Paid plan (done by 2026-12-18).
- [ ] On that account: MFA on the root user, no root access keys, a separate user for deploying, and a 1 USD budget alert.
- [ ] Check on the account that CloudFront's always-free usage applies.
- [ ] Measure one password hash on Lambda; adjust memory if it takes over 1 second.
- [ ] Tell invited users that the owner can read their study data.

## Out of scope for now

- iPhone: room has been left; build it when needed.
- Leaderboards, community, reward garden: there are only a few invited users.
- Typing whole sentences: Dictation (Nghe chép) already covers this.
- Syncing recordings.
- Open sign-up, email, password reset by email, login with Google or Apple.
- Card content in English, and languages other than Vietnamese and English.
