export type DiffWord = { text: string; ok: boolean };
export type DiffResult = { words: DiffWord[]; extra: string[]; score: number };

type Trace = { targetIndex: number; inputIndex: number; matched: number[]; extraIndexes: number[] };

/** Apostrophes are dropped too: typing "im" for "I'm" is not a listening mistake. */
const normalize = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const splitWords = (text: string) => text.split(/[\s-]+/).filter((word) => normalize(word) !== '');

function buildRow(below: number[], targetWord: string, input: string[]): number[] {
  return input.reduceRight<number[]>((row, inputWord, column) => {
    const cell = targetWord === inputWord ? below[column + 1] + 1 : Math.max(below[column], row[0]);
    return [cell, ...row];
  }, [0]);
}

/** table[i][j] is the longest common subsequence of target from i and input from j. */
function buildTable(target: string[], input: string[]): number[][] {
  const lastRow = Array.from({ length: input.length + 1 }, () => 0);
  return target.reduceRight<number[][]>((rows, word) => [buildRow(rows[0], word, input), ...rows], [lastRow]);
}

function traceStep(trace: Trace, target: string[], input: string[], table: number[][]): Trace {
  const { targetIndex, inputIndex, matched, extraIndexes } = trace;
  if (inputIndex >= input.length) return trace;

  const extra = { ...trace, inputIndex: inputIndex + 1, extraIndexes: [...extraIndexes, inputIndex] };
  if (targetIndex >= target.length) return extra;

  if (target[targetIndex] === input[inputIndex]) {
    return { ...trace, targetIndex: targetIndex + 1, inputIndex: inputIndex + 1, matched: [...matched, targetIndex] };
  }

  const isTargetSkipBest = table[targetIndex + 1][inputIndex] >= table[targetIndex][inputIndex + 1];
  return isTargetSkipBest ? { ...trace, targetIndex: targetIndex + 1 } : extra;
}

/** Compares by longest common subsequence, so one missed word doesn't mark the rest wrong. */
export function diffWords(expected: string, typed: string): DiffResult {
  const expectedWords = splitWords(expected);
  const typedWords = splitWords(typed);
  const target = expectedWords.map(normalize);
  const input = typedWords.map(normalize);
  const table = buildTable(target, input);

  const start: Trace = { targetIndex: 0, inputIndex: 0, matched: [], extraIndexes: [] };
  const trace = Array.from({ length: target.length + input.length }).reduce<Trace>(
    (current) => traceStep(current, target, input, table),
    start,
  );

  const matched = new Set(trace.matched);
  return {
    words: expectedWords.map((text, index) => ({ text, ok: matched.has(index) })),
    extra: trace.extraIndexes.map((index) => typedWords[index]),
    score: target.length === 0 ? 1 : matched.size / target.length,
  };
}
