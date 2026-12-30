// captions کے لیے مشترک حساب: الفاظ کے گروپ، اور اس وقت کون سا لفظ بولا جا رہا ہے

import type { TimelineWord } from "./types";

export interface WordGroup {
  words: TimelineWord[];
  start: number;
  end: number; // اگلے گروپ تک (چھوٹا وقفہ ہو تو) تاکہ captions ٹمٹمائیں نہیں
}

const SENTENCE_END = /[.!?۔؟]$/;

/** breaks: ہر سین کا شروع (سیکنڈ)؛ ایک سین کے لفظ اگلے سین والی سطر میں نہیں ملتے، چاہے جملے پر نقطہ نہ ہو */
export function groupWords(words: TimelineWord[], maxWords: number, breaks: number[] = []): WordGroup[] {
  const sceneOf = (w: TimelineWord) => breaks.findLastIndex((b) => w.start >= b - 0.05);
  const groups: TimelineWord[][] = [];
  let current: TimelineWord[] = [];
  for (const w of words) {
    const gap = current.length ? w.start - current[current.length - 1].end : 0;
    if (current.length && (current.length >= maxWords || gap > 0.6 || sceneOf(w) !== sceneOf(current[0]))) {
      groups.push(current);
      current = [];
    }
    current.push(w);
    if (SENTENCE_END.test(w.text)) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length) groups.push(current);

  return groups.map((g, i) => {
    const next = groups[i + 1];
    const end = g[g.length - 1].end;
    return { words: g, start: g[0].start, end: next && next[0].start - end < 0.6 ? next[0].start : end };
  });
}

/** اس لمحے کون سا گروپ دکھانا ہے، اور اس میں کون سا لفظ بولا جا رہا ہے */
export function activeAt(groups: WordGroup[], t: number) {
  const group = groups.find((g) => t >= g.start && t < g.end);
  if (!group) return null;
  let index = group.words.findIndex((w, i) => {
    const next = group.words[i + 1];
    return t >= w.start && t < (next ? next.start : group.end);
  });
  if (index < 0) index = 0;
  return { group, index, word: group.words[index] };
}
