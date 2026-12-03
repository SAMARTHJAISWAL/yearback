// YouTube watch history from Google Takeout: watch-history.json (preferred) or the default
// watch-history.html (English dates). Ads ("From Google Ads") are left out.

import { bump, top, dayKey, hourHistogram, yearsOf, isLateNight } from "./util.js";

const WATCHED = /^(Watched|Visto|Vu|Gesehen|Assistiu|Guardato|Bekeken|Obejrzano|देखा)\s+/;

/** Is this parsed JSON a Takeout watch history? */
export function isYouTubeJSON(json) {
  return Array.isArray(json) && json.length > 0 && typeof json[0] === "object" && "time" in json[0] && "header" in json[0] && "title" in json[0];
}

/** Is this HTML a Takeout watch history? */
export const isYouTubeHTML = (text) => /content-cell/.test(text.slice(0, 200000)) && /youtube\.com\/watch/.test(text.slice(0, 400000));

const videoId = (url) => (url && /[?&]v=([\w-]{6,})/.exec(url)?.[1]) || null;

function entry({ header, title, url, channel, t }) {
  const name = title.replace(WATCHED, "").trim();
  const removed = !url || /^https?:\/\//.test(name);
  return { t, music: /music/i.test(header || ""), title: removed ? null : name, id: videoId(url), channel: channel || null };
}

/** @returns {{watches: {t: Date, music: boolean, title: string|null, id: string|null, channel: string|null}[]}} */
export function parseYouTubeJSON(json) {
  const watches = json
    .filter((r) => !(r.details || []).some((d) => /google ads/i.test(d.name || "")) && r.time)
    .map((r) => entry({ header: r.header, title: r.title || "", url: r.titleUrl, channel: r.subtitles?.[0]?.name, t: new Date(r.time) }))
    .filter((w) => !Number.isNaN(w.t.getTime()))
    .sort((a, b) => a.t - b.t);
  if (!watches.length) throw new Error("No videos found in this watch history.");
  return { watches };
}

const decodeEntities = (s) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");

/** Parse the HTML watch history (English Takeout dates like "Nov 30, 2026, 10:10:12 PM IST"). */
export function parseYouTubeHTML(html) {
  const watches = [];
  const cells = html.split(/<div class="outer-cell/).slice(1);
  for (const cell of cells) {
    if (/From Google Ads/.test(cell)) continue;
    const content = /content-cell[^>]*>([\s\S]*?)<\/div>/.exec(cell)?.[1];
    if (!content) continue;
    const header = /header-cell[^>]*>[\s\S]*?<p[^>]*>([^<]*)</.exec(cell)?.[1] || "YouTube";
    const links = [...content.matchAll(/<a href="([^"]+)">([^<]*)<\/a>/g)];
    const parts = content.split(/<br\s*\/?>/).map((x) => decodeEntities(x.replace(/<[^>]+>/g, "")).trim()).filter(Boolean);
    const dateText = parts[parts.length - 1] || "";
    const t = new Date(dateText.replace(/\u202f/g, " ").replace(/\s+[A-Z]{2,5}$/, ""));
    if (Number.isNaN(t.getTime())) continue;
    const titleLink = links[0];
    watches.push(entry({
      header,
      title: parts[0]?.startsWith("Watched") ? parts[0] : `Watched ${titleLink ? decodeEntities(titleLink[2]) : ""}`,
      url: titleLink?.[1],
      channel: links[1] ? decodeEntities(links[1][2]) : null,
      t,
    }));
  }
  watches.sort((a, b) => a.t - b.t);
  if (!watches.length) throw new Error("Couldn't read this watch history. In Google Takeout, choose JSON for YouTube history and try again.");
  return { watches };
}

export const youtubeYears = (d) => yearsOf(d.watches.map((w) => w.t));

const SESSION_GAP = 30 * 60_000;

/** Stats for a year (or all time). YouTube Music plays are counted on their own. */
export function youtubeStats(data, year = null) {
  const all = data.watches.filter((w) => year === null || w.t.getFullYear() === year);
  const vids = all.filter((w) => !w.music);
  const music = all.filter((w) => w.music);
  const channels = new Map();
  const rewatch = new Map();
  const titleOf = new Map();
  const days = new Map();
  const musicArtists = new Map();
  let late = 0;
  let session = { count: 0, start: null };
  let best = { count: 0, start: null };
  let prev = null;
  for (const w of vids) {
    if (w.channel) bump(channels, w.channel);
    if (w.id) {
      bump(rewatch, w.id);
      if (w.title) titleOf.set(w.id, w.title);
    }
    bump(days, dayKey(w.t));
    if (isLateNight(w.t)) late++;
    if (prev && w.t - prev.t < SESSION_GAP) session.count++;
    else session = { count: 1, start: w.t };
    if (session.count > best.count) best = { ...session };
    prev = w;
  }
  for (const w of music) if (w.channel) bump(musicArtists, w.channel.replace(/ - Topic$/, ""));
  const re = top(rewatch, 1)[0];
  return {
    year,
    videos: vids.length,
    channels: channels.size,
    topChannels: top(channels, 5),
    mostRewatched: re && re.value > 1 ? { title: titleOf.get(re.key) || "a removed video", times: re.value } : null,
    busiestDay: top(days, 1)[0] || null,
    hours: hourHistogram(vids.map((w) => w.t)),
    late,
    longestSession: best.count > 1 ? best : null,
    musicPlays: music.length,
    topMusicArtists: top(musicArtists, 3),
    first: vids[0] ? { title: vids[0].title || "a removed video", channel: vids[0].channel, t: vids[0].t } : null,
  };
}
