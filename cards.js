// Card specs from stats, and a canvas renderer that turns a spec into a 1080×1350 PNG.
// Kept deliberately plain: paper background, ink text, one accent colour.

import { fmtInt, fmtDuration, fmtGap, fmtDay, fmtMonth, fmtHour } from "./util.js";

export const W = 1080;
export const H = 1350;
const PAPER = "#f4f2ec";
const INK = "#151515";
const MUTED = "#6b6861";
const LINE = "#dedad0";
const ACCENT = "#ff5b35";
const SITE = "yearback.vercel.app";
const DISPLAY = '"Bricolage Grotesque", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const BODY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const first = (name) => (name || "").split(/\s+/)[0] || name;

// ---------- specs ----------

function whatsappCards(s, title) {
  const y = s.year ?? "All time";
  const k = `WhatsApp · ${y}`;
  const cards = [];
  const [a, b] = s.people;
  if (!s.total) return cards;
  cards.push({ type: "hero", kicker: k, title: s.group ? `${title} sent` : `You and ${first(title)} sent`, big: fmtInt(s.total), unit: "messages", line: `on ${s.daysActive} days · longest streak ${s.streak.length} day${s.streak.length === 1 ? "" : "s"}` });
  if (!s.group && a && b) {
    const starts = a.starts + b.starts;
    const lead = a.starts >= b.starts ? a : b;
    cards.push({ type: "versus", kicker: k, title: "Who texts first?", rows: [a, b].map((p) => ({ label: first(p.name), value: p.starts, display: `${pct(p.starts, starts)}%` })), line: `${first(lead.name)} started ${pct(lead.starts, starts)}% of your conversations` });
    if (a.replyMedianMs != null && b.replyMedianMs != null) {
      const fast = a.replyMedianMs <= b.replyMedianMs ? a : b;
      cards.push({ type: "versus", kicker: k, title: "Who replies faster?", lowerIsBetter: true, rows: [a, b].map((p) => ({ label: first(p.name), value: p.replyMedianMs, display: fmtGap(p.replyMedianMs) })), line: `${first(fast.name)} usually replies in ${fmtGap(fast.replyMedianMs)}` });
    }
    if (a.laughs + b.laughs >= 5) {
      const l = a.laughs >= b.laughs ? a : b;
      cards.push({ type: "versus", kicker: k, title: "Who laughs more?", rows: [a, b].map((p) => ({ label: first(p.name), value: p.laughs, display: fmtInt(p.laughs) })), line: `${first(l.name)} sent ${fmtInt(l.laughs)} "haha"s and 😂s` });
    }
  } else {
    cards.push({ type: "list", kicker: k, title: "Who talks the most", rows: s.people.slice(0, 5).map((p) => ({ label: p.name, value: p.messages, display: fmtInt(p.messages) })) });
    cards.push({ type: "list", kicker: k, title: "Who starts the chat", rows: [...s.people].sort((x, z) => z.starts - x.starts).slice(0, 5).map((p) => ({ label: p.name, value: p.starts, display: fmtInt(p.starts) })) });
  }
  const peak = s.hours.indexOf(Math.max(...s.hours));
  const late = s.hours.slice(0, 5).reduce((x, z) => x + z, 0);
  cards.push({ type: "clock", kicker: k, title: "When you talk", hours: s.hours, line: `Busiest around ${fmtHour(peak)} · ${pct(late, s.total)}% after midnight` });
  if (s.topEmojis.length >= 3) cards.push({ type: "emoji", kicker: k, title: "Your emojis", items: s.topEmojis });
  if (s.busiestDay) cards.push({ type: "hero", kicker: k, title: "Your busiest day", big: fmtDay(s.busiestDay.key), unit: `${fmtInt(s.busiestDay.value)} messages in one day`, line: s.busiestMonth ? `Busiest month: ${fmtMonth(s.busiestMonth.key)}` : "" });
  if (s.topWords.length >= 3) cards.push({ type: "list", kicker: k, title: "Words you used most", rows: s.topWords.map((w) => ({ label: w.key, value: w.value, display: fmtInt(w.value) })) });
  return cards;
}

