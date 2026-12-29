/** A sign's words cut for a narrow screen: what it counts, how many, and of how many (none for a score that just grows). */
export interface SignWords {
  what: string;
  count: string;
  of?: string;
}

/** The parts of "Pizzas 3 of 40" or "Score 120"; undefined for words that aren't a count. */
export function signWords(words: string): SignWords | undefined {
  const parts = /^(\D+) (\d+)(?: of (\d+))?$/.exec(words);
  if (!parts) return undefined;
  const [, what = "", count = "", of] = parts;
  return of === undefined ? { what, count } : { what, count, of };
}
