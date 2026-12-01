const { chromium } = require('playwright');
const fs = require('fs');
fs.mkdirSync(require('path').join(__dirname, '../../shots'), { recursive: true });
(async () => {
  // usage: node tests/tools/brightness.cjs [port=4173] [name=bright] [quality=high] [weapons=ember,starfall,nova,trail,glaive] [level=7] [scene=fight|boss|beacon]
  const [port = '4173', name = 'bright', q = 'high', wl = 'ember,starfall,nova,trail,glaive', lv = '7', scene = 'fight'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  await p.goto(`http://localhost:${port}/?debug=1&q=${q || 'high'}`); await p.waitForTimeout(2500);
  await p.evaluate(() => { app.save.data.tutorial = true; app.save.data.last.seed = '424242'; let sd = 3; Math.random = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); app.startRun(); });
  for (let i = 0; i < 40; i++) { if (await p.evaluate(() => app.state === 'playing')) break; await p.waitForTimeout(500); }
  const r = await p.evaluate(([WL, LV, SC]) => {
    warp(600, true); const s = app.sim;
    cheat.build(WL.split(','), +LV);
    const v0 = () => app.view.frame(1 / 30, 1 / 30);
    if (SC === 'boss') { cheat.boss(); for (let i = 0; i < 400 && !s.boss; i++) { s.pending.length = 0; s.step(1 / 30, app.inp); app.drainEvents(s); } for (let i = 0; i < 90; i++) { s.step(1 / 30, app.inp); app.drainEvents(s); v0(); } }
    if (SC === 'beacon') { const i0 = s.beacons.findIndex((b) => !b.lit); if (i0 >= 0) s.lightBeacon(i0); }
    let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const v = app.view, out = [];
    for (let i = 0; i < 120; i++) {
      s.pending.length = 0; s.player.hp = s.player.st.maxHp; s.player.iframe = 1e9;
      s.step(1 / 30, app.inp); app.drainEvents(s); v.frame(1 / 30, 1 / 30);
      if (i % 20 === 19) {
        const c = v.renderer.domElement, w = 160, h = 90, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d'); g.drawImage(c, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
        let sum = 0, white = 0; for (let k = 0; k < d.length; k += 4) { const l = 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2]; sum += l; if (l > 235) white++; }
        out.push([Math.round(sum / (w * h)), Math.round(100 * white / (w * h))]);
        if (i === 119) window.__png = c.toDataURL('image/png');
      }
    }
    const d = v.sparks.data; let n = 0; for (let k = 6; k < d.length; k += 14) if (d[k] > 0) n++;
    return { samples: out, sparks: n };
  }, [wl, lv, scene]);
  const png = await p.evaluate(() => window.__png);
  fs.writeFileSync(require('path').join(__dirname, '../../shots', `${name}.png`), Buffer.from(png.split(',')[1], 'base64'));
  const mean = r.samples.reduce((a, s) => a + s[0], 0) / r.samples.length, white = r.samples.reduce((a, s) => a + s[1], 0) / r.samples.length;
  console.log(name, 'avg brightness', mean.toFixed(0), 'avg near-white %', white.toFixed(0), 'samples', JSON.stringify(r.samples), 'sparks', r.sparks);
  await b.close();
})();
