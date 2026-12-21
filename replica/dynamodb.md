# DevSpeak server data: DynamoDB tables

Date: 2026-12-18, revised the same day from one table to seven, at the user's request, for readability, and to keep the vocabulary cards on the server. Replaces `schema.sql` (Cloudflare D1), which is kept only for reference.
Read with `architecture.md` or `architecture.en.md`, sections "Accounts and profile" and "Syncing several devices".

## Settings shared by every table

| setting | value | why |
| --- | --- | --- |
| Name | `devspeak-<stage>-<table>`, stage `dev` or `prod` | one set of tables per stage |
| Region | `ap-southeast-1` (Singapore) | closest to Hanoi |
| Capacity | provisioned, see the table below | the always-free 25 read and 25 write units are shared by every table in the region; on-demand isn't covered |
| Auto scaling | off | it could raise capacity past the free amount |
| Table class | Standard | the free amount covers Standard only |
| Secondary indexes | none | each index would take units from the same 25 |
| Point-in-time recovery | off | it costs money; the app's "export data" button is the backup |
| Deletion protection | on for `prod` | |

The user id is the username: 3 to 30 characters, lower case, never changes. Every hash is SHA-256 in base64url. Times are ISO 8601 text in UTC, except `expiresAt`, which is Unix seconds for TTL.

## Tables

| table | key | holds | TTL | prod units (read/write) | dev |
| --- | --- | --- | --- | --- | --- |
| `users` | `username` | password, lock state, profile, event counter, last study, reset code | no | 4 / 4 | 1 / 1 |
| `sessions` | `username` + `tokenHash` | one row per logged-in device | 180 days after last use | 2 / 2 | 1 / 1 |
| `events` | `username` + `seq` (number) | one row per batch of events | no | 5 / 5 | 1 / 1 |
| `cards` | `owner` + `cardId` | the shared card set and each person's own cards | 30 days, deleted cards only | 2 / 2 | 1 / 1 |
| `batches` | `username` + `batchId` | marker that a batch was stored | 30 days; never for `seed-…` | 2 / 2 | 1 / 1 |
| `reminders` | `endpointHash` | one row per device with reminders on | no | 2 / 2 | 1 / 1 |
| `invites` | `codeHash` | unused invite codes | 7 days | 1 / 1 | 1 / 1 |
| **total** | | | | **18 / 18** | **7 / 7** |

Both stages together use exactly the free 25 and 25. Each table must have at least 1 unit of each, which is why `dev` can't go lower.

### `users`

| attribute | type | notes |
| --- | --- | --- |
| `username` | text, key | |
| `passwordHash` | text | `scrypt$17$8$1$<salt>$<hash>` |
| `failedCount` | number | wrong passwords or reset codes in a row |
| `lockedUntil` | text or absent | set at 5 failures, 15 minutes ahead |
| `displayName`, `goal`, `lang`, `newPerDay`, `roundSize`, `profileUpdatedAt` | profile | see "Accounts and profile" |
| `seq` | number | number of the last stored event batch; starts at 0 |
| `lastStudyAt` | text or absent | latest `grade` or `practice` time, for reminders |
| `resetCodeHash`, `resetExpiresAt` | text, number, or absent | one reset code at a time; checked against the clock, not TTL |
| `deleting` | boolean or absent | set while an account deletion is still removing events |
| `suggestDay`, `suggestCount` | text, number | date and number of card suggestions used that day; cap 30 |
| `createdAt`, `lastLoginAt` | text | |

### `sessions`

| attribute | type | notes |
| --- | --- | --- |
| `username` | text, partition key | |
| `tokenHash` | text, sort key | hash of the secret half of the token |
| `deviceName`, `createdAt`, `lastUsedAt` | text | `lastUsedAt` written at most once a day |
| `expiresAt` | number | TTL |

### `events`

| attribute | type | notes |
| --- | --- | --- |
| `username` | text, partition key | |
| `seq` | number, sort key | 1, 2, 3… with no gaps |
| `batchId`, `deviceId`, `receivedAt` | text | |
| `events` | list | `{ id, type, version, at, payload }`, up to 100 |

### `cards`

| attribute | type | notes |
| --- | --- | --- |
| `owner` | text, partition key | `shared` for the built-in set, else a username |
| `cardId` | text, sort key | |
| `topic` | text | one of the app's topics; the learning goal picks from these |
| `vi`, `en`, `note` | text | as in today's `CardItem`; `note` may be empty |
| `gap` | text or absent | phrase hidden in fill-the-gap questions; must appear exactly once in `en` |
| `word` | text or absent | the vocabulary word the card was made for |
| `source` | text | `manual`, `suggested` (filled in by the app, then edited by the user) or `import` |
| `updatedAt` | text | changed on every write; devices download rows newer than their last download |
| `deleted` | boolean or absent | tombstone, so other devices remove the card too |
| `expiresAt` | number or absent | TTL 30 days, set only with `deleted` |

