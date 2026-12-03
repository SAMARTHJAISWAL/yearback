# End-to-end check of yearback in headless Chrome. Pass the built _site/ folder or a live URL.
import functools, http.server, io, json, os, sys, threading, zipfile, random
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright

SITE = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots"); FIX = os.path.join(HERE, "fixtures")
os.makedirs(SHOTS, exist_ok=True); os.makedirs(FIX, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

if SITE.startswith("http"):
    srv, BASE = None, SITE.rstrip("/") + "/"
else:
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    BASE = f"http://127.0.0.1:{srv.server_port}/"

# ---- fixtures in real export formats ----
random.seed(7)
NN = " "; LRM = "‎"
lines = [f"[01/01/26, 12:00:01{NN}AM] Zoe: {LRM}Messages and calls are end-to-end encrypted."]
t = datetime(2026, 1, 1, 9, 0)
for i in range(600):
    who = random.choice(["Zoe", "Kai"])
    t += timedelta(minutes=random.randint(1, 600))
    if t.year > 2026: break
    body = random.choice(["hey 😂", "coffee?", "ok", f"{LRM}image omitted", "lol", "see you ❤️", "sorry, late"])
    lines.append(f"[{t:%d/%m/%y}, {t.hour % 12 or 12}:{t:%M:%S}{NN}{'AM' if t.hour < 12 else 'PM'}] {who}: {body}")
buf = io.BytesIO()
with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("_chat.txt", "\n".join(lines))
    z.writestr("00000012-PHOTO-2026-01-03.jpg", b"\xff\xd8fake")
open(f"{FIX}/WhatsApp Chat - Kai.zip", "wb").write(buf.getvalue())
open(f"{FIX}/NetflixViewingHistory.csv", "w").write('Title,Date\n"Orbit: Season 1: Launch","03/12/2026"\n"Orbit: Season 1: Drift","03/12/2026"\n"Orbit: Season 1: Dock","03/12/2026"\n"Quiet Film","15/06/2026"\n')
ext = [{"ts": (datetime(2026, 2, 1, tzinfo=timezone.utc) + timedelta(hours=i * 7)).isoformat().replace("+00:00", "Z"), "ms_played": 180000, "master_metadata_track_name": f"Song {i % 5}", "master_metadata_album_artist_name": f"Band {i % 3}", "skipped": False, "reason_end": "trackdone"} for i in range(300)]
open(f"{FIX}/Streaming_History_Audio_2026.json", "w").write(json.dumps(ext))
cells = "".join(f'<div class="outer-cell mdl-cell"><div class="header-cell"><p class="mdl-typography--title">YouTube<br></p></div><div class="content-cell mdl-cell">Watched&nbsp;<a href="https://www.youtube.com/watch?v=v{i % 9}">Clip {i % 9}</a><br><a href="https://www.youtube.com/channel/c{i % 4}">Channel {i % 4}</a><br>{(datetime(2026, 3, 1) + timedelta(hours=i * 5)):%b %d, %Y, %I:%M:%S %p} IST<br></div></div>' for i in range(200))
open(f"{FIX}/watch-history.html", "w").write(f"<html><body>{cells}</body></html>")

report = {"console": [], "errors": [], "foreign": [], "checks": {}}
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
    page = ctx.new_page()
    page.on("console", lambda m: report["console"].append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: report["errors"].append(str(e)))
    page.on("request", lambda r: report["foreign"].append(r.url) if not r.url.startswith((BASE, "blob:", "data:")) else None)
    page.goto(BASE)
    page.screenshot(path=f"{SHOTS}/1-home.png")

    page.click("#sample")
    page.locator(".source").nth(4).wait_for(timeout=60000)
    page.wait_for_timeout(500)
    for s in page.locator(".source").all():
        report["checks"][f"sample:{s.get_attribute('data-source')}"] = s.locator(".card").count()
    page.screenshot(path=f"{SHOTS}/2-sample.png", full_page=True)
    # save the first card of each source as PNG
    for i, s in enumerate(page.locator(".source").all()):
        with page.expect_download() as dl:
            btn = s.locator(".card").first.locator("button", has_text="Save")
            btn.click()
        dl.value.save_as(f"{SHOTS}/card-{s.get_attribute('data-source')}.png")
    # all cards of the WhatsApp sample
    wa = page.locator('.source[data-source="whatsapp"]')
    for j in range(wa.locator(".card").count()):
        wa.locator(".card").nth(j).locator("img").screenshot(path=f"{SHOTS}/wa-{j+1}.png")

    # real-format uploads
    page.click("text=Clear everything")
    page.set_input_files("#files", [f"{FIX}/WhatsApp Chat - Kai.zip", f"{FIX}/NetflixViewingHistory.csv", f"{FIX}/Streaming_History_Audio_2026.json", f"{FIX}/watch-history.html"])
    page.locator(".source").nth(3).wait_for(timeout=60000)
    page.wait_for_timeout(300)
    report["checks"]["status"] = page.locator("#status").inner_text()
    for s in page.locator(".source").all():
        report["checks"][f"upload:{s.get_attribute('data-source')}:{s.locator('h2').inner_text()}"] = s.locator(".card").count()
    # year switch
    sel = page.locator('.source[data-source="whatsapp"] select').first
    sel.select_option("all")
    page.wait_for_timeout(800)
    report["checks"]["whatsapp all-time cards"] = page.locator('.source[data-source="whatsapp"] .card').count()
    # download all
    with page.expect_download() as dl:
        page.click("text=Download all cards")
    zbytes = open(dl.value.path(), "rb").read()
    with zipfile.ZipFile(io.BytesIO(zbytes)) as z:
        names = z.namelist()
        bad = z.testzip()
    report["checks"]["zip entries"] = len(names)
    report["checks"]["zip ok"] = bad is None

    m = b.new_context(viewport={"width": 375, "height": 812}, device_scale_factor=2, is_mobile=True, has_touch=True)
    mp = m.new_page()
    mp.on("pageerror", lambda e: report["errors"].append("mobile: " + str(e)))
    mp.goto(BASE)
    mp.click("#sample")
    mp.locator(".source").nth(4).wait_for(timeout=60000)
    mp.wait_for_timeout(400)
    mp.screenshot(path=f"{SHOTS}/3-mobile.png")
    report["checks"]["mobile overflow"] = mp.evaluate("document.documentElement.scrollWidth > innerWidth")
    report["checks"]["share button"] = mp.locator(".card button").first.inner_text()
    b.close()
if srv: srv.shutdown()
print(json.dumps(report, indent=1, ensure_ascii=False))
