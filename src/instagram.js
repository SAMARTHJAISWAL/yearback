// Instagram "Download your information" (JSON): one message_N.json per DM thread.
// Text is UTF-8 escaped byte-by-byte (â\u0080\u0099), so it's repaired before use.

import { bump, top, dayKey, hourHistogram, emojis, emojiBase, median, yearsOf, isLateNight } from "./util.js";

/** Repair Instagram's mojibake: each \u00XX is one UTF-8 byte. */
export function fixText(s) {
  if (typeof s !== "string" || !/[\u0080-ÿ]/.test(s) || /[^\u0000-ÿ]/.test(s)) return s;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
  } catch {
    return s;
  }
}

/** Is this parsed JSON an Instagram DM thread? */
export const isInstagramThread = (json) => json && typeof json === "object" && Array.isArray(json.participants) && Array.isArray(json.messages);

const REEL = /instagram\.com\/(reel|reels|p)\//;

/**
 * Merge thread files (a long thread is split over message_1.json, message_2.json, …).
 * @param {{path: string, json: object}[]} files
 * @returns {{me: string|null, threads: {id: string, title: string, people: string[], messages: {t: Date, from: string, text: string, reel: boolean}[]}[]}}
 */
export function parseInstagram(files) {
  const byThread = new Map();
  for (const { path, json } of files) {
    if (!isInstagramThread(json)) continue;
    const id = json.thread_path || path.replace(/\/message_\d+\.json$/, "");
    if (!byThread.has(id)) {
      byThread.set(id, {
        id,
        title: fixText(json.title || ""),
        people: json.participants.map((p) => fixText(p.name)),
        messages: [],
      });
    }
    const th = byThread.get(id);
    for (const m of json.messages) {
      if (!m.sender_name || !m.timestamp_ms) continue;
      const text = fixText(m.content || "");
      // Reactions and likes show up as messages; they aren't.
      if (/^(liked a message|reacted .{1,12} to your message|.{1,60} reacted .{1,12} to your message)$/i.test(text)) continue;
      const link = m.share?.link || "";
      th.messages.push({
        t: new Date(m.timestamp_ms),
        from: fixText(m.sender_name),
        text,
        reel: REEL.test(link),
      });
    }
  }
  const threads = [...byThread.values()].filter((t) => t.messages.length);
  for (const t of threads) t.messages.sort((a, b) => a.t - b.t);
  if (!threads.length) throw new Error("No Instagram messages found. Request your data in JSON format, with Messages included.");
  // The account owner is the one person who is in (nearly) every thread.
  const seen = new Map();
  for (const t of threads) for (const p of new Set(t.people)) bump(seen, p);
  const me = top(seen, 1)[0]?.key || null;
  return { me, threads };
}

export const instagramYears = (d) => yearsOf(d.threads.flatMap((t) => t.messages.map((m) => m.t)));

/** Stats for a year (or all time) from the owner's point of view. */
export function instagramStats(data, year = null) {
  const me = data.me;
  const inYear = (m) => year === null || m.t.getFullYear() === year;
  const perPerson = new Map();
  const reelsFrom = new Map();
  const myEmojis = new Map();
  const days = new Map();
  const myReplies = [];
  const times = [];
  let sent = 0;
  let received = 0;
  let reelsSent = 0;
  let late = 0;
  for (const th of data.threads) {
    const others = th.people.filter((p) => p !== me);
    const label = th.people.length > 2 ? th.title || others.slice(0, 2).join(", ") : others[0] || th.title;
    let prev = null;
    for (const m of th.messages) {
      if (!inYear(m)) {
        prev = m;
        continue;
      }
      bump(perPerson, label);
      bump(days, dayKey(m.t));
      times.push(m.t);
      if (isLateNight(m.t)) late++;
      if (m.from === me) {
        sent++;
        if (m.reel) reelsSent++;
        for (const e of emojis(m.text)) bump(myEmojis, emojiBase(e));
        if (prev && prev.from !== me && m.t - prev.t < 6 * 3600_000) myReplies.push(m.t - prev.t);
      } else {
        received++;
        if (m.reel) bump(reelsFrom, m.from);
      }
      prev = m;
    }
  }
  return {
    year,
    me,
    sent,
    received,
    conversations: [...perPerson.values()].filter((n) => n > 0).length,
    topPeople: top(perPerson, 5),
    reelsSent,
    reelsReceived: [...reelsFrom.values()].reduce((a, b) => a + b, 0),
    topReelSender: top(reelsFrom, 1)[0] || null,
    myReplyMedianMs: median(myReplies),
    topEmojis: top(myEmojis, 5),
    busiestDay: top(days, 1)[0] || null,
    hours: hourHistogram(times),
    late,
  };
}
