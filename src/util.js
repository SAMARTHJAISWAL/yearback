// Small shared helpers for counting things in personal data exports.

export const pad2 = (n) => String(n).padStart(2, "0");

/** Local calendar day "YYYY-MM-DD" of a Date. */
export const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** Local "YYYY-MM" of a Date. */
export const monthKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;

const DAY_MS = 86_400_000;

/** Add one to a key in a Map. */
export function bump(map, key, by = 1) {
  map.set(key, (map.get(key) || 0) + by);
}

/** Largest entries of a Map as [{key, value}], biggest first, ties by key. */
export function top(map, n = 5) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, n)
    .map(([key, value]) => ({ key, value }));
}

/** The single biggest entry of a Map, or null. */
export const topOne = (map) => top(map, 1)[0] || null;

/** Messages, plays, etc. by hour of day (0–23), local time. */
export function hourHistogram(dates) {
  const h = new Array(24).fill(0);
  for (const d of dates) h[d.getHours()]++;
  return h;
}

/** Longest run of consecutive calendar days in a set of "YYYY-MM-DD" keys. */
export function longestStreak(days) {
  const sorted = [...new Set(days)].sort();
  let best = { length: 0, from: null, to: null };
  let run = 0;
  let from = null;
  let prev = null;
  for (const k of sorted) {
    const t = Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
    if (prev !== null && t - prev === DAY_MS) run++;
    else {
      run = 1;
      from = k;
    }
    if (run > best.length) best = { length: run, from, to: k };
    prev = t;
  }
  return best;
}

const EMOJI = /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]/u; // includes flags (regional indicator pairs)
const SKIN_OR_JOIN = /[\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]/gu;
const segmenter = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** Emoji in a string, one per grapheme (keeps ZWJ sequences and flags whole). */
export function emojis(text) {
  if (!text || !EMOJI.test(text)) return [];
  const out = [];
  if (segmenter) {
    for (const { segment } of segmenter.segment(text)) if (EMOJI.test(segment)) out.push(segment);
  } else {
    for (const ch of text) if (EMOJI.test(ch)) out.push(ch);
  }
  return out;
}

/** Normalise an emoji for counting: drop skin tones and presentation selectors. */
export const emojiBase = (e) => e.replace(SKIN_OR_JOIN, (m) => (m === "\u200d" ? m : "")) || e;

// Common words in English and romanised Hindi that tell you nothing about a chat.
const STOP = new Set(`
a about above after again against all am an and any are as at be because been before being below between both but by
can could did do does doing down during each few for from further had has have having he her here hers herself him himself
his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours
ourselves out over own same she should so some such than that the their theirs them themselves then there these they this
those through to too under until up very was we were what when where which while who whom why will with would you your
yours yourself yourselves ok okay yes yeah yea yep no nope also like get got go going know think one really right well
gonna wanna u ur im ill dont didnt cant wont its thats whats ive youre theyre isnt wasnt doesnt hai hain ho hu hoon tha thi
the ka ki ke ko se me mein main mai tu tum aap kya kyu kyun koi kuch bhi nahi nhi na haan han ha aur toh to ye yeh wo woh
bhai yaar acha accha achha theek thik hm hmm hmmm ab abhi jo par pe hi ne kar karo kr hoga hogi raha rahi rhe rha
media omitted message deleted image video sticker audio omitted attached edited
`.split(/\s+/).filter(Boolean));

/** Words worth counting: letters only, 3+ characters, not a stopword, lower-cased. */
export function words(text) {
  if (!text) return [];
  const out = [];
  for (const m of text.toLowerCase().matchAll(/\p{L}[\p{L}\p{M}']*/gu)) {
    const w = m[0].replace(/'/g, "");
    if (w.length >= 3 && !STOP.has(w) && !/^(ha)+h?$|^(he)+h?$|^l+o+l+$/.test(w)) out.push(w);
  }
  return out;
}

/** "2 h 5 min", "45 min", "1,234 h" */
export function fmtDuration(ms) {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h >= 100) return `${h.toLocaleString("en")} h`;
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "3 min", "1 h 20 min", "2 days" for gaps like reply times. */
export function fmtGap(ms) {
  if (ms < 60000) return `${Math.max(1, Math.round(ms / 1000))} s`;
  if (ms < 2 * DAY_MS) return fmtDuration(ms);
  return `${Math.round(ms / DAY_MS)} days`;
}

export const fmtInt = (n) => Math.round(n).toLocaleString("en");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "3 December" from "YYYY-MM-DD". */
export const fmtDay = (k) => `${+k.slice(8, 10)} ${MONTHS[+k.slice(5, 7) - 1]}`;
/** "December" from "YYYY-MM". */
export const fmtMonth = (k) => MONTHS[+k.slice(5, 7) - 1];
/** "11 PM" for an hour 0–23. */
export const fmtHour = (h) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** Median of numbers, or null. */
export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Years present in a list of Dates, newest first. */
export const yearsOf = (dates) => [...new Set(dates.map((d) => d.getFullYear()))].sort((a, b) => b - a);

/** Hours 0–4 count as "late night". */
export const isLateNight = (d) => d.getHours() < 5;
