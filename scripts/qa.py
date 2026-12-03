# QA sweep: build, serve, check every page at phone/tablet/laptop widths in English and Hindi for
# page overflow, headlines spilling their box, the wrong language showing, and JS errors. Prints "QA clean" or the problems.
# Needs: pip install playwright && playwright install chromium. Local font copies in public/_tf (optional) make sizes exact.
import subprocess, sys, time, os
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if "--no-build" not in sys.argv:
    b = subprocess.run("node scripts/build.mjs", shell=True, cwd=R, capture_output=True, text=True)
    if b.returncode: print("BUILD FAIL", b.stderr[-800:]); sys.exit(1)
FAM = {"Cormorant Garamond": "cormorant-garamond-latin-700-normal", "Oswald": "oswald-latin-600-normal", "Libre Franklin": "libre-franklin-latin-400-normal", "IBM Plex Mono": "ibm-plex-mono-latin-400-normal", "Hind": "hind-devanagari-400-normal"}
CSS = "".join(f'@font-face{{font-family:"{k}";src:url(/_tf/{v}.woff2)}}' for k, v in FAM.items() if os.path.exists(f"{R}/public/_tf/{v}.woff2"))
PAGES = [a for a in sys.argv[1:] if a.startswith("/")] or ["/", "/oman/", "/singapore/", "/food/", "/back/", "/404"]
HEADS = "h1,h2,h3,b,.cname,.sec,.what-h,.logo b,.cov-title"
srv = subprocess.Popen("npx -y serve public -l 5055 --no-clipboard", shell=True, cwd=R, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(2.5)
bad = []
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        for u in PAGES:
            for w in (390, 1024, 1440):
                for l in ("en", "hi"):
                    pg = br.new_page(viewport={"width": w, "height": 900}); e = []
                    pg.on("pageerror", lambda x: e.append(str(x)[:80]))
                    if CSS: pg.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(content_type="text/css", body=CSS))
                    pg.add_init_script(f"try{{localStorage.setItem('ig-lang','{l}')}}catch(e){{}}")
                    pg.goto("http://localhost:5055" + u); pg.wait_for_timeout(250)
                    sw = pg.evaluate("document.documentElement.scrollWidth")
                    lk = pg.evaluate("[...document.querySelectorAll(document.documentElement.dataset.lang==='hi'?'.l-en':'.l-hi')].filter(x=>x.getClientRects().length).length")
                    ov = pg.evaluate(f"[...document.querySelectorAll('{HEADS}')].filter(x=>x.getClientRects().length&&x.scrollWidth>x.clientWidth+2&&/Cormorant/.test(getComputedStyle(x).fontFamily)).map(x=>(x.className||x.tagName)+':'+x.textContent.trim().slice(0,20)).slice(0,4)")
                    if sw > w or lk or e or ov: bad.append((u, w, l, {"width": sw, "wrong_lang": lk, "errors": e, "spill": ov}))
                    pg.close()
        br.close()
finally:
    srv.terminate(); subprocess.run("pkill -f 'serve public -l 5055'", shell=True)
print("QA clean" if not bad else "\n".join(map(str, bad)))
sys.exit(1 if bad else 0)
