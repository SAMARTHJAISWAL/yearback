// Netflix viewing history: the per-profile "Download all" CSV (Title, Date) and the full
// "Download your personal information" ViewingActivity.csv (Start Time in UTC, Duration, …).

import { parseCSVObjects } from "./csv.js";
import { bump, top, dayKey, monthKey, hourHistogram, yearsOf, isLateNight } from "./util.js";

const EPISODIC = /^(season|series|part|volume|vol\.|chapter|episode|limited series|collection|book|miniseries|temporada|staffel|saison)\b/i;

/** Split "Show: Season 2: Episode" into show + episode; movies stay whole. */
export function splitTitle(title) {
  const parts = title.split(": ");
  if (parts.length >= 3 || (parts.length === 2 && EPISODIC.test(parts[1]))) {
    return { show: parts[0].trim(), episode: parts.slice(1).join(": ").trim(), isEpisode: true };
  }
  return { show: title.trim(), episode: null, isEpisode: false };
}

const hms = (s) => {
  const m = /^(\d+):(\d{2}):(\d{2})$/.exec(s || "");
  return m ? (+m[1] * 3600 + +m[2] * 60 + +m[3]) * 1000 : 0;
};

// Simple export dates are numeric in the account's locale ("12/3/26" or "03/12/2026").
// An impossible month settles the order; otherwise pick the one that keeps the list in order
// (Netflix lists newest first).
function simpleDates(rows) {
  const parts = rows.map((r) => (r.Date || "").split(/[./-]/).map(Number));
  const make = (p, order) => {
    let y, m, d;
    if (order === "ymd") [y, m, d] = p;
    else if (order === "mdy") [m, d, y] = p;
    else [d, m, y] = p;
    if (y < 100) y += 2000;
    return new Date(y, m - 1, d, 12);
  };
  let order;
  if (parts.some((p) => p[0] > 31)) order = "ymd";
  else if (parts.some((p) => p[0] > 12)) order = "dmy";
  else if (parts.some((p) => p[1] > 12)) order = "mdy";
  else {
    const outOfOrder = (o) => {
      let n = 0;
      for (let i = 1; i < parts.length; i++) if (make(parts[i - 1], o) < make(parts[i], o)) n++;
      return n;
    };
    order = outOfOrder("mdy") <= outOfOrder("dmy") ? "mdy" : "dmy";
  }
  return parts.map((p) => make(p, order));
}

/** Is this CSV text a Netflix viewing history? */
export function isNetflixCSV(text) {
  const head = text.slice(0, 300).replace(/^\ufeff/, "");
  return /^"?Title"?,"?Date"?/m.test(head) || /Profile Name.*Start Time.*Duration.*Title/.test(head);
}

/**
 * @returns {{full: boolean, profiles: string[], views: {t: Date, ms: number, title: string, show: string, isEpisode: boolean, profile: string|null, timed: boolean}[]}}
 */
export function parseNetflix(text) {
  const rows = parseCSVObjects(text);
  if (!rows.length) throw new Error("This Netflix file is empty.");
  const full = "Start Time" in rows[0];
  let views;
  if (full) {
    views = rows
      .filter((r) => !r["Supplemental Video Type"] && r.Title)
      .map((r) => {
        const { show, isEpisode } = splitTitle(r.Title);
        return { t: new Date(`${r["Start Time"].replace(" ", "T")}Z`), ms: hms(r.Duration), title: r.Title, show, isEpisode, profile: r["Profile Name"] || null, timed: true };
      });
  } else {
    const dates = simpleDates(rows);
    views = rows.map((r, i) => {
      const { show, isEpisode } = splitTitle(r.Title);
      return { t: dates[i], ms: 0, title: r.Title, show, isEpisode, profile: null, timed: false };
    });
  }
  views = views.filter((v) => !Number.isNaN(v.t.getTime())).sort((a, b) => a.t - b.t);
  const profiles = [...new Set(views.map((v) => v.profile).filter(Boolean))];
  return { full, profiles, views };
}

export const netflixYears = (d) => yearsOf(d.views.map((v) => v.t));

/** Stats for a year (or all time), optionally one profile. */
export function netflixStats(data, year = null, profile = null) {
  const views = data.views.filter((v) => (year === null || v.t.getFullYear() === year) && (!profile || v.profile === profile));
  const showCount = new Map();
  const showMs = new Map();
  const dayEpisodes = new Map();
  const months = new Map();
  const titles = new Set();
  let ms = 0;
  let late = 0;
  let movies = 0;
  for (const v of views) {
    ms += v.ms;
    titles.add(v.title);
    bump(months, monthKey(v.t));
    if (v.isEpisode) {
      bump(showCount, v.show);
      bump(showMs, v.show, v.ms);
      bump(dayEpisodes, `${dayKey(v.t)}|${v.show}`);
    } else movies++;
    if (v.timed && isLateNight(v.t)) late++;
  }
  const binge = top(dayEpisodes, 1)[0];
  return {
    year,
    full: data.full,
    views: views.length,
    titles: titles.size,
    hoursMs: ms,
    movies,
    shows: showCount.size,
    topShows: top(data.full ? showMs : showCount, 5).map((x) => ({ ...x, episodes: showCount.get(x.key) || 0 })),
    binge: binge ? { day: binge.key.split("|")[0], show: binge.key.split("|")[1], episodes: binge.value } : null,
    busiestMonth: top(months, 1)[0] || null,
    hours: data.full ? hourHistogram(views.map((v) => v.t)) : null,
    late,
    first: views[0] ? { title: views[0].title, t: views[0].t } : null,
  };
}
