import { runSmokeSuite, parseSmokeArgs } from './smoke-common.mjs';
import { DEFENSES, STORAGE_KEY } from '../js/config.js';

const args = parseSmokeArgs();
let captured = false;
await runSmokeSuite({
  url: args.url, shotPath: null, expectedTitle: 'Defend the System', storageKey: STORAGE_KEY,
  storageWarningEnPrefix: 'Local storage is unavailable',
  viewports: [[1440,900],[1024,768],[761,844],[760,844],[390,844],[320,568],[320,256]],
  targetSelector: 'button,select,summary,footer label',
  async onPlay({ page, browser, seededUrl, openPage, check }) {
    const outside = [];
    page.on('request', (request) => {
      if (new URL(request.url()).origin !== new URL(seededUrl).origin) outside.push(request.url());
    });
    await page.locator('#menu').click();
    await page.locator('#overlay [data-action="start"]').click();
    const start = Date.now();
    const idleContext = await browser.newContext();
    const idle = await openPage(idleContext, seededUrl);
    await idle.locator('#overlay [data-action="start"]').click();
    const blanketContext = await browser.newContext();
    const blanket = await openPage(blanketContext, seededUrl);
    await blanket.locator('#overlay [data-action="start"]').click();
    await blanket.locator('#defense-select').selectOption('environments');
    await blanket.locator('#place').click();
    while (await page.evaluate(() => window.__app.game.status === 'playing')) {
      const state = await page.evaluate(() => {
        const { game } = window.__app;
        return { time: game.time, defenses: { ...game.defenses }, holds: game.packets.filter((packet) => packet.hold && !packet.done).map(({ id, kind }) => ({ id, kind })) };
      });
      const desired = ['pushProtection','secretScanning','codeql','rulesets','autofix'];
      if (state.time >= 28) desired.push('dependencyReview','dependabot','leastPrivilege','pinActions');
      if (state.time >= 54) desired.push('attestations','verification','oidc','environments');
      for (const id of desired) {
        if (state.defenses[id]) continue;
        await page.locator('#defense-select').selectOption(id);
        if (await page.locator('#place').isEnabled()) await page.locator('#place').click();
      }
      if (state.time >= 55 && state.defenses.codeql === 1) {
        await page.locator('#defense-select').selectOption('codeql');
        if (await page.locator('#upgrade').isEnabled()) await page.locator('#upgrade').click();
      }
      if (await page.locator('#revoke').isEnabled()) await page.locator('#revoke').click();
      if (!captured && state.time >= 66 && args.shotPath) {
        await page.screenshot({ path: args.shotPath, fullPage: true });
        captured = true;
        console.log('saved', args.shotPath);
      }
      for (const hold of state.holds) {
        if (!(await page.locator(`#hold-select option[value="${hold.id}"]`).count())) continue;
        await page.locator('#hold-select').selectOption(String(hold.id));
        const button = page.locator(hold.kind === 'safe' ? '#approve' : '#repair');
        if (await button.isEnabled()) await button.click();
      }
      const blanketHolds = await blanket.evaluate(() => window.__app.game.packets.filter((packet) => packet.hold && !packet.done).map((packet) => packet.id));
      for (const id of blanketHolds) {
        if (!(await blanket.locator(`#hold-select option[value="${id}"]`).count())) continue;
        await blanket.locator('#hold-select').selectOption(String(id));
        if (await blanket.locator('#return').isEnabled()) await blanket.locator('#return').click();
      }
      if (Date.now() - start > 125000) throw new Error('Real-time mission exceeded 125 seconds');
      await page.waitForTimeout(200);
    }
    const result = await page.evaluate(() => ({ won: window.__app.game.won, shipped: window.__app.game.shipped, time: window.__app.game.time, cards: window.__app.game.cards.length }));
    const wallSeconds = (Date.now() - start) / 1000;
    check(`real UI mission wins in 1–2 minutes (${wallSeconds.toFixed(1)}s)`, result.won && result.shipped >= 14 && wallSeconds >= 60 && wallSeconds <= 120 && result.time >= 99);
    check('all learning content unlocked through actual placements and exception actions', result.cards === 12);
    check('result shows large score, shipment / threat / incident counts and causal review',
      await page.locator('#result-review').isVisible() && await page.locator('.result').evaluate((element) => parseFloat(getComputedStyle(element).fontSize) >= 40));
    await page.locator('#result-review summary').click();
    check('review traces fixes back through PR checks and rebuilds', (await page.locator('#result-review').innerText()).includes('修正 → PR') && (await page.locator('#result-review').innerText()).includes('ビルド成功'));
    await page.evaluate(() => window.__app.actions.toggleLang());
    await page.waitForTimeout(100);
    check('English result and review have no missing keys', !(await page.locator('#result-review').innerText()).match(/\b(?:event_|kind_|hold_|reason_)\w+/));
    await page.evaluate(() => window.__app.actions.toggleLang());
    check('no-defense loses health', await idle.evaluate(() => window.__app.game.reason === 'healthLost' && !window.__app.game.won));
    check('returning every change loses shipment goal', await blanket.evaluate(() => window.__app.game.reason === 'targetLost' && window.__app.game.shipped === 0));
    check('gameplay makes no external requests', outside.length === 0);
    const seed = await page.evaluate(() => window.__app.game.seed);
    await page.locator('#overlay [data-action="start"]').click();
    check('retry preserves the same mission seed and resets results', await page.evaluate((expected) => window.__app.game.seed === expected && window.__app.game.shipped === 0, seed));
    await page.locator('#speed').click();
    const before = await page.evaluate(() => window.__app.game.time);
    await page.waitForTimeout(550);
    const delta = await page.evaluate((at) => window.__app.game.time - at, before);
    check('2× speed doubles fixed-step progression', delta > 0.8 && delta < 1.4);
    await page.locator('#speed').click();
    await idleContext.close(); await blanketContext.close();
  },
  async onAfterViewports({ page, browser, seededUrl, openPage, check }) {
    for (const [width,height] of [[1440,900],[1280,900],[761,844],[760,844],[320,256]]) {
      await page.setViewportSize({ width, height });
      await page.locator('#defense-select').selectOption('pushProtection');
      if (await page.locator('#sell').isEnabled()) await page.locator('#sell').click();
      await page.locator('#place').click();
      await page.locator('#upgrade').click();
      await page.locator('#sell').click();
      check(`${width}×${height}: placement, upgrade and sale remain operable`, await page.evaluate(() => !window.__app.game.defenses.pushProtection));
      check(`${width}×${height}: no horizontal overflow after real operations`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width >= 1280) check(`${width}×${height}: primary controls fit without page scrolling`, await page.locator('#fix-debt').evaluate((element) => element.getBoundingClientRect().bottom <= innerHeight) && await page.locator('#place').evaluate((element) => element.getBoundingClientRect().bottom <= innerHeight));
    }
    await page.setViewportSize({ width:1280, height:900 });
    await page.evaluate(() => { document.body.style.zoom = '2'; });
    await page.locator('#defense-select').selectOption('secretScanning');
    await page.locator('#place').click();
    check('200% zoom reflows and leaves controls usable', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && window.__app.game.defenses.secretScanning === 1));
    await page.evaluate(() => { document.body.style.zoom = ''; });
    const mobileContext = await browser.newContext({ viewport:{ width:390,height:844 }, isMobile:true, hasTouch:true });
    const mobile = await openPage(mobileContext, seededUrl);
    await mobile.locator('#overlay [data-action="start"]').tap();
    await mobile.locator('#place').tap();
    await mobile.locator('#upgrade').tap();
    await mobile.locator('#sell').tap();
    check('touch placement, upgrade and sale work', await mobile.evaluate(() => !window.__app.game.defenses.pushProtection));
    await mobileContext.close();
    await page.locator('#board').focus();
    await page.keyboard.press('Tab');
    check('keyboard can reach defense selection from board', await page.evaluate(() => document.activeElement.id === 'defense-select'));
  },
});
