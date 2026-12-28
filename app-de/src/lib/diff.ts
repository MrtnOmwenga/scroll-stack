// Which words of a corrected sentence are new or changed compared with what was typed (shown in bold, like the
// corrections in the laptop sessions). A plain longest-common-subsequence over words, ignoring case and punctuation.
const key = (w: string) => w.toLowerCase().replace(/[.,!?;:"'„“]/g, "");

export function changedWords(given: string, corrected: string): { w: string; changed: boolean }[] {
  const a = given.split(/\s+/).filter(Boolean);
  const b = corrected.split(/\s+/).filter(Boolean);
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      L[i][j] = key(a[i]) === key(b[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: { w: string; changed: boolean }[] = [];
  let i = 0;
  let j = 0;
  while (j < b.length) {
    if (i < a.length && key(a[i]) === key(b[j])) { out.push({ w: b[j], changed: a[i] !== b[j] && key(a[i]) !== key(b[j]) }); i++; j++; }
    else if (i < a.length && L[i + 1][j] >= L[i][j + 1]) i++;
    else { out.push({ w: b[j], changed: true }); j++; }
  }
  return out;
}

/** How many words the correction changed or added (for "fast richtig": a long text with 1–2 slips). */
export const fixCount = (given: string, corrected: string) => changedWords(given, corrected).filter((x) => x.changed).length;

/** A piece of writing counts as right when the correction changed at most 2 words, or 1 in 20 of a long text
 *  (his wish, 28 Dec: "most times the entire sentence isn't wrong"). Short answers stay strict elsewhere. */
export const nearlyRight = (given: string, corrected: string) =>
  fixCount(given, corrected) <= Math.max(2, Math.floor(given.split(/\s+/).filter(Boolean).length / 20));
