"""python tests/pause.py http://localhost:8094 output_dir"""
import pathlib
import shutil
import sys
from playwright.sync_api import sync_playwright

url, folder = sys.argv[1:]
out = pathlib.Path(folder)
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True,
                            ignore_https_errors=True)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda e: errors.append(e.text) if e.type == 'error' else None)
    page.set_default_timeout(10000)
    page.goto(url+'/?seed=42&notut')
    page.tap('#mGo')
    page.wait_for_function('__kfj.g.hint')
    xy = page.evaluate("""() => {
      const {g,R}=__kfj, L=g.L, b=R.cv.getBoundingClientRect();
      const [x,y]=g.hint.g[0];
      return [b.left+R.ox+(L.gx+(x+.5)*L.cell)*R.scale,
              b.top+R.oy+(L.gy+(y+.5)*L.cell)*R.scale];
    }""")
    page.touchscreen.tap(*xy)
    page.wait_for_function('__kfj.g.time < 72')
    page.screenshot(path=out/'play.png')
    page.tap('#bMenu')
    paused = page.evaluate('__kfj.g.time')
    page.screenshot(path=out/'pause.png')
    for button in ('#oSnd', '#oShk'):
        label = page.inner_text(button)
        page.tap(button)
        assert label != page.inner_text(button)
        page.tap(button)
        assert label == page.inner_text(button)
    page.tap('summary')
    assert page.is_visible('.how')
    page.tap('summary')
    assert page.evaluate('__kfj.g.time') == paused
    page.tap('#mGo')
    page.wait_for_function('t => __kfj.g.time < t - 1', arg=paused)
    page.screenshot(path=out/'resume.png')
    page.evaluate("""() => {
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    }""")
    page.tap('#mGo')
    page.wait_for_selector('#modal',state='hidden')
    # Fill seats and stage queue thresholds without altering production settings.
    page.evaluate("""async () => {
      const {newCust,spawnJelly}=await import('/src/game/tank.js');
      const {g,A}=__kfj;
      g.arriveT=60;
      g.cust=g.cust.map(()=>newCust(g));
      window.line=n=>{while(g.queue.length<n) g.queue.push(newCust(g))};
      window.calls=[];
      const tone=A.tone.bind(A);
      A.tone=(...a)=>{calls.push(a.slice(0,3)); tone(...a)};
      for(let i=0;i<13;i++) spawnJelly(g,4,false,1,20+i*12);
      line(7);
    }""")
    page.wait_for_timeout(650)
    page.screenshot(path=out/'queue.png')
    for n, level in [(10,1),(14,2),(17,3)]:
        page.evaluate(f'line({n})')
        page.wait_for_function('lv=>__kfj.g.queueLv===lv',arg=level)
        page.wait_for_timeout(330 if level == 1 else 1650)
        page.screenshot(path=out/f'level{level}.png')
    calls = page.evaluate('calls')
    for hi, duration in [(880,.3),(1046.5,.16)]:
        up = calls.count([hi*.75,hi,duration])
        assert up == calls.count([hi,hi*.75,duration]) and 1 <= up <= 2, calls
    assert not any(a[:2] in ([520,780],[780,520],[523,131]) for a in calls)
    for button in ('#mRetry','#mRe'):
        page.evaluate('__kfj.g.overflowDay()')
        page.tap(button)
        assert page.evaluate("__kfj.g.state==='play' && !__kfj.g.queue.length")
    print('errors',errors,'tones',calls)
    assert not errors
