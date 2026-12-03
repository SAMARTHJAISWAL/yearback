import { test } from "node:test";
import assert from "node:assert/strict";
import { isZip, listZip, readText } from "../src/zip.js";
import { parseCSV } from "../src/csv.js";
import { parseSpotify, spotifyStats, isSpotifyJSON } from "../src/spotify.js";
import { parseNetflix, netflixStats, splitTitle, isNetflixCSV } from "../src/netflix.js";
import { parseYouTubeJSON, parseYouTubeHTML, youtubeStats } from "../src/youtube.js";
import { parseInstagram, instagramStats, fixText } from "../src/instagram.js";
import { loadFiles } from "../src/load.js";
import { longestStreak, emojis, emojiBase, words, fmtDuration } from "../src/util.js";
import { makeZip, file } from "./helpers.js";

test("zip reader lists and inflates entries", async () => {
  const z = new Blob([makeZip({ "a/hello.txt": "hello world", "b.json": "[1,2]" })]);
  assert.equal(await isZip(z), true);
  assert.equal(await isZip(new Blob(["nope"])), false);
  const entries = await listZip(z);
  assert.deepEqual(entries.map((e) => e.name), ["a/hello.txt", "b.json"]);
  assert.equal(await readText(z, entries[0]), "hello world");
});

test("csv handles quotes, commas and newlines", () => {
  assert.deepEqual(parseCSV('Title,Date\n"Show: Season 1: ""Pilot"", part 2","1/2/26"\r\nX,3/4/26\n'), [
    ["Title", "Date"],
    ['Show: Season 1: "Pilot", part 2', "1/2/26"],
    ["X", "3/4/26"],
  ]);
});

test("util: streaks, emoji, words, durations", () => {
  assert.equal(longestStreak(["2026-01-30", "2026-01-31", "2026-02-01", "2026-02-03"]).length, 3);
  assert.deepEqual(emojis("ok 👍🏽 and 👨\u200d👩\u200d👧 🇮🇳 done"), ["👍🏽", "👨\u200d👩\u200d👧", "🇮🇳"]);
  assert.equal(emojiBase("👍🏽"), "👍");
  assert.deepEqual(words("Haha the PIZZA was great, hahaha yaar pizza!"), ["pizza", "was", "great", "pizza"].filter((w) => w !== "was"));
  assert.equal(fmtDuration(90 * 60000), "1 h 30 min");
});

test("spotify account data and extended history", () => {
  const account = [
    { endTime: "2026-01-01 23:30", artistName: "A", trackName: "One", msPlayed: 200000 },
    { endTime: "2026-01-02 02:00", artistName: "A", trackName: "One", msPlayed: 200000 },
    { endTime: "2026-01-02 10:00", artistName: "B", trackName: "Two", msPlayed: 10000 },
  ];
  assert.ok(isSpotifyJSON(account));
  const d = parseSpotify([account]);
  const s = spotifyStats(d, 2026);
  assert.equal(s.topArtists[0].key, "A");
  assert.equal(s.musicMs, 410000);
  assert.equal(s.topTracks[0].key, "One — A");
  assert.equal(s.topTracks[0].value, 2);
  const ext = [{ ts: "2026-03-01T10:00:00Z", ms_played: 60000, master_metadata_track_name: "Three", master_metadata_album_artist_name: "C", skipped: false, reason_end: "trackdone" }];
  const e = parseSpotify([account, ext]);
  assert.equal(e.extended, true);
  assert.equal(e.plays.length, 1, "account data dropped when extended is present");
});

test("netflix simple and full exports", () => {
  assert.deepEqual(splitTitle("Dark: Season 2: Lost and Found"), { show: "Dark", episode: "Season 2: Lost and Found", isEpisode: true });
  assert.equal(splitTitle("Mission: Impossible").isEpisode, false);
  const simple = 'Title,Date\n"Dark: Season 1: Secrets","12/20/26"\n"Dark: Season 1: Lies","12/20/26"\n"Dark: Season 1: Past and Present","12/20/26"\n"Inception","11/2/26"\n';
  assert.ok(isNetflixCSV(simple));
  const s = netflixStats(parseNetflix(simple), 2026);
  assert.equal(s.views, 4);
  assert.equal(s.movies, 1);
  assert.equal(s.topShows[0].key, "Dark");
  assert.equal(s.binge.episodes, 3);
  assert.equal(s.binge.day, "2026-12-20");
  const full = "Profile Name,Start Time,Duration,Attributes,Title,Supplemental Video Type,Device Type,Bookmark,Latest Bookmark,Country\n" +
    "Asha,2026-05-01 20:00:00,00:45:00,,Dark: Season 1: Secrets,,TV,00:45:00,00:45:00,IN (India)\n" +
    "Asha,2026-05-01 21:00:00,00:01:00,,Dark: Season 2 (Trailer),TRAILER,TV,00:01:00,00:01:00,IN (India)\n" +
    "Ravi,2026-05-02 20:00:00,02:00:00,,Inception,,TV,02:00:00,02:00:00,IN (India)\n";
  const f = parseNetflix(full);
  assert.deepEqual(f.profiles, ["Asha", "Ravi"]);
  assert.equal(f.views.length, 2, "trailers dropped");
  assert.equal(netflixStats(f, 2026, "Asha").hoursMs, 45 * 60000);
  assert.equal(netflixStats(f, 2026).hoursMs, 165 * 60000);
});

