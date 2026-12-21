import { readFile } from 'node:fs/promises';
import { makeDb } from '../../adapters/dynamodb/client.ts';
import { dynamoStores, ownerStores } from '../../adapters/dynamodb/stores.ts';
import { tableNames } from '../../adapters/dynamodb/tables.ts';
import { parseArgs } from './args.ts';
import { exportCards, importCards, invite, reset, users, type OwnerDeps } from './commands.ts';

/**
 * node --experimental-strip-types src/entry/cli/main.ts <command> [args] --stage <dev|prod|local>
 * Runs with the owner's own AWS login (AWS_PROFILE or SSO), never through the URL.
 * `local` talks to DynamoDB Local (`npm run db:start`); the endpoint comes from DYNAMODB_ENDPOINT.
 * Commands: invite | reset <username> | users | cards import <file> | cards export
 */

const USAGE = [
  'Usage: npm run <invite|reset|users|cards> -- [args] --stage <dev|prod|local>',
  '  invite                 print a new invite code',
  '  reset <username>       print a reset code for that user',
  '  users                  list users',
  '  cards import <file>    load or update the shared card set from a JSON file',
  '  cards export           print the shared card set as JSON',
].join('\n');

/** DynamoDB Local in Docker; only the `local` stage uses it. */
const LOCAL_ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? 'http://localhost:8000';

type Command = (deps: OwnerDeps, words: readonly string[]) => Promise<string[]>;

const COMMANDS: Record<string, Command> = {
  invite: (deps) => invite(deps),
  reset: (deps, words) => reset(deps, words[0]),
  users: (deps) => users(deps),
  cards: async (deps, words) => {
    if (words[0] === 'export') return exportCards(deps);
    if (words[0] === 'import' && words[1] !== undefined) {
      const parsed: unknown = JSON.parse(await readFile(words[1], 'utf8'));
      return importCards(deps, parsed);
    }
    return [USAGE];
  },
};

async function main(argv: readonly string[]): Promise<number> {
  const parsed = parseArgs(argv);
  const [name, ...words] = parsed.ok ? parsed.value.words : [];
  const command = name === undefined ? undefined : COMMANDS[name];
  if (!parsed.ok || command === undefined) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const db = makeDb(parsed.value.stage === 'local' ? LOCAL_ENDPOINT : process.env.DYNAMODB_ENDPOINT);
  const names = tableNames(parsed.value.stage);
  const deps: OwnerDeps = { stores: dynamoStores(db, names), owner: ownerStores(db, names), clock: () => new Date() };
  const lines = await command(deps, words);
  process.stdout.write(`${lines.join('\n')}\n`);
  db.destroy();
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
