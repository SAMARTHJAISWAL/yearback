// Turn whatever the visitor drops (loose files or zips) into parsed data sources.

import { isZip, listZip, readText } from "./zip.js";
import { looksLikeWhatsApp, parseWhatsApp, whatsappYears } from "./whatsapp.js";
import { isSpotifyJSON, parseSpotify, spotifyYears } from "./spotify.js";
import { isNetflixCSV, parseNetflix, netflixYears } from "./netflix.js";
import { isYouTubeJSON, isYouTubeHTML, parseYouTubeJSON, parseYouTubeHTML, youtubeYears } from "./youtube.js";
import { isInstagramThread, parseInstagram, instagramYears } from "./instagram.js";

const base = (path) => path.split("/").pop();

// "WhatsApp Chat with Rahul.txt", "WhatsApp Chat - Rahul.zip" → "Rahul"
function chatName(fileName) {
  const m = /WhatsApp Chat (?:with|-)\s*(.+?)(?:\.txt|\.zip)?$/i.exec(fileName || "");
  return m ? m[1].trim() : null;
}

function safeJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * @param {File[]|Blob[]} files
 * @returns {Promise<{sources: {source: string, title: string, data: object, years: number[]}[], skipped: string[]}>}
 */
export async function loadFiles(files) {
  const chats = [];
  const spotify = [];
  const netflix = [];
  const youtube = [];
  const instagram = [];
  const skipped = [];

  const route = async (name, getText, outerName) => {
    const b = base(name);
    if (/\.txt$/i.test(b)) {
      const text = await getText();
      if (looksLikeWhatsApp(text)) chats.push({ name: chatName(b) || chatName(outerName), text });
      else skipped.push(b);
    } else if (/\.csv$/i.test(b)) {
      const text = await getText();
      if (isNetflixCSV(text)) netflix.push(text);
      else skipped.push(b);
    } else if (/\.html?$/i.test(b)) {
      const text = await getText();
      if (isYouTubeHTML(text)) youtube.push({ html: text });
      else skipped.push(b);
    } else if (/\.json$/i.test(b)) {
      if (/Streaming_History_Video/i.test(b)) return;
      const json = safeJSON(await getText());
      if (isSpotifyJSON(json)) spotify.push(json);
      else if (isYouTubeJSON(json)) youtube.push({ json });
      else if (isInstagramThread(json)) instagram.push({ path: name, json });
      else skipped.push(b);
    } else skipped.push(b);
  };

  for (const f of files) {
    const name = f.name || "file";
    if (await isZip(f)) {
      const entries = await listZip(f);
      // Only open the files that can matter; a Takeout or Instagram zip holds much more.
      const wanted = entries.filter((e) => {
        const b = base(e.name);
        if (b.startsWith(".") || e.name.includes("__MACOSX")) return false;
        return (
          /\.txt$/i.test(b) && (b === "_chat.txt" || /whatsapp/i.test(b) || /whatsapp/i.test(name)) ||
          /^(StreamingHistory|Streaming_History_Audio|endsong).*\.json$/i.test(b) ||
          /^(ViewingActivity|NetflixViewingHistory).*\.csv$/i.test(b) ||
          /^watch-history\.(json|html)$/i.test(b) ||
          // Takeout translates folder and file names (e.g. "YouTube und YouTube Music/Verlauf/");
          // the content check in route() decides.
          (/youtube/i.test(e.name) && /(histor|verlauf|cronolog|watch)/i.test(e.name) && /\.(json|html)$/i.test(b) && e.size < 300e6) ||
          /\/inbox\/[^/]+\/message_\d+\.json$/i.test(e.name)
        );
      });
      if (!wanted.length) skipped.push(name);
      for (const e of wanted) await route(e.name, () => readText(f, e), name);
    } else {
      await route(name, () => f.text(), name);
    }
  }

  const sources = [];
  const tryAdd = (fn) => {
    try {
      const s = fn();
      if (s) sources.push(s);
    } catch (err) {
      skipped.push(err.message);
    }
  };
  for (const c of chats) {
    tryAdd(() => {
      const data = parseWhatsApp(c.text);
      const title = c.name || data.participants.slice(0, 2).join(" & ") + (data.participants.length > 2 ? " and others" : "");
      return { source: "whatsapp", title, data, years: whatsappYears(data) };
    });
  }
  if (spotify.length) tryAdd(() => {
    const data = parseSpotify(spotify);
    return { source: "spotify", title: "Spotify", data, years: spotifyYears(data) };
  });
  for (const text of netflix) tryAdd(() => {
    const data = parseNetflix(text);
    return { source: "netflix", title: "Netflix", data, years: netflixYears(data) };
  });
  for (const y of youtube) tryAdd(() => {
    const data = y.json ? parseYouTubeJSON(y.json) : parseYouTubeHTML(y.html);
    return { source: "youtube", title: "YouTube", data, years: youtubeYears(data) };
  });
  if (instagram.length) tryAdd(() => {
    const data = parseInstagram(instagram);
    return { source: "instagram", title: "Instagram", data, years: instagramYears(data) };
  });
  return { sources, skipped };
}
