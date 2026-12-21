# DevSpeak server

The sync server: accounts, profile, cards and the event log, on AWS Lambda and DynamoDB in Singapore. Design in [../replica/architecture.en.md](../replica/architecture.en.md) and [../replica/dynamodb.md](../replica/dynamodb.md).

## Layout

```text
src/domain/       pure rules, no I/O: password hashing, tokens and codes, reminder timing
src/ports/        what the use cases need from storage, one method per access pattern
src/usecases/     one function per route; tested against the in-memory stores
src/adapters/     memory/ for tests, dynamodb/ for real
src/entry/http/   the Lambda: function URL event in, JSON out
src/entry/cli/    owner commands, run on the owner's PC with their AWS login
test/             the DynamoDB adapter against DynamoDB Local in Docker
template.yaml     SAM: seven tables, the api Lambda, its URL and role
```

`src/shared` in the app (`../dev-speak/src/shared`) is compiled in directly: the field rules are the same code on both sides.

## Commands

```bash
npm install
npm run typecheck
npm test                   # unit tests, no Docker needed
npm run db:start           # DynamoDB Local in Docker, port 8000
npm run test:db            # the adapter against it
npm run db:stop
npm run build              # bundles the Lambda into dist/api/
npm run serve              # the same handler on http://localhost:3000, over DynamoDB Local
```

### Running it on your machine

`npm run serve` runs the Lambda's handler as a small HTTP server for the app and its end-to-end tests. Nothing touches AWS. It needs DynamoDB Local (`npm run db:start`) and creates the `local` stage's tables on first start. It allows browser calls from `http://localhost:8081` (`WEB_ORIGIN` to change) and listens on port 3000 (`PORT`). DynamoDB Local runs in memory, so stopping it forgets every account.

## Owner commands

They need `--stage dev`, `--stage prod` or `--stage local`; there is no default. In AWS they use your AWS login (`AWS_PROFILE` or SSO), never the public URL. Codes are shown once and stored only as hashes.

```bash
npm run invite -- --stage dev                     # a sign-up code: one use, 7 days
npm run reset -- <username> --stage dev           # a password reset code: one use, 24 hours
npm run users -- --stage dev                      # usernames with created, last login, last study
npm run cards -- import cards.shared.json --stage dev   # load or update the shared card set
npm run cards -- export --stage dev > cards.json   # the shared set as JSON
```

`--stage local` talks to DynamoDB Local instead, at `http://localhost:8000` (`DYNAMODB_ENDPOINT` to change); start `npm run serve` once first, so the tables exist. The app's end-to-end tests make their invite codes this way.

## Deploying

Needs the AWS CLI signed in and the [SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).

```bash
npm run build
sam validate --lint
sam deploy --config-env dev      # first time: answer the prompts; later: just this
```

The stack prints `ApiUrl`, the function URL the app calls. `prod` is the same with `--config-env prod`; its tables have deletion protection.

Capacity is provisioned and fixed: `prod` 18 + 18 units, `dev` 7 + 7, together the free 25 + 25. Don't turn on auto scaling or point-in-time recovery, and don't add a third stage: any of those costs money.