function spotifyCards(s) {
  const k = `Spotify · ${s.year ?? "All time"}`;
  const cards = [];
  if (!s.plays) return cards;
  cards.push({ type: "hero", kicker: k, title: "You listened for", big: fmtInt(s.musicMs / 60000), unit: "minutes", line: `${fmtInt(s.artists)} artists · ${fmtInt(s.tracks)} songs` });
  cards.push({ type: "list", kicker: k, title: "Your top artists", rows: s.topArtists.map((a) => ({ label: a.key, value: a.value, display: fmtDuration(a.value) })) });
  if (s.topTracks.length) cards.push({ type: "list", kicker: k, title: "Your top songs", rows: s.topTracks.map((t) => ({ label: t.key, value: t.value, display: `${fmtInt(t.value)} plays` })) });
  const peak = s.hours.indexOf(Math.max(...s.hours));
  cards.push({ type: "clock", kicker: k, title: "When you listen", hours: s.hours, line: `Peak hour ${fmtHour(peak)} · ${Math.round(s.lateShare * 100)}% after midnight` });
  if (s.mostSkipped) cards.push({ type: "hero", kicker: k, title: "The song you kept skipping", big: s.mostSkipped.key.split(" — ")[0], unit: s.mostSkipped.key.split(" — ")[1] || "", line: `skipped ${fmtInt(s.mostSkipped.value)} times`, bigText: true });
  if (s.topShows.length) cards.push({ type: "list", kicker: k, title: "Your podcasts", rows: s.topShows.map((p) => ({ label: p.key, value: p.value, display: fmtDuration(p.value) })) });
  if (s.first) cards.push({ type: "hero", kicker: k, title: s.year ? "Your first song of the year" : "Your first song", big: s.first.track, unit: s.first.artist, line: s.first.t.toLocaleString("en", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }), bigText: true });
  return cards;
}

function netflixCards(s) {
  const k = `Netflix · ${s.year ?? "All time"}`;
  const cards = [];
  if (!s.views) return cards;
  if (s.full && s.hoursMs) cards.push({ type: "hero", kicker: k, title: "You watched Netflix for", big: fmtInt(s.hoursMs / 3600000), unit: "hours", line: `${fmtInt(s.shows)} shows · ${fmtInt(s.movies)} films` });
  else cards.push({ type: "hero", kicker: k, title: "You pressed play", big: fmtInt(s.views), unit: "times", line: `${fmtInt(s.shows)} shows · ${fmtInt(s.movies)} films` });
  if (s.topShows.length) cards.push({ type: "list", kicker: k, title: "Your top shows", rows: s.topShows.map((x) => ({ label: x.key, value: x.value, display: s.full ? fmtDuration(x.value) : `${fmtInt(x.episodes)} ep` })) });
  if (s.binge && s.binge.episodes >= 3) cards.push({ type: "hero", kicker: k, title: "Your biggest binge", big: `${s.binge.episodes} episodes`, unit: s.binge.show, line: `in one day · ${fmtDay(s.binge.day)}`, bigText: true });
  if (s.hours) {
    const peak = s.hours.indexOf(Math.max(...s.hours));
    cards.push({ type: "clock", kicker: k, title: "When you watch", hours: s.hours, line: `Usually around ${fmtHour(peak)} · ${fmtInt(s.late)} late-night sessions` });
  }
  if (s.busiestMonth) cards.push({ type: "hero", kicker: k, title: "Your Netflix month", big: fmtMonth(s.busiestMonth.key), unit: `${fmtInt(s.busiestMonth.value)} titles played`, line: "", bigText: true });
  return cards;
}

