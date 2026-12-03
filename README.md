# yearback

[![CI](https://github.com/SAMARTHJAISWAL/yearback/actions/workflows/ci.yml/badge.svg)](https://github.com/SAMARTHJAISWAL/yearback/actions/workflows/ci.yml)
[![Open yearback](https://img.shields.io/badge/open-yearback.vercel.app-ff5b35)](https://yearback.vercel.app/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Open yearback →](https://yearback.vercel.app/)** **Your year, back.** Drop an export from WhatsApp, Spotify, Netflix, YouTube or Instagram and get year-in-review cards you can share. Everything is worked out in your browser. Nothing is uploaded.

![yearback: a "Who texts first?" card, a top artists card and a message count card](web/og.png)

## What you get

| Source | Export | Cards |
|---|---|---|
| **WhatsApp** (any chat or group) | Export chat, instant | messages and streak · who texts first · who replies faster · who laughs more · when you talk · top emojis · busiest day · top words (groups: top talkers, who starts the chat) |
| **Spotify** | Account data or extended streaming history | minutes listened · top artists · top songs · when you listen · the song you kept skipping · podcasts · first song of the year |
| **Netflix** | Viewing activity CSV (instant) or the full personal-information download | hours or titles · top shows · biggest binge · when you watch · your Netflix month |
| **YouTube** | Google Takeout watch history (JSON or English HTML) | videos watched · top channels · when you watch · longest rabbit hole · most rewatched · YouTube Music artists |
| **Instagram** | Download your information (JSON, messages) | DMs sent and received · who you DM most · reels in your DMs · your reply speed · emojis you sent · when you DM |

Every source has a year picker, including "All time". Cards are 1080 × 1350 PNGs, shareable from a phone or saved in one zip.

## Private by construction

- A static page: no server code, no accounts, no analytics.
- Its Content-Security-Policy sets `connect-src 'none'`, so the page cannot make network requests at all.
- Zips are read in place: only the central directory and the files that matter are opened, so a multi-gigabyte Takeout or Instagram export works without loading it all into memory.

## Formats handled

- **WhatsApp**: Android (`03/12/2026, 10:15 pm - Name: …`) and iPhone (`[03/12/26, 10:15:42 PM] Name: …`), day-first, month-first and year-first dates, 12- and 24-hour clocks, the invisible characters iPhone adds, media, voice notes, deleted and edited messages, multi-line messages. When dates are ambiguous, the order that keeps the chat chronological wins.
- **Spotify**: `StreamingHistory_music_N.json` / `StreamingHistory_podcast_N.json` and `Streaming_History_Audio_*.json`. Timestamps are UTC and shown in local time. Plays under 30 seconds don't count as plays.
- **Netflix**: `NetflixViewingHistory.csv` (`Title,Date`, any date order) and `ViewingActivity.csv` (durations, profiles; trailers skipped).
- **YouTube**: `watch-history.json` and the English `watch-history.html`; ads are skipped.
- **Instagram**: `messages/inbox/*/message_N.json`, with the export's broken UTF-8 repaired.

## Develop

```bash
npm test             # parsers, zip reader, stats (node:test)
npm run build        # assembles _site/
python3 -m http.server 5196 --directory _site
```

Browser test in headless Chrome (needs [uv](https://docs.astral.sh/uv/) and Google Chrome). It loads the sample, drops real-format exports, switches years and downloads every card:

```bash
cd scripts/e2e && uv run --with playwright python e2e.py ../../_site
```

```
src/zip.js        zip reader on Blob slices + DecompressionStream (ZIP64 aware)
src/whatsapp.js   chat parser and stats       src/spotify.js    plays and stats
src/netflix.js    both CSV kinds              src/youtube.js    JSON + HTML history
src/instagram.js  DM threads, mojibake fix    src/load.js       routes dropped files and zips
web/cards.js      card specs + canvas renderer
web/sample.js     made-up exports for "Try a sample"
```

## Not affiliated

yearback isn't connected to WhatsApp, Meta, Spotify, Netflix or Google. The names are used only to say which exports it reads.

## License

MIT. Headings use [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) (SIL Open Font License), self-hosted.
