// Frame-cost probe: CPU time of sim step + view.frame (+ the software GPU) per quality, for a seeded busy fight.
// Usage: node tests/tools/frametime.cjs [port=4173] [weapons=ember,starfall,nova,trail,glaive] [level=7] [frames=90]
// Swiftshader renders on the CPU, so absolute numbers are far slower than a real GPU; compare tiers against each other.
const { chromium } = require('playwright');
const [port = '4173', weapons = 'ember,starfall,nova,trail,glaive', level = '7', frames = '90'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  for (const q of ['low', 'medium', 'high']) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    await p.goto(`http://localhost:${port}/?debug&q=${q}`);
    await p.waitForTimeout(2500);
    await p.evaluate(() => { app.save.data.tutorial = true; app.save.data.last.seed = '424242'; let sd = 3; Math.random = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); app.startRun(); });
    await p.waitForTimeout(2500);
    const r = await p.evaluate(([ws, lvl, n]) => {
      const s = app.sim; s.pending.length = 0;
      cheat.build(ws.split(','), lvl); s.time = 600;
      for (let i = 0; i < 70; i++) { const a = i / 70 * 6.283; s.spawnEnemy('shade', s.player.x + Math.cos(a) * 9, s.player.z + Math.sin(a) * 9, false, 1); }
      cheat.soak(60);
      const gl = app.view.renderer.getContext(); const px = new Uint8Array(4);
      const t = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        cheat.soak(1);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // wait for the GPU to finish the frame
        t.push(performance.now() - t0);
      }
      t.sort((a, b) => a - b);
      return { med: t[n >> 1].toFixed(1), p90: t[Math.floor(n * 0.9)].toFixed(1), sparks: app.view.sparks?.count ?? null, calls: app.view.renderer.info.render.calls };
    }, [weapons, Number(level), Number(frames)]);
    console.log(q, JSON.stringify(r));
    await p.close();
  }
  await b.close();
})();