function youtubeCards(s) {
  const k = `YouTube · ${s.year ?? "All time"}`;
  const cards = [];
  if (!s.videos) return cards;
  cards.push({ type: "hero", kicker: k, title: "You watched", big: fmtInt(s.videos), unit: "videos", line: `from ${fmtInt(s.channels)} channels` });
  if (s.topChannels.length) cards.push({ type: "list", kicker: k, title: "Your top channels", rows: s.topChannels.map((c) => ({ label: c.key, value: c.value, display: `${fmtInt(c.value)} videos` })) });
  const peak = s.hours.indexOf(Math.max(...s.hours));
  cards.push({ type: "clock", kicker: k, title: "When you watch", hours: s.hours, line: `Peak ${fmtHour(peak)} · ${fmtInt(s.late)} videos after midnight` });
  if (s.longestSession && s.longestSession.count >= 5) cards.push({ type: "hero", kicker: k, title: "Your longest rabbit hole", big: `${fmtInt(s.longestSession.count)} videos`, unit: "back to back", line: s.longestSession.start.toLocaleString("en", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }), bigText: true });
  if (s.mostRewatched) cards.push({ type: "hero", kicker: k, title: "You kept coming back to", big: s.mostRewatched.title, unit: `watched ${fmtInt(s.mostRewatched.times)} times`, line: "", bigText: true });
  if (s.topMusicArtists.length) cards.push({ type: "list", kicker: k, title: "On YouTube Music", rows: s.topMusicArtists.map((a) => ({ label: a.key, value: a.value, display: `${fmtInt(a.value)} plays` })) });
  return cards;
}

function instagramCards(s) {
  const k = `Instagram DMs · ${s.year ?? "All time"}`;
  const cards = [];
  if (!s.sent && !s.received) return cards;
  cards.push({ type: "hero", kicker: k, title: "You sent", big: fmtInt(s.sent), unit: "messages", line: `and got ${fmtInt(s.received)} back, across ${fmtInt(s.conversations)} chats` });
  if (s.topPeople.length) cards.push({ type: "list", kicker: k, title: "Who you DM most", rows: s.topPeople.map((p) => ({ label: p.key, value: p.value, display: fmtInt(p.value) })) });
  if (s.reelsSent + s.reelsReceived > 0) cards.push({ type: "hero", kicker: k, title: "Reels in your DMs", big: fmtInt(s.reelsSent + s.reelsReceived), unit: `${fmtInt(s.reelsSent)} sent · ${fmtInt(s.reelsReceived)} received`, line: s.topReelSender ? `${s.topReelSender.key} sent you the most (${fmtInt(s.topReelSender.value)})` : "" });
  if (s.myReplyMedianMs != null) cards.push({ type: "hero", kicker: k, title: "You usually reply in", big: fmtGap(s.myReplyMedianMs), unit: "", line: "" });
  if (s.topEmojis.length >= 3) cards.push({ type: "emoji", kicker: k, title: "Emojis you sent", items: s.topEmojis });
  const peak = s.hours.indexOf(Math.max(...s.hours));
  cards.push({ type: "clock", kicker: k, title: "When you DM", hours: s.hours, line: `Busiest around ${fmtHour(peak)} · ${fmtInt(s.late)} messages after midnight` });
  return cards;
}

/** Card specs for one source's stats. */
export function cardsFor(source, stats, title) {
  if (source === "whatsapp") return whatsappCards(stats, title);
  if (source === "spotify") return spotifyCards(stats);
  if (source === "netflix") return netflixCards(stats);
  if (source === "youtube") return youtubeCards(stats);
  if (source === "instagram") return instagramCards(stats);
  return [];
}

// ---------- rendering ----------

function fit(ctx, text, maxWidth, size, minSize, weight, family) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > minSize && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

