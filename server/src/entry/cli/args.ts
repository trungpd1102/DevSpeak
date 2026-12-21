import { passed, refused, type Check } from '../../../../dev-speak/src/shared/errorCodes.ts';

/**
 * Owner commands always name their stage: `--stage dev`, `--stage prod`, or `--stage local`
 * for DynamoDB Local. There is no default, so a command can't touch prod by accident.
 */

export type Stage = 'dev' | 'prod' | 'local';
export type Parsed = { stage: Stage; words: string[]; flags: Record<string, string | true> };

const STAGES: readonly Stage[] = ['dev', 'prod', 'local'];

const isStage = (value: unknown): value is Stage => STAGES.some((stage) => stage === value);

const takeFlag = (parsed: Omit<Parsed, 'stage'>, arg: string, next: string | undefined) => {
  const name = arg.slice(2);
  const value: string | true = next !== undefined && !next.startsWith('--') ? next : true;
  return { flags: { ...parsed.flags, [name]: value }, skip: value !== true };
};

/** `--name value` pairs, `--name` alone as true, and bare words in order. */
export function parseArgs(argv: readonly string[]): Check<Parsed> {
  const start: Omit<Parsed, 'stage'> & { skipNext: boolean } = { words: [], flags: {}, skipNext: false };
  const parsed = argv.reduce((current, arg, index) => {
    if (current.skipNext) return { ...current, skipNext: false };
    if (!arg.startsWith('--')) return { ...current, words: [...current.words, arg] };
    const { flags, skip } = takeFlag(current, arg, argv[index + 1]);
    return { ...current, flags, skipNext: skip };
  }, start);
  const stage = parsed.flags.stage;
  if (!isStage(stage)) return refused('badRequest');
  return passed({ stage, words: parsed.words, flags: parsed.flags });
}
