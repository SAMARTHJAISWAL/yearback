import { loadFiles } from "./load.js";
import { whatsappStats } from "./whatsapp.js";
import { spotifyStats } from "./spotify.js";
import { netflixStats } from "./netflix.js";
import { youtubeStats } from "./youtube.js";
import { instagramStats } from "./instagram.js";
import { cardsFor, renderCard } from "./cards.js";
import { sampleFiles } from "./sample.js";
import { zipFiles } from "./zipwrite.js";

const $ = (s, r = document) => r.querySelector(s);

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}

const store = {
  get: (k) => {
    try {
      return localStorage.getItem(`yearback:${k}`);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(`yearback:${k}`, v);
    } catch {
      /* private mode */
    }
  },
};

const LABEL = { whatsapp: "WhatsApp", spotify: "Spotify", netflix: "Netflix", youtube: "YouTube", instagram: "Instagram" };
const STATS = {
  whatsapp: (s) => whatsappStats(s.data, s.year),
  spotify: (s) => spotifyStats(s.data, s.year),
  netflix: (s) => netflixStats(s.data, s.year, s.profile || null),
  youtube: (s) => youtubeStats(s.data, s.year),
  instagram: (s) => instagramStats(s.data, s.year),
};

const THIS_YEAR = new Date().getFullYear();
let sources = [];
let nextId = 1;
const urls = new Set();

// ---------- how-to guides ----------

const GUIDES = [
  {
    name: "WhatsApp", when: "Instant", now: true,
    steps: [
      "Open the chat (one person or a group).",
      "Android: ⋮ More options → More → Export chat. iPhone: tap the name → Export chat. WhatsApp Web: ⋮ → Export chat.",
      "Choose Without media (on Web, All messages), then save the file or send it to yourself.",
    ],
    file: "Drop the .txt or the .zip, as it is.",
  },
  {
    name: "Netflix", when: "Instant", now: true,
    steps: [
      "On netflix.com, go to Account → Profiles and pick your profile (or open netflix.com/viewingactivity).",
      "Open Viewing activity.",
      "Choose Download all at the bottom.",
    ],
    file: "Drop the .csv. For hours watched, request Account → Download your personal information instead (minutes to a few days) and drop the zip.",
  },
  {
    name: "Spotify", when: "Usually days",
    steps: [
      "On spotify.com/account/privacy, scroll to Download your data.",
      "Tick Account data (last year, about 5 days) or Extended streaming history (everything, up to 30 days).",
      "Request it, confirm from Spotify's email, then download the zip from the second email.",
    ],
    file: "Drop the zip, or the StreamingHistory_music / Streaming_History_Audio .json files.",
  },
  {
    name: "YouTube", when: "Minutes to days",
    steps: [
      "On takeout.google.com, choose Deselect all, then tick YouTube and YouTube Music.",
      "Open Multiple formats and switch History from HTML to JSON. Optionally keep only history under All YouTube data included.",
      "Next step → Export once → .zip → Create export. The download link lasts about 7 days.",
    ],
    file: "Drop the Takeout zip or watch-history.json. The HTML version works too if your Google account is in English.",
  },
  {
    name: "Instagram", when: "Hours, up to 30 days",
    steps: [
      "Profile → ☰ → Accounts Center → Your information and permissions → Export your information → Create export.",
      "Export to device. Pick Messages, date range All time, format JSON, media quality Low.",
      "Start export. When it's ready you have four days to download it from the same screen.",
    ],
    file: "Drop the whole zip; yearback only opens your messages.",
  },
];

function renderGuides() {
  $("#guides").replaceChildren(
    ...GUIDES.map((g) =>
      el("article", { class: "guide" },
        el("h3", {}, g.name, el("span", { class: `when${g.now ? " now" : ""}` }, g.when)),
        el("ol", {}, g.steps.map((s) => el("li", {}, s))),
        el("p", { class: "file" }, g.file),
      ),
    ),
  );
}

// ---------- loading ----------

async function addFiles(files) {
  if (!files.length) return [];
  const status = $("#status");
  status.textContent = `Reading ${files.length} file${files.length === 1 ? "" : "s"}…`;
  try {
    const { sources: found, skipped } = await loadFiles([...files]);
    for (const s of found) {
      s.id = nextId++;
      s.year = s.years.includes(THIS_YEAR) ? THIS_YEAR : s.years[0] ?? null;
      s.profile = s.data.profiles?.length > 1 ? s.data.profiles[0] : null;
      sources.push(s);
    }
    const sk = $("#skipped");
    sk.replaceChildren(...skipped.map((x) => el("li", {}, `Skipped: ${x}`)));
    sk.hidden = !skipped.length;
    status.textContent = found.length
      ? `Found ${found.map((s) => LABEL[s.source]).join(", ")}.`
      : "Couldn't find any WhatsApp, Spotify, Netflix, YouTube or Instagram data in that. See Get your data below.";
    await renderResults();
    if (found.length) $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
    return found;
  } catch (e) {
    status.textContent = e.message || String(e);
    return [];
  }
}

// ---------- results ----------

function canvasBlob(c) {
  return new Promise((resolve) => c.toBlob(resolve, "image/png"));
}

const fileSlug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "card";