The app ships with a copy of the shared set for the first start, then keeps it fresh from this table. Changing or adding shared cards no longer needs an app release. Each person reads `shared` plus their own partition only.

### `batches`

| attribute | type | notes |
| --- | --- | --- |
| `username` | text, partition key | |
| `batchId` | text, sort key | chosen by the device |
| `seq` | number | where the batch landed, returned on a resend |
| `expiresAt` | number or absent | TTL 30 days; absent for `seed-<deviceId>` |

### `reminders`

| attribute | type | notes |
| --- | --- | --- |
| `endpointHash` | text, key | |
| `username`, `deviceId` | text | |
| `endpoint`, `p256dh`, `auth` | text | Web Push subscription; endpoint host must be Apple, Google, Mozilla or Microsoft |
| `remindAt` | text | `HH:MM` local time |
| `utcOffsetMinutes` | number | −840 to 840 |
| `lang` | text | `vi` or `en`, for the notification text |
| `nextAt` | text | next send time in UTC; moved a day ahead after each send |

### `invites`

| attribute | type | notes |
| --- | --- | --- |
| `codeHash` | text, key | |
| `createdAt` | text | |
| `expiresAt` | number | TTL 7 days |

## Access patterns

Reads that decide something use strongly consistent reads. Every call is one request or one batch request; nothing calls the database once per item in a loop.

| action | calls |
| --- | --- |
| Sign-up | `TransactWriteItems`: delete `invites` row (must exist, not expired), put `users` row (must not exist), put `sessions` row |
| Login | `GetItem users`; on success `TransactWriteItems`: update `users` (`failedCount = 0`, `lastLoginAt`), put `sessions`; on failure `UpdateItem users` adding 1 to `failedCount`, setting `lockedUntil` at 5 |
| Check a session | `GetItem sessions`; if `lastUsedAt` is over a day old, `UpdateItem` it |
| Log out | `DeleteItem sessions` |
| Log out everywhere, password change, reset | `Query sessions` by `username`, then `BatchWriteItem` deletes (25 per call), keeping the new session |
| Reset | `GetItem users` (check `resetCodeHash`, `resetExpiresAt`); `TransactWriteItems`: update `users` (new hash, remove reset fields), put `sessions` |
| Read or change profile | `GetItem users`; `UpdateItem users` with condition `profileUpdatedAt < :incoming` |
| Download cards | `Query cards` for `owner = shared` and again for `owner = <username>`, filter `updatedAt > :since`; the filter still reads the whole partition, which is about 50 KB for the shared set |
| Add or edit a card | `PutItem cards` with condition `attribute_not_exists(updatedAt) OR updatedAt < :incoming` |
| Delete a card | `UpdateItem cards`: set `deleted = true`, `updatedAt`, `expiresAt` |
| Suggest sentences | `UpdateItem users` adding 1 to `suggestCount` with condition `suggestDay <> :today OR suggestCount < 30` (resets the day when it changes); then the model call; nothing is stored |
| Owner imports or edits shared cards | `BatchWriteItem cards` (25 per call) from the `cards` command |
| Store a batch | `GetItem users` → `seq` = n; `TransactWriteItems`: update `users` to n + 1 with condition `seq = n`, and `lastStudyAt` if the batch has study; put `events` row n + 1; put `batches` row with condition `attribute_not_exists(batchId)` |
| Download | `GetItem users` → n; `Query events` by `username`, `seq` between `after + 1` and n, limit 50 |
| Turn reminder on or change it | `PutItem reminders` (replaces the row for that endpoint) |
| Remind job | `Scan reminders` with filter `nextAt <= :now`; `BatchGetItem users` for `lastStudyAt` (100 keys per call); send pushes in parallel; `BatchWriteItem reminders`: put rows with the new `nextAt`, delete rows whose push service answered 404 or 410 |
| Delete account | `UpdateItem users` set `deleting = true` (login now refuses); `Query` + `BatchWriteItem` deletes on `sessions`, `reminders` (scan filtered by username; rare), `batches`, `cards` (own partition), then `events` 25 at a time; finally `DeleteItem users`. If the function nears its time limit it stops; the next remind job finishes every user with `deleting = true` |

The `reminders` scan reads the whole table every 15 minutes. At 1 row per device that is nothing until thousands of devices; the fix then is a secondary index on `nextAt`, paid for with capacity.

### Why the batch store is safe