// Wrap text into at most `lines` lines, shrinking the font if needed.
function wrap(ctx, text, maxWidth, size, minSize, weight, family, lines) {
  for (let s = size; s >= minSize; s -= 4) {
    ctx.font = `${weight} ${s}px ${family}`;
    const out = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(tryLine).width <= maxWidth) line = tryLine;
      else {
        if (line) out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
    if (out.length <= lines && out.every((l) => ctx.measureText(l).width <= maxWidth)) return { size: s, lines: out };
  }
  ctx.font = `${weight} ${minSize}px ${family}`;
  return { size: minSize, lines: [ellipsize(ctx, text, maxWidth)] };
}

const M = 90; // margin

function frame(ctx, spec) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = ACCENT;
  ctx.beginPath();
  ctx.arc(M + 9, M + 2, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = MUTED;
  ctx.font = `600 30px ${BODY}`;
  ctx.fillText(spec.kicker, M + 32, M + 12);
  ctx.fillStyle = INK;
  const t = wrap(ctx, spec.title, W - 2 * M, 76, 48, 700, DISPLAY, 2);
  t.lines.forEach((l, i) => ctx.fillText(l, M, M + 130 + i * t.size * 1.08));
  // footer
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(M, H - M - 46);
  ctx.lineTo(W - M, H - M - 46);
  ctx.stroke();
  ctx.font = `700 28px ${DISPLAY}`;
  ctx.fillStyle = INK;
  ctx.fillText("yearback", M, H - M);
  ctx.font = `500 26px ${BODY}`;
  ctx.fillStyle = MUTED;
  ctx.textAlign = "right";
  ctx.fillText(`${SITE} · nothing uploaded`, W - M, H - M);
  ctx.textAlign = "left";
  return M + 130 + t.lines.length * t.size * 1.08;
}

function drawHero(ctx, spec, top) {
  const mid = top + (H - M - 60 - top) / 2;
  ctx.fillStyle = ACCENT;
  if (spec.bigText) {
    const w = wrap(ctx, spec.big, W - 2 * M, 120, 56, 800, DISPLAY, 3);
    const h = w.lines.length * w.size * 1.05;
    w.lines.forEach((l, i) => ctx.fillText(l, M, mid - h / 2 + (i + 0.8) * w.size * 1.05));
    let y = mid + h / 2 + 30;
    if (spec.unit) {
      ctx.fillStyle = INK;
      const u = wrap(ctx, spec.unit, W - 2 * M, 48, 32, 650, BODY, 2);
      u.lines.forEach((l) => {
        y += u.size * 1.2;
        ctx.fillText(l, M, y);
      });
    }
    if (spec.line) {
      ctx.fillStyle = MUTED;
      ctx.font = `500 36px ${BODY}`;
      ctx.fillText(ellipsize(ctx, spec.line, W - 2 * M), M, y + 64);
    }
    return;
  }
  const size = fit(ctx, spec.big, W - 2 * M, 300, 120, 800, DISPLAY);
  const base = mid + size * 0.2;
  ctx.fillText(spec.big, M - size * 0.04, base);
  ctx.fillStyle = INK;
  ctx.font = `650 54px ${BODY}`;
  if (spec.unit) ctx.fillText(ellipsize(ctx, spec.unit, W - 2 * M), M, base + size * 0.12 + 74);
  if (spec.line) {
    ctx.fillStyle = MUTED;
    ctx.font = `500 36px ${BODY}`;
    ctx.fillText(ellipsize(ctx, spec.line, W - 2 * M), M, base + size * 0.12 + (spec.unit ? 144 : 74));
  }
}

