// Spotify "Download your data": account data (StreamingHistory_music_N.json) and extended
// streaming history (Streaming_History_Audio_*.json). Timestamps are UTC; stats use local time.

import { bump, top, dayKey, monthKey, hourHistogram, yearsOf, isLateNight } from "./util.js";

const utc = (s) => new Date(s.includes("T") ? s : `${s.replace(" ", "T")}${s.length <= 16 ? ":00" : ""}Z`);

/** Is this parsed JSON a Spotify streaming history file? */
export function isSpotifyJSON(json) {
  if (!Array.isArray(json) || !json.length) return false;
  const r = json[0];
  return ("endTime" in r && ("msPlayed" in r)) || ("ts" in r && "ms_played" in r);
}

/**
 * Normalise one or more history files into plays.
 * @returns {{extended: boolean, plays: {t: Date, ms: number, track: string|null, artist: string|null, show: string|null, episode: string|null, skipped: boolean|null}[]}}
 */
export function parseSpotify(jsons) {
  const plays = [];
  let extended = false;
  for (const arr of jsons) {
    for (const r of arr) {
      if ("ts" in r) {
        extended = true;
        plays.push({
          t: new Date(r.ts),
          ms: r.ms_played || 0,
          track: r.master_metadata_track_name || null,
          artist: r.master_metadata_album_artist_name || null,
          show: r.episode_show_name || null,
          episode: r.episode_name || null,
          skipped: r.skipped === true || r.reason_end === "fwdbtn",
        });
      } else {
        plays.push({
          t: utc(r.endTime),
          ms: r.msPlayed || 0,
          track: r.trackName || null,
          artist: r.artistName || null,
          show: r.podcastName || null,
          episode: r.episodeName || null,
          skipped: null,
        });
      }
    }
  }
  // Extended history already contains everything; drop account-data duplicates if both were given.
  const kept = extended ? plays.filter((p) => p.skipped !== null) : plays;
  kept.sort((a, b) => a.t - b.t);
  if (!kept.length) throw new Error("No plays found in these Spotify files.");
  return { extended, plays: kept };
}

export const spotifyYears = (d) => yearsOf(d.plays.map((p) => p.t));

/** Stats for a year (or all time). Music and podcasts are counted separately. */
export function spotifyStats(data, year = null) {
  const plays = data.plays.filter((p) => (year === null || p.t.getFullYear() === year) && p.ms > 0);
  const music = plays.filter((p) => p.track && p.artist);
  const pods = plays.filter((p) => p.show);
  const artistMs = new Map();
  const trackPlays = new Map();
  const trackMs = new Map();
  const skips = new Map();
  const dayMs = new Map();
  const monthArtist = new Map();
  const showMs = new Map();
  let musicMs = 0;
  let lateMs = 0;
  for (const p of music) {
    musicMs += p.ms;
    bump(artistMs, p.artist, p.ms);
    const key = `${p.track} — ${p.artist}`;
    if (p.ms >= 30000) bump(trackPlays, key);
    bump(trackMs, key, p.ms);
    if (p.skipped || p.ms < 30000) bump(skips, key);
    bump(dayMs, dayKey(p.t), p.ms);
    const mk = monthKey(p.t);
    if (!monthArtist.has(mk)) monthArtist.set(mk, new Map());
    bump(monthArtist.get(mk), p.artist, p.ms);
    if (isLateNight(p.t)) lateMs += p.ms;
  }
  for (const p of pods) bump(showMs, p.show, p.ms);
  const artistsPerMonth = [...monthArtist.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, m]) => ({ month, artist: top(m, 1)[0]?.key }));
  const mostSkipped = top(skips, 1)[0] || null;
  return {
    year,
    extended: data.extended,
    musicMs,
    podcastMs: pods.reduce((s, p) => s + p.ms, 0),
    plays: music.length,
    artists: artistMs.size,
    tracks: trackMs.size,
    topArtists: top(artistMs, 5),
    topTracks: top(trackPlays, 5),
    topShows: top(showMs, 3),
    mostSkipped: mostSkipped && mostSkipped.value >= 3 ? mostSkipped : null,
    busiestDay: top(dayMs, 1)[0] || null,
    hours: hourHistogram(music.map((p) => p.t)),
    lateShare: musicMs ? lateMs / musicMs : 0,
    artistsPerMonth,
    first: music[0] ? { track: music[0].track, artist: music[0].artist, t: music[0].t } : null,
  };
}