async function shareOrDownload(blob, name, text) {
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return;
    } catch (e) {
      if (e?.name === "AbortError") return;
    }
  }
  download(blob, name);
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function renderSource(s) {
  const stats = STATS[s.source](s);
  const specs = cardsFor(s.source, stats, s.title);
  const yearSel = el("select", { "aria-label": `Year for ${s.title}`, onchange: async (e) => {
    s.year = e.target.value === "all" ? null : +e.target.value;
    s.node.replaceWith(await renderSource(s));
  } },
    s.years.map((y) => el("option", { value: y, selected: s.year === y || null }, y)),
    el("option", { value: "all", selected: s.year === null || null }, "All time"),
  );
  const profileSel = s.data.profiles?.length > 1
    ? el("select", { "aria-label": "Netflix profile", onchange: async (e) => {
      s.profile = e.target.value || null;
      s.node.replaceWith(await renderSource(s));
    } },
      el("option", { value: "" }, "All profiles"),
      s.data.profiles.map((p) => el("option", { value: p, selected: s.profile === p || null }, p)),
    )
    : null;
  const grid = el("div", { class: "cards" });
  s.blobs = [];
  for (const [i, spec] of specs.entries()) {
    const canvas = renderCard(spec);
    const blob = await canvasBlob(canvas);
    const url = URL.createObjectURL(blob);
    urls.add(url);
    const name = `yearback-${fileSlug(s.title)}-${s.year ?? "all"}-${i + 1}.png`;
    s.blobs.push({ name, blob });
    const alt = [spec.title, spec.big, spec.unit, spec.line].filter(Boolean).join(" · ");
    grid.append(
      el("figure", { class: "card" },
        el("img", { src: url, alt, width: 1080, height: 1350, loading: "lazy" }),
        el("div", { class: "card-actions" },
          el("button", { class: "btn small", type: "button", onclick: () => shareOrDownload(blob, name, "My year, from yearback.vercel.app") }, navigator.canShare ? "Share" : "Save"),
          navigator.canShare ? el("button", { class: "btn small", type: "button", onclick: () => download(blob, name) }, "Save") : null,
        ),
      ),
    );
  }
  const node = el("section", { class: "source", "data-source": s.source },
    el("div", { class: "source-head" },
      el("h2", {}, s.source === "whatsapp" ? `Chat with ${s.title}` : s.title),
      el("span", { class: "label" }, LABEL[s.source]),
      el("span", { class: "spacer" }),
      profileSel,
      yearSel,
      el("button", { class: "btn small", type: "button", onclick: () => {
        sources = sources.filter((x) => x !== s);
        renderResults();
      } }, "Remove"),
    ),
    specs.length ? grid : el("p", { class: "empty" }, `Nothing from ${s.year ?? "any year"} in this file. Try another year.`),
  );
  s.node = node;
  return node;
}

async function renderResults() {
  for (const u of urls) URL.revokeObjectURL(u);
  urls.clear();
  const box = $("#results");
  if (!sources.length) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  // Make sure the card font is ready before drawing.
  try {
    await document.fonts.load('700 76px "Bricolage Grotesque"');
  } catch {
    /* fall back to system font */
  }
  const nodes = [];
  for (const s of sources) nodes.push(await renderSource(s));
  box.replaceChildren(
    ...nodes,
    el("div", { class: "all-actions" },
      el("button", { class: "btn primary", type: "button", onclick: async () => {
        const files = [];
        for (const s of sources) for (const b of s.blobs || []) files.push({ name: b.name, bytes: new Uint8Array(await b.blob.arrayBuffer()) });
        download(zipFiles(files), "yearback-cards.zip");
      } }, "Download all cards"),
      el("button", { class: "btn", type: "button", onclick: () => {
        sources = [];
        renderResults();
        $("#status").textContent = "Cleared. Nothing was stored.";
      } }, "Clear everything"),
    ),
  );
  box.hidden = false;
}

// ---------- page wiring ----------

const drop = $("#drop");
const input = $("#files");
$("#pick").addEventListener("click", (e) => {
  e.stopPropagation();
  input.click();
});
drop.addEventListener("click", () => input.click());
drop.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    input.click();
  }
});
input.addEventListener("change", () => {
  addFiles([...input.files]);
  input.value = "";
});
$("#sample").addEventListener("click", (e) => {
  e.stopPropagation();
  // Replace any earlier sample instead of stacking copies.
  sources = sources.filter((s) => !s.sample);
  addFiles(sampleFiles()).then((found) => {
    for (const s of found) s.sample = true;
  });
});
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
window.addEventListener("dragover", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  drop.classList.add("over");
});
window.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) drop.classList.remove("over");
});
window.addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  drop.classList.remove("over");
  addFiles([...e.dataTransfer.files]);
});

// light / dark
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const themeNow = () => document.documentElement.dataset.theme || (darkQuery.matches ? "dark" : "light");
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
};
function paintTheme() {
  const dark = themeNow() === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  const btn = $("#theme");
  btn.setAttribute("aria-label", label);
  btn.title = label;
  btn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dark ? ICONS.sun : ICONS.moon}</svg>`;
  $('meta[name="theme-color"]').content = dark ? "#121211" : "#f4f2ec";
}
$("#theme").addEventListener("click", () => {
  const next = themeNow() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  store.set("theme", next);
  paintTheme();
});
darkQuery.addEventListener("change", paintTheme);
paintTheme();
renderGuides();
