// WhatsApp "Export chat" (.txt, or the .zip WhatsApp makes around it) → messages → yearly stats.
// Handles Android ("03/12/2026, 10:15 pm - Name: hi") and iPhone ("[03/12/26, 10:15:42 PM] Name: hi")
// in day-first, month-first and year-first locales, 12- and 24-hour clocks.

import { bump, top, dayKey, monthKey, hourHistogram, longestStreak, emojis, emojiBase, words, median, yearsOf, isLateNight } from "./util.js";

// U+200E is kept until a line is split: on iPhone it marks media and system messages.
const INVISIBLE = /[\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const LRM = /\u200e/g;
const SPACES = /[\u202f\u00a0\u2009]/g;
// date, time, optional am/pm, then " - " (Android) — or the same inside [ ] (iPhone).
const DATE = String.raw`(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})`;
const TIME = String.raw`(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*([aApP])\.?\s?[mM]\.?)?`;
const ANDROID = new RegExp(String.raw`^${DATE},?\s+${TIME}\s+[-–]\s+(.*)$`);
const IOS = new RegExp(String.raw`^\[${DATE},?\s+${TIME}\]\s+(.*)$`);

// Android localises "<Media omitted>" (e.g. "<Medien ausgeschlossen>"), always as one bracketed line.
const MEDIA = /^(null|<[^<>]{3,40}>|<attached: .*>|(image|video|audio|sticker|gif|document|contact card|photo) omitted\.?|.*\.(jpg|jpeg|png|webp|opus|mp4|pdf) \(file attached\))$/i;
const VOICE = /^(audio omitted|<attached: [^>]*AUDIO[^>]*>)$/i;
const DELETED = /^(this message was deleted\.?|you deleted this message\.?)$/i;
const CALL = /^(missed (voice|video) call|(voice|video) call, ?.*)$/i;
const EDITED = /\s*<this message was edited\.?>\s*$/i;
const LAUGH = /😂|🤣|😹|\b(ha){2,}|\b(he){2,}|\blo+l\b|\blmao+\b|\brofl\b/i;
const SORRY = /\b(sorry|sry|maaf|my bad)\b/i;

function cleanLine(line) {
  return line.replace(INVISIBLE, "").replace(SPACES, " ").replace(/\r$/, "").replace(/^\u200e+/, "");
}

/** Does this text look like a WhatsApp export? (checks the first non-empty lines) */
export function looksLikeWhatsApp(text) {
  const lines = text.slice(0, 4000).split("\n").map(cleanLine).filter(Boolean).slice(0, 8);
  return lines.filter((l) => ANDROID.test(l) || IOS.test(l)).length >= Math.min(2, lines.length);
}

// Work out whether dates are day-first or month-first: an impossible month settles it;
// otherwise pick the order that keeps the chat in time order.
function dateOrder(raws) {
  let dayFirst = false;
  let monthFirst = false;
  for (const r of raws) {
    if (r.a.length === 4) return "ymd";
    if (+r.a > 12) dayFirst = true;
    if (+r.b > 12) monthFirst = true;
  }
  if (dayFirst && !monthFirst) return "dmy";
  if (monthFirst && !dayFirst) return "mdy";
  const backwards = (order) => {
    let n = 0;
    let prev = -Infinity;
    for (const r of raws) {
      const t = toDate(r, order).getTime();
      if (t < prev) n++;
      prev = t;
    }
    return n;
  };
  return backwards("mdy") < backwards("dmy") ? "mdy" : "dmy";
}

function toDate(r, order) {
  let y, m, d;
  if (order === "ymd") [y, m, d] = [+r.a, +r.b, +r.c];
  else if (order === "mdy") [m, d, y] = [+r.a, +r.b, +r.c];
  else [d, m, y] = [+r.a, +r.b, +r.c];
  if (y < 100) y += 2000;
  let h = +r.h;
  if (r.ap) {
    const pm = /p/i.test(r.ap);
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  return new Date(y, m - 1, d, h, +r.mi, +(r.s || 0));
}

/**
 * Parse an exported chat.
 * @returns {{participants: string[], messages: {t: Date, from: string, text: string, kind: "text"|"media"|"voice"|"deleted"|"call"}[]}}
 */
export function parseWhatsApp(text) {
  const raws = [];
  let cur = null;
  for (const rawLine of text.split("\n")) {
    const line = cleanLine(rawLine);
    const m = line.match(IOS) || line.match(ANDROID);
    if (m) {
      const [, a, b, c, h, mi, s, ap, rest] = m;
      cur = { a, b, c, h, mi, s, ap, rest };
      raws.push(cur);
    } else if (cur) {
      cur.rest += `\n${line.replace(LRM, "")}`;
    }
  }
  if (!raws.length) throw new Error("This doesn't look like a WhatsApp chat export.");
  const order = dateOrder(raws);
  const messages = [];
  const people = new Map();
  for (const r of raws) {
    const sep = r.rest.indexOf(": ");
    if (sep <= 0) continue; // system line: "X created group", "Messages are end-to-end encrypted"
    // iPhone prefixes contacts who aren't saved with "~ ".
    const from = r.rest.slice(0, sep).replace(LRM, "").replace(/^~\s*/, "").trim();
    let body = r.rest.slice(sep + 2).trim();
    if (!from || from.length > 60) continue;
    const marked = body.startsWith("\u200e");
    body = body.replace(LRM, "").trim();
    if (/^messages and calls are end-to-end encrypted/i.test(body)) continue;
    body = body.replace(EDITED, "");
    let kind = "text";
    if (VOICE.test(body)) kind = "voice";
    else if (MEDIA.test(body)) kind = "media";
    else if (DELETED.test(body)) kind = "deleted";
    else if (CALL.test(body)) kind = "call";
    // iPhone writes system events ("Alice added Bob") as marked messages from the chat's name.
    if (marked && kind === "text") continue;
    messages.push({ t: toDate(r, order), from, text: kind === "text" ? body : "", kind });
    bump(people, from);
  }
  if (!messages.length) throw new Error("No messages found in this chat export.");
  const participants = [...people.entries()].sort((x, y) => y[1] - x[1]).map(([n]) => n);
  return { participants, messages };
}

export const whatsappYears = (chat) => yearsOf(chat.messages.map((m) => m.t));

const START_GAP = 6 * 3600_000; // a new conversation starts after 6 quiet hours

/** Stats for one calendar year (or all time when year is null). */
export function whatsappStats(chat, year = null) {
  const msgs = chat.messages.filter((m) => year === null || m.t.getFullYear() === year);
  const per = new Map();
  const person = (name) => {
    if (!per.has(name)) {
      per.set(name, { name, messages: 0, words: 0, chars: 0, starts: 0, replies: [], late: 0, laughs: 0, sorry: 0, media: 0, voice: 0, deleted: 0, emojis: new Map(), wordCounts: new Map() });
    }
    return per.get(name);
  };
  const days = new Map();
  const months = new Map();
  const emojiAll = new Map();
  const wordAll = new Map();
  let calls = 0;
  let longestGap = { ms: 0, from: null, to: null };
  let prev = null;
  for (const m of msgs) {
    const p = person(m.from);
    p.messages++;
    bump(days, dayKey(m.t));
    bump(months, monthKey(m.t));
    if (isLateNight(m.t)) p.late++;
    if (m.kind === "media") p.media++;
    if (m.kind === "voice") p.voice++;
    if (m.kind === "deleted") p.deleted++;
    if (m.kind === "call") calls++;
    if (m.kind === "text") {
      const ws = words(m.text);
      p.words += m.text.split(/\s+/).filter(Boolean).length;
      p.chars += m.text.length;
      for (const w of ws) {
        bump(p.wordCounts, w);
        bump(wordAll, w);
      }
      for (const e of emojis(m.text)) {
        const k = emojiBase(e);
        bump(p.emojis, k);
        bump(emojiAll, k);
      }
      if (LAUGH.test(m.text)) p.laughs++;
      if (SORRY.test(m.text)) p.sorry++;
    }
    const gap = prev ? m.t - prev.t : Infinity;
    if (gap >= START_GAP) p.starts++;
    // A reply is a change of speaker inside one conversation; after a long silence it's a new start.
    if (prev && prev.from !== m.from && gap < START_GAP) p.replies.push(gap);
    if (prev && gap !== Infinity && gap > longestGap.ms) longestGap = { ms: gap, from: prev.t, to: m.t };
    prev = m;
  }
  const people = [...per.values()]
    .map((p) => ({
      name: p.name,
      messages: p.messages,
      words: p.words,
      avgLength: p.messages ? p.chars / Math.max(1, p.messages - p.media - p.voice - p.deleted) : 0,
      starts: p.starts,
      replyMedianMs: median(p.replies),
      late: p.late,
      laughs: p.laughs,
      sorry: p.sorry,
      media: p.media,
      voice: p.voice,
      deleted: p.deleted,
      topEmojis: top(p.emojis, 3),
      topWords: top(p.wordCounts, 3),
    }))
    .sort((a, b) => b.messages - a.messages);
  const busiestDay = top(days, 1)[0] || null;
  return {
    year,
    total: msgs.length,
    people,
    group: chat.participants.length > 2,
    daysActive: days.size,
    streak: longestStreak([...days.keys()]),
    busiestDay,
    busiestMonth: top(months, 1)[0] || null,
    hours: hourHistogram(msgs.map((m) => m.t)),
    topEmojis: top(emojiAll, 5),
    topWords: top(wordAll, 5),
    calls,
    longestGap,
    first: msgs[0]?.t || null,
  };
}