test("youtube json and html, ads skipped", () => {
  const json = [
    { header: "YouTube", title: "Watched Cat video", titleUrl: "https://www.youtube.com/watch?v=abc123", subtitles: [{ name: "Cats" }], time: "2026-02-01T01:00:00Z" },
    { header: "YouTube", title: "Watched Cat video", titleUrl: "https://www.youtube.com/watch?v=abc123", subtitles: [{ name: "Cats" }], time: "2026-02-01T01:10:00Z" },
    { header: "YouTube", title: "Watched Ad", titleUrl: "https://www.youtube.com/watch?v=ad", time: "2026-02-01T01:05:00Z", details: [{ name: "From Google Ads" }] },
    { header: "YouTube Music", title: "Watched Song", titleUrl: "https://music.youtube.com/watch?v=s1", subtitles: [{ name: "Singer - Topic" }], time: "2026-02-02T10:00:00Z" },
  ];
  const s = youtubeStats(parseYouTubeJSON(json), 2026);
  assert.equal(s.videos, 2);
  assert.equal(s.topChannels[0].key, "Cats");
  assert.equal(s.mostRewatched.times, 2);
  assert.equal(s.longestSession.count, 2);
  assert.equal(s.musicPlays, 1);
  assert.equal(s.topMusicArtists[0].key, "Singer");
  const html = `<div class="outer-cell mdl-cell"><div class="header-cell"><p class="mdl-typography--title">YouTube<br></p></div><div class="content-cell mdl-cell">Watched&nbsp;<a href="https://www.youtube.com/watch?v=xyz789">Rain &amp; Sleep</a><br><a href="https://www.youtube.com/channel/1">Calm</a><br>Nov 30, 2026, 10:10:12 PM IST<br></div></div>`;
  const h = parseYouTubeHTML(html);
  assert.equal(h.watches[0].title, "Rain & Sleep");
  assert.equal(h.watches[0].channel, "Calm");
  assert.equal(h.watches[0].t.getHours(), 22);
});

test("instagram mojibake repair and owner detection", () => {
  assert.equal(fixText("itâ\u0080\u0099s ð\u009f\u0098\u0082"), "it’s 😂");
  const t1 = { participants: [{ name: "Ravi" }, { name: "Me" }], messages: [
    { sender_name: "Ravi", timestamp_ms: Date.UTC(2026, 0, 1, 10), share: { link: "https://www.instagram.com/reel/abc/" } },
    { sender_name: "Me", timestamp_ms: Date.UTC(2026, 0, 1, 10, 5), content: "lol ð\u009f\u0098\u0082" },
  ], title: "Ravi", thread_path: "inbox/ravi_1" };
  const t2 = { participants: [{ name: "Neha" }, { name: "Me" }], messages: [
    { sender_name: "Neha", timestamp_ms: Date.UTC(2026, 0, 2, 10), content: "hi" },
  ], title: "Neha", thread_path: "inbox/neha_2" };
  const d = parseInstagram([{ path: "a/inbox/ravi_1/message_1.json", json: t1 }, { path: "a/inbox/neha_2/message_1.json", json: t2 }]);
  assert.equal(d.me, "Me");
  const s = instagramStats(d, 2026);
  assert.equal(s.sent, 1);
  assert.equal(s.received, 2);
  assert.equal(s.topPeople[0].key, "Ravi");
  assert.equal(s.topReelSender.key, "Ravi");
  assert.equal(s.myReplyMedianMs, 5 * 60000);
  assert.equal(s.topEmojis[0].key, "😂");
});

test("loadFiles recognises zips and loose files", async () => {
  const chat = "03/12/2026, 10:15 pm - Asha: hi\n03/12/2026, 10:16 pm - Rahul: hello";
  const zip = makeZip({
    "WhatsApp Chat with Rahul.txt": chat,
    "media/photo.jpg": new Uint8Array([1, 2, 3]),
  });
  const takeout = makeZip({
    "Takeout/YouTube and YouTube Music/history/watch-history.json": JSON.stringify([
      { header: "YouTube", title: "Watched X", titleUrl: "https://www.youtube.com/watch?v=x1", time: "2026-01-01T00:00:00Z" },
    ]),
    "Takeout/Drive/huge.bin": new Uint8Array(10),
  });
  const res = await loadFiles([
    file("WhatsApp Chat - Rahul.zip", zip),
    file("takeout-2026.zip", takeout),
    file("NetflixViewingHistory.csv", 'Title,Date\n"Inception","11/2/26"\n'),
    file("StreamingHistory_music_0.json", JSON.stringify([{ endTime: "2026-01-01 10:00", artistName: "A", trackName: "T", msPlayed: 100000 }])),
    file("notes.txt", "shopping list"),
  ]);
  assert.deepEqual(res.sources.map((s) => s.source).sort(), ["netflix", "spotify", "whatsapp", "youtube"]);
  assert.equal(res.sources.find((s) => s.source === "whatsapp").title, "Rahul");
  assert.deepEqual(res.skipped, ["notes.txt"]);
});

test("instagram skips reactions; whatsapp reads localised media placeholders", async () => {
  const { parseWhatsApp } = await import("../src/whatsapp.js");
  const chat = parseWhatsApp("01/02/2026, 09:00 - A: hallo\n01/02/2026, 09:01 - B: <Medien ausgeschlossen>");
  assert.equal(chat.messages[1].kind, "media");
  const th = { participants: [{ name: "Ravi" }, { name: "Me" }], thread_path: "inbox/r", messages: [
    { sender_name: "Ravi", timestamp_ms: Date.UTC(2026, 0, 1), content: "Liked a message" },
    { sender_name: "Ravi", timestamp_ms: Date.UTC(2026, 0, 1, 1), content: "hi" },
  ] };
  assert.equal(parseInstagram([{ path: "x", json: th }]).threads[0].messages.length, 1);
});
