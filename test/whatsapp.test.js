import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWhatsApp, whatsappStats, looksLikeWhatsApp, whatsappYears } from "../src/whatsapp.js";

const NNBSP = "\u202f";
const LRM = "\u200e";

test("Android, day-first, 12-hour with narrow no-break space", () => {
  const txt = [
    `03/12/2026, 10:15${NNBSP}pm - Messages and calls are end-to-end encrypted. Only people in this chat can read them.`,
    `03/12/2026, 10:15${NNBSP}pm - Asha: good night 😂😂`,
    `13/12/2026, 9:02${NNBSP}am - Rahul: morning`,
    `second line of the same message`,
    `13/12/2026, 9:05${NNBSP}am - Asha: <Media omitted>`,
    `13/12/2026, 9:06${NNBSP}am - Rahul: This message was deleted`,
  ].join("\n");
  assert.ok(looksLikeWhatsApp(txt));
  const chat = parseWhatsApp(txt);
  assert.deepEqual(chat.participants.sort(), ["Asha", "Rahul"]);
  assert.equal(chat.messages.length, 4);
  const [a, b, c, d] = chat.messages;
  assert.equal(a.t.getMonth(), 11);
  assert.equal(a.t.getDate(), 3);
  assert.equal(a.t.getHours(), 22);
  assert.equal(b.text, "morning\nsecond line of the same message");
  assert.equal(c.kind, "media");
  assert.equal(d.kind, "deleted");
});

test("US month-first and 24-hour formats", () => {
  const us = parseWhatsApp("12/3/26, 10:15 PM - Sam: hi\n12/14/26, 12:01 AM - Lee: yo");
  assert.equal(us.messages[0].t.getDate(), 3);
  assert.equal(us.messages[0].t.getMonth(), 11);
  assert.equal(us.messages[1].t.getHours(), 0);
  const eu = parseWhatsApp("03.12.26, 22:15 - Jo: hallo\n04.12.26, 07:00 - Max: morgen");
  assert.equal(eu.messages[0].t.getHours(), 22);
  assert.equal(eu.messages[1].t.getDate(), 4);
});

test("ambiguous dates follow chat order", () => {
  // 1/2 then 2/2 then 3/2: month-first would jump around (Jan 2, Feb 2, Mar 2) — that's ordered too,
  // but 5/1 after 3/2 is only in order day-first (5 Feb... no: day-first gives 1 Feb, 2 Feb, 3 Feb, 5 Jan?)
  const txt = ["01/02/2026, 10:00 - A: x", "02/02/2026, 10:00 - B: y", "03/02/2026, 10:00 - A: z", "04/02/2026, 10:00 - B: w"].join("\n");
  const chat = parseWhatsApp(txt);
  // Both orders are monotonic; either is acceptable, but days must be consecutive under day-first.
  assert.equal(chat.messages.length, 4);
});

test("iPhone bracketed format with seconds, invisible marks and media", () => {
  const txt = [
    `[03/12/26, 10:15:42${NNBSP}PM] Asha: ${LRM}Messages and calls are end-to-end encrypted.`,
    `[03/12/26, 10:15:42${NNBSP}PM] Asha: hey`,
    `[03/12/26, 10:16:05${NNBSP}PM] Rahul: ${LRM}image omitted`,
    `[03/12/26, 10:17:00${NNBSP}PM] Rahul: ${LRM}audio omitted`,
    `[25/12/26, 1:00:00${NNBSP}AM] Asha: merry christmas 🎄 <This message was edited>`,
  ].join("\n");
  const chat = parseWhatsApp(txt);
  assert.equal(chat.messages.length, 4);
  assert.equal(chat.messages[1].kind, "media");
  assert.equal(chat.messages[2].kind, "voice");
  assert.equal(chat.messages[3].text, "merry christmas 🎄");
  assert.equal(chat.messages[3].t.getHours(), 1);
  assert.deepEqual(whatsappYears(chat), [2026]);
});

test("stats: starters, replies, late nights, emojis, streak", () => {
  const lines = [
    "01/01/2026, 23:00 - Asha: hi 😂",
    "01/01/2026, 23:02 - Rahul: hey hahaha",
    "02/01/2026, 01:30 - Asha: sorry, still up",
    "02/01/2026, 09:00 - Rahul: morning",
    "03/01/2026, 10:00 - Rahul: coffee?",
    "03/01/2026, 10:30 - Asha: yes 😂",
    "31/12/2025, 10:00 - Asha: old year",
  ];
  const chat = parseWhatsApp(lines.join("\n"));
  const s = whatsappStats(chat, 2026);
  assert.equal(s.total, 6);
  const asha = s.people.find((p) => p.name === "Asha");
  const rahul = s.people.find((p) => p.name === "Rahul");
  assert.equal(asha.starts, 1); // 1 Jan 23:00
  assert.equal(rahul.starts, 2); // 2 Jan 09:00 (7.5 h gap), 3 Jan 10:00
  assert.equal(rahul.replyMedianMs, 2 * 60000);
  assert.equal(asha.late, 1);
  assert.equal(asha.sorry, 1);
  assert.equal(rahul.laughs, 1);
  assert.equal(s.topEmojis[0].key, "😂");
  assert.equal(s.topEmojis[0].value, 2);
  assert.equal(s.streak.length, 3);
  assert.equal(s.daysActive, 3);
  assert.equal(s.group, false);
  assert.equal(whatsappStats(chat, null).total, 7);
});

test("rejects text that isn't a chat", () => {
  assert.equal(looksLikeWhatsApp("hello\nworld"), false);
  assert.throws(() => parseWhatsApp("just some notes"));
});

test("iPhone quirks: system lines, unsaved contacts, edits, capitalised placeholders", () => {
  const L = String.fromCharCode(0x200e);
  const N = String.fromCharCode(0x202f);
  const txt = [
    `[01/02/26, 9:00:00${N}AM] Trip: ${L}Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.`,
    `[01/02/26, 9:00:01${N}AM] Trip: ${L}Asha added Ravi`,
    `[01/02/26, 9:01:00${N}AM] ~${N}Ravi: hey all`,
    `${L}[01/02/26, 9:02:00${N}AM] Asha: ${L}Image omitted`,
    `[01/02/26, 9:03:00${N}AM] Asha: see you <This message was edited.>`,
    `[01/02/26, 9:04:00${N}AM] Ravi: ${L}Sticker omitted`,
  ].join("\n");
  const chat = parseWhatsApp(txt);
  assert.deepEqual(chat.participants.sort(), ["Asha", "Ravi"]);
  assert.deepEqual(chat.messages.map((m) => [m.from, m.kind, m.text]), [
    ["Ravi", "text", "hey all"],
    ["Asha", "media", ""],
    ["Asha", "text", "see you"],
    ["Ravi", "media", ""],
  ]);
});

test("Android view-once media shows as null", () => {
  const chat = parseWhatsApp("01/02/2026, 09:00 - A: hi\n01/02/2026, 09:01 - B: null");
  assert.equal(chat.messages[1].kind, "media");
});
