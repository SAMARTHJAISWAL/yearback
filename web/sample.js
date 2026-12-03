// Made-up exports (fictional people, artists, shows and channels) so anyone can try yearback
// before requesting their own data. They go through the same parsers as real files.

let seed = 20261203;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
// Hours weighted towards evenings, with some late nights.
const HOUR_WEIGHTS = [3, 2, 1, 0.5, 0.2, 0.2, 0.5, 2, 3, 3, 3, 3, 4, 3, 3, 3, 4, 5, 6, 7, 8, 9, 8, 6];
function hour() {
  const total = HOUR_WEIGHTS.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let h = 0; h < 24; h++) if ((r -= HOUR_WEIGHTS[h]) <= 0) return h;
  return 21;
}
const p2 = (n) => String(n).padStart(2, "0");
// A local time on `day` (evenings weighted), so the sample looks right in any timezone.
const localAt = (day) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour(), Math.floor(rnd() * 60));
const utcStamp = (t) => `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())} ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}`;
const days2026 = () => {
  const out = [];
  for (let d = new Date(2026, 0, 1); d.getFullYear() === 2026 && d <= new Date(2026, 11, 2); d.setDate(d.getDate() + 1)) out.push(new Date(d));
  return out;
};

function whatsapp() {
  const lines = ["01/01/2026, 12:00 am - Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them."];
  const said = {
    Maya: ["coffee tomorrow?", "omg 😂😂", "running late sorry 🙏", "did you see the game", "dinner at 8?", "haha yes", "can't sleep 😭", "the train is so slow", "weekend plans?", "love this ❤️", "send me the photos", "gym after work?", "that movie was so good 🔥"],
    Leo: ["yes!", "hahaha 😂", "on my way", "tomorrow works", "sorry was in a meeting", "❤️", "coffee yes ☕", "lol", "the movie tonight?", "good night 🌙", "train again 😭", "weekend sounds good", "🔥🔥"],
  };
  for (const day of days2026()) {
    const conversations = rnd() < 0.15 ? 0 : 1 + Math.floor(rnd() * 3);
    for (let c = 0; c < conversations; c++) {
      let t = new Date(day);
      t.setHours(hour(), Math.floor(rnd() * 60));
      let who = rnd() < 0.62 ? "Maya" : "Leo";
      const n = 3 + Math.floor(rnd() * 14);
      for (let i = 0; i < n; i++) {
        const text = rnd() < 0.04 ? "<Media omitted>" : pick(said[who]);
        const h = t.getHours();
        lines.push(`${p2(t.getDate())}/${p2(t.getMonth() + 1)}/2026, ${h % 12 || 12}:${p2(t.getMinutes())} ${h < 12 ? "am" : "pm"} - ${who}: ${text}`);
        t = new Date(t.getTime() + (who === "Leo" ? 40 : 160) * 1000 * (0.5 + rnd() * 3));
        if (t.getDate() !== day.getDate()) break;
        who = rnd() < 0.75 ? (who === "Maya" ? "Leo" : "Maya") : who;
      }
    }
  }
  return new File([lines.join("\n")], "WhatsApp Chat with Leo.txt", { type: "text/plain" });
}

function spotify() {
  const artists = {
    "Neon Harbor": ["Low Tide", "Glass City", "After Hours Ferry"],
    "Velvet Arcade": ["Pixel Heart", "Last Level", "Coin Slot"],
    "Saffron Skies": ["Monsoon Letters", "Chai at 2 AM", "Rooftops"],
    "Northbound Trains": ["Platform 9", "Window Seat"],
    "Lumen": ["Halo", "Slow Burn", "Paper Lanterns"],
    "Kite & Compass": ["True North", "Paper Planes"],
  };
  const weights = ["Neon Harbor", "Neon Harbor", "Neon Harbor", "Saffron Skies", "Saffron Skies", "Velvet Arcade", "Lumen", "Northbound Trains", "Kite & Compass"];
  const plays = [];
  for (const day of days2026()) {
    const n = Math.floor(rnd() * 30);
    for (let i = 0; i < n; i++) {
      const a = pick(weights);
      const t = localAt(day);
      const track = pick(artists[a]);
      const skip = track === "Coin Slot" && rnd() < 0.7;
      plays.push({ endTime: utcStamp(t), artistName: a, trackName: track, msPlayed: skip ? 8000 : 150000 + Math.floor(rnd() * 90000) });
    }
  }
  return new File([JSON.stringify(plays)], "StreamingHistory_music_0.json", { type: "application/json" });
}