- **No duplicates:** the `batches` condition fails if the batch was stored before. The transaction is cancelled with `ConditionalCheckFailed` on that item, and the API answers "already received" with the stored `seq`.
- **No gaps or reordering:** the `seq = n` condition on `users` lets only one writer take n + 1. The loser gets `TransactionCanceledException`, reads `seq` again and retries, up to 3 times, then answers `busy` and the app tries later.
- **Readers never miss a row:** a strongly consistent `GetItem` is serializable with respect to transactions, so if it returns n, every transaction that wrote rows 1 to n has finished, and the strongly consistent Query that follows sees them all. Transactions span tables, so `users` and `events` move together.
- **Limits:** a transaction holds at most 100 actions and 4 MB; one row at most 400 KB. A batch of 100 events at about 400 bytes each is about 40 KB.

Source: [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html).

## Capacity estimate

One write unit covers 1 KB per second; one read unit covers one strongly consistent 4 KB read per second. Transactional writes cost about twice the normal units: general DynamoDB knowledge, not read from a page for this design, so confirm it on the pricing page before relying on it.

| one learner's day | writes, mostly on `events` |
| --- | --- |
| 150 events in about 6 batches of 24 (about 10 KB each) | 6 × 10 × 2 ≈ 120 units on `events`; 6 × 2 on `users`; 6 × 2 on `batches` |
| session "last used" | 1 |
| **total** | **about 145 write units a day, 120 of them on `events`** |

With 5 write units a second, `events` can store about 430,000 units a day on average, and DynamoDB keeps up to 5 minutes of unused capacity for bursts (1,500 units at 5 a second), so one learner sending a whole day at once is fine. Around a few hundred daily learners, evening peaks on `events` would start to be throttled; that is the point to move units from other tables or raise capacity, as in "Scaling" in the architecture.

Storage: about 22 MB per learner per year, so the free 25 GB holds roughly 1,100 learner-years.

## Schema in code

DynamoDB enforces only the keys. The rest is kept honest in three places:

1. `server/template.yaml`: seven `AWS::DynamoDB::Table` resources with their keys, units and TTL attribute.
2. `server/lib/items.ts`: one TypeScript type per table above, and one function per access pattern (`getUser`, `putSession`, `appendBatch`, `queryEvents`, …) using `@aws-sdk/lib-dynamodb`. No ORM: the model is seven types, and the transactions read better as plain SDK calls.
3. `lib/validate.ts` (shared with the app) checks input before any write; a type guard per table checks rows read back, filling defaults for attributes an older version of the code didn't write. That is why there are no migrations.

## Validation rules

| field | rule |
| --- | --- |
| `username` | `^[a-z0-9_]{3,30}$` after lower-casing; `shared` is reserved, because it owns the built-in cards |
| `password` | after Unicode NFC normalization: 12 to 128 characters, lower, upper, digit and symbol, not the username, not a common password, no runs (`passwordProblems` in `src/shared/validate.ts`); new passwords only |
| `displayName` | 1 to 40 characters after trimming; no control characters |
| `goal` | one of `interview`, `clientCalls`, `standupReview`, `dailyChat` |
| `lang` | `vi` or `en` |
| `newPerDay` | whole number 0 to 20 |
| `roundSize` | 5, 10, 20 or 50 |
| `profileUpdatedAt`, card `updatedAt`, event `at` | ISO time exactly as `toISOString` writes it (`YYYY-MM-DDTHH:MM:SS.sssZ`), so times compare correctly as text; at most 5 minutes in the future |
| `batchId`, `deviceId`, event `id` | 8 to 80 characters of `[A-Za-z0-9_-]` |
| `cardId` | 3 to 80 characters of `[A-Za-z0-9_-]` (built-in ids such as `daily-1` have 7); a person's own cards start with `mine-`, so they never take a built-in card's id |
| card `en` | 1 to 300 characters; `vi` 1 to 300; `note` 0 to 500; `gap` absent or a substring of `en` found exactly once |
| card `topic` | one of the topics in `data/cards.ts` |
| card `word`, suggest input | 1 to 60 characters, letters, spaces, hyphens and apostrophes |
| cards per person | at most 2,000 own cards |
| event `type` | `seed`, `grade`, `practice`, `pauseCard` |
| events per batch | 1 to 100; whole request at most 64 KB |
| push `endpoint` | `https://` on an allowed host: Apple, Google, Mozilla or Microsoft push services |
| `remindAt` | `HH:MM`, 00:00 to 23:59 |
| `utcOffsetMinutes` | whole number −840 to 840 |
| invite code, reset code | 12 characters from a 32-letter alphabet without look-alikes (about 60 bits) |