function drawBars(ctx, rows, top, opts = {}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  const min = Math.min(...rows.map((r) => r.value));
  const rowH = opts.rowH || 150;
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    const best = opts.lowerIsBetter ? r.value === min : r.value === max;
    ctx.fillStyle = INK;
    ctx.font = `650 ${opts.labelSize || 42}px ${BODY}`;
    const label = opts.rank ? `${i + 1}  ${r.label}` : r.label;
    ctx.fillText(ellipsize(ctx, label, W - 2 * M - 220), M, y + 46);
    ctx.textAlign = "right";
    ctx.font = `700 ${opts.labelSize || 42}px ${DISPLAY}`;
    ctx.fillText(r.display, W - M, y + 46);
    ctx.textAlign = "left";
    const frac = opts.lowerIsBetter ? (min / r.value || 0) : r.value / max;
    ctx.fillStyle = LINE;
    roundRect(ctx, M, y + 70, W - 2 * M, 22, 11);
    ctx.fillStyle = best ? ACCENT : "#b9b4a8";
    roundRect(ctx, M, y + 70, Math.max(22, (W - 2 * M) * frac), 22, 11);
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function drawClock(ctx, spec, top) {
  const base = H - M - 230;
  const height = base - top - 80;
  const max = Math.max(...spec.hours, 1);
  const peak = spec.hours.indexOf(max);
  const gap = 8;
  const bw = (W - 2 * M - gap * 23) / 24;
  spec.hours.forEach((v, h) => {
    const bh = Math.max(4, (v / max) * height);
    ctx.fillStyle = h === peak ? ACCENT : h < 5 ? "#8a857a" : "#c9c4b8";
    roundRect(ctx, M + h * (bw + gap), base - bh, bw, bh, 6);
  });
  ctx.fillStyle = MUTED;
  ctx.font = `500 26px ${BODY}`;
  [0, 6, 12, 18].forEach((h) => ctx.fillText(fmtHour(h), M + h * (bw + gap), base + 40));
  ctx.textAlign = "right";
  ctx.fillText("11 PM", W - M, base + 40);
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.font = `600 38px ${BODY}`;
  ctx.fillText(ellipsize(ctx, spec.line, W - 2 * M), M, base + 120);
}

function drawEmoji(ctx, spec, top) {
  const items = spec.items.slice(0, 5);
  const max = items[0].value;
  const startY = top + 70;
  items.forEach((e, i) => {
    const y = startY + i * 150;
    ctx.font = `${i === 0 ? 110 : 84}px ${EMOJI_FONT}`;
    ctx.fillStyle = INK;
    ctx.fillText(e.key, M, y + 90);
    ctx.font = `700 46px ${DISPLAY}`;
    ctx.textAlign = "right";
    ctx.fillText(fmtInt(e.value), W - M, y + 74);
    ctx.textAlign = "left";
    ctx.fillStyle = LINE;
    roundRect(ctx, M + 170, y + 52, W - 2 * M - 170 - 170, 18, 9);
    ctx.fillStyle = i === 0 ? ACCENT : "#b9b4a8";
    roundRect(ctx, M + 170, y + 52, Math.max(18, (W - 2 * M - 340) * (e.value / max)), 18, 9);
  });
}

/** Draw a card spec onto a new canvas. */
export function renderCard(spec) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const top = frame(ctx, spec) + 40;
  if (spec.type === "hero") drawHero(ctx, spec, top);
  else if (spec.type === "list") drawBars(ctx, spec.rows, top + 20, { rank: true, rowH: Math.min(150, (H - M - 120 - top) / Math.max(1, spec.rows.length)) });
  else if (spec.type === "versus") {
    drawBars(ctx, spec.rows, top + 60, { rowH: 190, labelSize: 52, lowerIsBetter: spec.lowerIsBetter });
    ctx.fillStyle = INK;
    ctx.font = `600 40px ${BODY}`;
    const l = wrap(ctx, spec.line, W - 2 * M, 44, 32, 600, BODY, 2);
    l.lines.forEach((line, i) => ctx.fillText(line, M, top + 520 + i * l.size * 1.25));
  } else if (spec.type === "clock") drawClock(ctx, spec, top);
  else if (spec.type === "emoji") drawEmoji(ctx, spec, top);
  return c;
}
