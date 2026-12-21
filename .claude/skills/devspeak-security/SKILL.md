---
name: devspeak-security
description: Security checklist and review procedure for DevSpeak (Expo app + AWS Lambda, DynamoDB, Bedrock, Web Push). Use when writing or reviewing auth, session, sync, profile, card, reminder or suggestion code, the SAM template, owner commands, or anything that touches passwords, tokens, secrets, logs or user data. Also use before every deploy to dev or prod.
---

# devspeak-security

Project rules for DevSpeak. The design they come from is `replica/architecture.en.md`
("Accounts and profile", "Security") and `replica/dynamodb.md`. The user's global
rules (no secrets in code, no XSS or injection, no sensitive data in logs, validate
on the server, always check auth) apply on top.

For a diff review, run `/security-review` as well: it finds generic bugs; this
skill checks the DevSpeak-specific rules below.

## When to use

- Writing or changing: `server/src/usecases`, `domain/password.ts`, `domain/token.ts`,
  `adapters/dynamodb/`, `entry/`, `template.yaml`, owner commands, `lib/auth.ts`, `lib/api.ts`,
  `lib/validate.ts`, anything that stores or sends the session token.
- Before `sam deploy` to `dev` or `prod`.
- When adding a dependency to `server/`.

## Procedure

1. Read the changed files. List every place that reads input, writes to DynamoDB,
   calls Bedrock, sends a push, logs, or touches a secret.
2. Walk the checklist below. For each item write `ok`, `fix`, or `n/a` with the
   file and line.
3. Fix what can be fixed in the diff. Anything that needs a design change goes
   into `replica/architecture.en.md` and `architecture.md` as a pitfall, and into
   the reply.
4. Never weaken a rule to make a test pass. If a rule blocks a feature, say so.

## Checklist

### Passwords and codes

- [ ] scrypt only, via `hashPassword` / `verifyPassword`: N=2^17, r=8, p=1,
      16-byte random salt, 32-byte key, `maxmem` 256 MB. No MD5, SHA-only,
      bcrypt-with-low-cost, or home-made hashing.
- [ ] Stored format `scrypt$17$8$1$<salt>$<hash>`; parameters read from the
      stored string, not assumed.
- [ ] Compare with `crypto.timingSafeEqual`. Unknown username still runs one
      hash against the fixed dummy.
- [ ] Password normalised to NFC before hashing. New passwords (sign-up,
      reset, change) pass `checkPassword` in `src/shared/validate.ts`, on the
      server as well as the app: 12 to 128 characters, lower, upper, digit and
      symbol, not the username, not a common word (look-alikes undone), no
      runs like `aaaa` or `1234`. Login never applies these rules. Never
      logged, never echoed back, never in an error message.
- [ ] Invite and reset codes: 12 characters from the no-look-alike alphabet,
      generated with `crypto.randomBytes`, stored as SHA-256 only, single use,
      expiry checked against the clock (TTL alone is not enough).
- [ ] Wrong password and wrong reset code both add 1 to `failedCount`; 5 in a
      row locks for 15 minutes; one error message for all login failures.

### Sessions

- [ ] Token is `<username>.<secret>`, secret = 32 random bytes; server stores
      SHA-256 of the secret only.
- [ ] `readToken` parses and hashes; the username in the token is only trusted
      after the `sessions` row is found and not expired.
- [ ] Password change, reset and "log out everywhere" delete every other
      session in the same request.
- [ ] Phone: expo-secure-store. Web: browser storage, and the page never puts
      data into HTML (no `dangerouslySetInnerHTML`, no `innerHTML`).

### Authorization and data isolation

- [ ] Every handler except signup, login and reset checks the session first.
- [ ] The username used in any key comes from the session, never from the body,
      path or query.
- [ ] `cards`: reads are limited to `owner = shared` and `owner = <session
      username>`; writes only to the session username's partition. Nobody but
      the owner command writes `shared`.
- [ ] Account deletion needs the password; sets `deleting` first; leaves nothing
      for that username in any table.

### Input validation (server side, always)

- [ ] Every field goes through `lib/validate.ts`; rules match the table at the
      end of `replica/dynamodb.md`. Reject the whole request on one bad field.
- [ ] Body over 64 KB rejected before parsing. Events per batch 1 to 100.
- [ ] Times at most 5 minutes in the future.
- [ ] Push `endpoint`: `https://` and host on the Apple / Google / Mozilla /
      Microsoft allow-list. Nothing else is ever fetched by the server.
- [ ] Suggest input: 1 to 60 characters, letters, spaces, hyphens, apostrophes.
      The word is the only user text that reaches the model; the prompt is
      fixed and the word is passed as data, not concatenated into instructions.

### DynamoDB

- [ ] Only `@aws-sdk/lib-dynamodb` commands with expression attribute values;
      no string-built expressions from user input.
- [ ] `appendBatch` is one `TransactWriteItems` with the `seq = n` condition
      and the `attribute_not_exists(batchId)` condition. Retry at most 3 times.
- [ ] Reads that decide something are strongly consistent.
- [ ] No loop that calls the database once per item (N+1). Use Query,
      BatchGetItem, BatchWriteItem, TransactWriteItems.

### Secrets and configuration

- [ ] No key, token, password or connection string in source, tests, fixtures,
      `template.yaml` or commit history. VAPID private key only in SSM
      SecureString. Bedrock needs no key: IAM only.
- [ ] `.env*`, `*.pem`, `*.key`, AWS credential files are git-ignored and never
      read or written by Claude.
- [ ] CORS on the function URL allows the CloudFront origin only.
- [ ] CloudFront sends a strict CSP, `X-Content-Type-Options: nosniff`,
      `Referrer-Policy: no-referrer`.

### IAM and the SAM template

- [ ] `api` role: the seven DevSpeak tables only (`dynamodb:GetItem`, `PutItem`,
      `UpdateItem`, `DeleteItem`, `Query`, `Scan` on `reminders` only,
      `BatchGetItem`, `BatchWriteItem`, `TransactWriteItems`), plus
      `bedrock:InvokeModel` on the one Haiku 5.5 model ARN. No `*`.
- [ ] `remind` role: `reminders`, `users` read, `reminders` write, and
      `ssm:GetParameter` on the one VAPID parameter.
- [ ] Function URL `AuthType: NONE` is intentional (the app does its own auth);
      the resource policy allows public invoke and nothing else.
- [ ] Log retention set (14 days). Table deletion protection on for `prod`.
- [ ] Owner commands require `--stage`; no default.

### Logging

- [ ] Log route, status, duration, error code, request id. Never: password,
      token, codes, card text, the suggest word, push keys, display names.
- [ ] No `console.log` left in app code; a logger with fixed fields on the
      server.

### App side

- [ ] Logout sends the queue (or warns), then wipes token and study data.
- [ ] Session expiry pauses sync only; it never deletes device data.
- [ ] Error codes from the server map to `t()` strings; raw server messages are
      never shown.
- [ ] Notification permission asked only on the user's press.

### Dependencies

- [ ] New server dependency: justify it, pin the version, check it is
      maintained and has no open critical advisories (`npm audit`).
- [ ] No library added only to avoid 20 lines of code.

## Output

A short table (`item | ok / fix / n/a | file:line`), then the fixes made, then
anything that needs the user's decision. Keep it to what matters; "all ok" is a
valid result.