function netflix() {
  const shows = [
    ["The Lighthouse Files", 2, 8],
    ["Midnight Bakers", 3, 10],
    ["Orbit Station", 1, 6],
  ];
  const films = ["Paper Moon City", "The Long Monsoon", "Quiet Engines"];
  const rows = ["Profile Name,Start Time,Duration,Attributes,Title,Supplemental Video Type,Device Type,Bookmark,Latest Bookmark,Country"];
  let day = new Date(2026, 0, 3, 20, 30);
  for (const [show, seasons, eps] of shows) {
    for (let s = 1; s <= seasons; s++) {
      for (let e = 1; e <= eps; e++) {
        const binge = show === "Midnight Bakers" && s === 2;
        if (!binge || e === 1) day = new Date(day.getTime() + (2 + Math.floor(rnd() * 5)) * 86400000);
        const t = new Date(day.getTime() + (binge ? e * 50 : 0) * 60000);
        const ts = `${utcStamp(t)}:00`;
        rows.push(`Alex,${ts},00:4${Math.floor(rnd() * 9)}:00,,"${show}: Season ${s}: Episode ${e}",,Smart TV,00:45:00,00:45:00,US (United States)`);
      }
    }
  }
  for (const f of films) {
    day = new Date(day.getTime() + 9 * 86400000);
    const ts = `${utcStamp(day)}:00`;
    rows.push(`Alex,${ts},01:52:00,,${f},,Laptop,01:52:00,01:52:00,US (United States)`);
  }
  return new File([rows.join("\n")], "ViewingActivity.csv", { type: "text/csv" });
}

function youtube() {
  const channels = { "Cozy Kitchen": 9, "Map Nerd": 7, "Daily Physics": 5, "Lo-fi Lane": 4, "Tiny Desk Builds": 3, "Street Food Atlas": 3 };
  const pool = Object.entries(channels).flatMap(([c, w]) => Array(w).fill(c));
  const out = [];
  for (const day of days2026()) {
    const n = Math.floor(rnd() * 9);
    let t = localAt(day);
    for (let i = 0; i < n; i++) {
      const c = pick(pool);
      const id = `${c.slice(0, 3)}${Math.floor(rnd() * 40)}`;
      out.push({ header: "YouTube", title: `Watched ${c} video #${id.slice(3)}`, titleUrl: `https://www.youtube.com/watch?v=${id.replace(/\W/g, "x")}`, subtitles: [{ name: c, url: "https://www.youtube.com/" }], time: t.toISOString(), products: ["YouTube"] });
      t = new Date(t.getTime() + (4 + rnd() * 14) * 60000);
    }
  }
  return new File([JSON.stringify(out.reverse())], "watch-history.json", { type: "application/json" });
}

function instagram() {
  const friends = { Priya: 10, Sam: 7, Noor: 5, Diego: 3, Hana: 2 };
  return Object.entries(friends).map(([name, weight], idx) => {
    const messages = [];
    for (const day of days2026()) {
      if (rnd() > weight / 12) continue;
      let t = localAt(day).getTime();
      const n = 1 + Math.floor(rnd() * 6);
      for (let i = 0; i < n; i++) {
        const mine = rnd() < 0.45;
        const reel = rnd() < 0.25;
        messages.push({
          sender_name: mine ? "Alex" : name,
          timestamp_ms: t,
          ...(reel ? { share: { link: "https://www.instagram.com/reel/sample/" } } : { content: pick(["haha", "😂😂", "omg", "this is so you", "❤️", "lol same", "🔥", "😭😭"]) }),
        });
        t += (1 + rnd() * 20) * 60000;
      }
    }
    const json = { participants: [{ name }, { name: "Alex" }], messages: messages.reverse(), title: name, thread_path: `inbox/${name.toLowerCase()}_${idx}` };
    return new File([JSON.stringify(json)], "message_1.json", { type: "application/json" });
  });
}

/** Fresh sample export files (same seed every time, so the sample is stable). */
export function sampleFiles() {
  seed = 20261203;
  return [whatsapp(), spotify(), netflix(), youtube(), ...instagram()];
}
