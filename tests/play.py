"""python tests/play.py http://localhost:8080 after (Playwright + Chromium)"""
import sys, pathlib, shutil
from playwright.sync_api import sync_playwright

url, folder = sys.argv[1:]
out = pathlib.Path(folder)
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--enable-precise-memory-info'])
    p = browser.new_page(viewport=dict(width=390,height=844), ignore_https_errors=True, has_touch=True)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda e: errors.append(e.text) if e.type == 'error' else None)
    def shot(name):
        p.screenshot(path=out/(name+'.png'))
    def start():
        p.goto(url+'/?seed=42&notut')
        p.evaluate('document.fonts.ready')
        shot('title')
        p.tap('#mGo')
    start()
    p.evaluate("""() => {
      window.samples = [];
      let start = performance.now(), n = 0;
      requestAnimationFrame(function count(t) {
        n++;
        if(t-start>=5000) {
          samples.push([Math.round(n*10000/(t-start))/10, Math.round(performance.memory.usedJSHeapSize/1048576*10)/10]);
          start=t; n=0;
        }
        if(__kfj.g.state!=='result') requestAnimationFrame(count);
      });
    }""")
    for i in range(235):
        xy = p.evaluate("""() => {
          const {g,R}=__kfj, L=g.L, b=R.cv.getBoundingClientRect();
          if(g.state==='result') return false;
          if(!g.hint?.g.length) return null;
          const [x,y]=g.hint.g[0];
          return [b.left+R.ox+(L.gx+(x+.5)*L.cell)*R.scale,b.top+R.oy+(L.gy+(y+.5)*L.cell)*R.scale];
        }""")
        if xy is False:
            break
        if xy:
            p.touchscreen.tap(*xy)
        p.wait_for_timeout(420)
        if i == 18:
            shot('play')
    p.wait_for_selector('#modal:not([hidden])')
    shot('result')
    print(p.evaluate('[samples,__kfj.g.stats]'),flush=True)
    p.goto(url+'/?autostart&notut&seed=42')
    p.evaluate("for(let i=0;i<2;i++) __kfj.g.applyPart({id:'seat'})")
    p.evaluate('''async () => {
      const {newCust}=await import('/src/game/tank.js');
      const g=__kfj.g;
      g.cust=g.cust.map(()=>newCust(g));
    }''')
    p.wait_for_timeout(2000)
    shot('seats')
    assert p.evaluate('__kfj.g.cust.filter(Boolean).length') == 5
    p.evaluate("""async () => {
      const {spawnJelly}=await import('/src/game/tank.js');
      const g=__kfj.g;
      for(let i=0;i<13;i++) spawnJelly(g,4,false,1,20+i*12);
    }""")
    p.wait_for_timeout(400)
    shot('warning')
    assert p.evaluate('__kfj.g.jelly.filter(j=>!j.ice).reduce((v,j)=>v+j.vol,0) > .9*__kfj.g.S.cap')
    print(errors)
    assert not errors
