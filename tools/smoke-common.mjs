import { startServer } from './serve.mjs';

export function parseSmokeArgs(argv = process.argv.slice(2)) {
  const [arg1, arg2] = argv;
  const hasExplicitUrl = Boolean(arg1 && /^https?:\/\//i.test(arg1));
  return {
    url: hasExplicitUrl ? arg1 : null,
    shotPath: hasExplicitUrl ? (arg2 || null) : (arg1 || null),
  };
}

export async function openAppPage(context, url, problems) {
  const page = await context.newPage();
  page.on('pageerror', (err) => problems.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(msg.text());
  });
  page.on('requestfailed', (req) => problems.push(`failed ${req.url()}`));
  page.on('response', (res) => {
    if (res.status() >= 400) problems.push(`HTTP ${res.status()} ${res.url()}`);
  });
  await page.goto(url);
  await page.waitForFunction(() => Boolean(window.__app));
  return page;
}

async function checkVisibleTargetSizes(page, minSize, selector) {
  return page.evaluate(({ minSize: min, selector: sel }) => {
    const elements = [...document.querySelectorAll(sel)];
    const visible = elements.filter((el) => {
      if (el.closest('dialog:not([open])')) return false;
      if (typeof el.checkVisibility === 'function') return el.checkVisibility();
      const rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    });
    const tooSmall = visible
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          label: el.id || el.dataset?.control || el.textContent?.trim().slice(0, 20) || el.tagName,
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
        };
      })
      .filter((item) => item.width < min || item.height < min);
    return { count: visible.length, tooSmall };
  }, { minSize, selector });
}

export async function runSmokeSuite(options = {}) {
  const {
    argv = process.argv.slice(2),
    url: explicitUrl,
    shotPath: explicitShotPath,
    seed = 20261207,
    viewport = { width: 1280, height: 900 },
    expectedTitle = '',
    startButtonText = 'スタート',
    pauseLabelJa = '一時停止',
    pauseLabelEn = 'Pause',
    storageKey = 'elearning-template-v1',
    storageWarningEnPrefix = 'Local storage is unavailable',
    keyHelpSelector = '#key-help',
    keyHelpCount = null,
    keyHelpMinCount = 1,
    viewports = [[1024, 844], [390, 844], [320, 568]],
    minTargetSize = 24,
    targetSelector = 'button, footer label',
    checkBoardOutline = true,
    measureProgress = (page) => page.evaluate(() => window.__app.game.time),
    onPlay = null,
    onAfterViewports = null,
    onStorageChecks = null,
    setExitCode = true,
  } = options;

  const parsed = parseSmokeArgs(argv);
  const targetUrl = explicitUrl ?? parsed.url;
  const shotPath = explicitShotPath !== undefined ? explicitShotPath : parsed.shotPath;

  const problems = [];
  const checks = [];
  const check = (name, ok) => {
    checks.push([name, Boolean(ok)]);
    console.log((ok ? 'PASS ' : 'FAIL ') + name);
  };
  const openPage = (context, url) => openAppPage(context, url, problems);

  const localServer = targetUrl ? null : await startServer({ host: '127.0.0.1', port: 0 });
  const baseUrl = targetUrl || localServer.url;
  const seededUrl = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}seed=${seed}`;

  let browser;
  try {
    const { chromium } = await import('playwright');
    browser = await chromium.launch({ headless: true });

    const context = await browser.newContext({ viewport });
    const page = await openPage(context, seededUrl);

    const titleText = await page.title();
    const titleOk = expectedTitle instanceof RegExp
      ? expectedTitle.test(titleText)
      : (!expectedTitle || titleText.includes(expectedTitle));
    check('Japanese-first page', (await page.locator('html').getAttribute('lang')) === 'ja' && titleOk);
    check(
      'start menu is open',
      (await page.locator('#overlay[open] [data-action="start"]').innerText()) === startButtonText,
    );
    await page.keyboard.press('Escape');
    check('Escape does not dismiss the start menu', (await page.locator('#overlay[open]').count()) === 1);

    await page.locator('#overlay [data-action="start"]').click();
    check(
      'start begins a seeded game with keyboard focus on the board',
      (await page.evaluate((expectedSeed) => {
        const { game, ui } = window.__app;
        return game.status === 'playing' && game.seed === expectedSeed && !ui.menuOpen;
      }, seed)) && (await page.evaluate(() => document.activeElement?.id)) === 'board',
    );

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ctrlKey: true, bubbles: true }));
      for (const key of ['p', 'Escape', 'm', 'l']) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true }));
      }
    });
    check(
      'modified shortcuts and repeated pause keys do not trigger game actions',
      (await page.locator('html').getAttribute('lang')) === 'ja' &&
        (await page.evaluate(() => !window.__app.ui.paused && window.__app.ui.muted)),
    );

    if (checkBoardOutline) {
      check(
        'board focus has a visible outline',
        await page.evaluate(() => {
          const style = getComputedStyle(document.querySelector('.board-wrap'));
          return style.outlineStyle === 'solid' && style.outlineWidth === '3px' && style.outlineOffset === '3px';
        }),
      );
    }

    await page.keyboard.press('p');
    await page.waitForFunction(() => document.querySelector('#pause')?.getAttribute('aria-pressed') === 'true');
    const pausedValue = await measureProgress(page);
    check(
      'pause button keeps its label and pressed state',
      (await page.locator('#pause').innerText()) === pauseLabelJa &&
        (await page.locator('#pause').getAttribute('aria-pressed')) === 'true',
    );
    await page.waitForTimeout(200);
    check(
      'pause freezes the simulation',
      (await page.evaluate(() => window.__app.ui.paused)) && (await measureProgress(page)) === pausedValue,
    );
    await page.keyboard.press('p');
    await page.waitForTimeout(120);
    check(
      'resume continues the simulation',
      !(await page.evaluate(() => window.__app.ui.paused)) && (await measureProgress(page)) > pausedValue,
    );

    await page.locator('#menu').click();
    check(
      'menu pauses play and offers resume',
      (await page.evaluate(() => window.__app.ui.menuOpen)) &&
        (await page.locator('#overlay [data-action="resume"]').isVisible()),
    );
    await page.locator('#overlay [data-action="resume"]').click();
    await page.keyboard.press('p');
    await page.locator('#menu').click();
    await page.locator('#overlay [data-action="resume"]').click();
    await page.waitForTimeout(100);
    check(
      'menu resume clears a previous pause',
      await page.evaluate(() => !window.__app.ui.paused && !window.__app.ui.menuOpen),
    );
    await page.locator('#menu').click();
    await page.keyboard.press('Escape');
    check(
      'Escape resumes from the in-game menu',
      !(await page.evaluate(() => window.__app.ui.menuOpen)) &&
        (await page.locator('#overlay[open]').count()) === 0,
    );

    await page.locator('#lang').click();
    check(
      'English toggle',
      (await page.locator('html').getAttribute('lang')) === 'en' &&
        (await page.locator('#pause').innerText()) === pauseLabelEn,
    );
    await page.locator('#lang').click();
    check(
      'Japanese toggle',
      (await page.locator('html').getAttribute('lang')) === 'ja' &&
        (await page.locator('#pause').innerText()) === pauseLabelJa,
    );
    await page.locator('#mute').click();
    await page.waitForFunction(() => document.querySelector('#mute')?.getAttribute('aria-pressed') === 'true');
    check(
      'sound toggle',
      (await page.locator('#mute').getAttribute('aria-pressed')) === 'true' &&
        (await page.evaluate(() => !window.__app.ui.muted)),
    );
    await page.locator('#mute').click();
    await page.locator('#reduced').check();
    check(
      'reduced motion setting',
      (await page.evaluate(() => window.__app.ui.reduced)) &&
        ((await page.locator('body').getAttribute('class')) || '').includes('reduced'),
    );
    await page.locator('#reduced').uncheck();
    await page.locator('#board').focus();

    if (onPlay) {
      await onPlay({ page, context, browser, baseUrl, seededUrl, openPage, check });
    }

    if (shotPath) {
      await page.screenshot({ path: shotPath });
      console.log('saved', shotPath);
    }

    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height });
      check(
        `${width}px has no horizontal overflow`,
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      );
      const helpCount = await page.locator(`${keyHelpSelector} li`).count();
      const helpCountOk = keyHelpCount === null ? helpCount >= keyHelpMinCount : helpCount === keyHelpCount;
      check(
        `${width}px keeps keyboard instructions visible`,
        (await page.locator(keyHelpSelector).isVisible()) && helpCountOk,
      );
      check(`${width}px keeps board visible`, await page.locator('#board').isVisible());
      if (minTargetSize > 0) {
        const targets = await checkVisibleTargetSizes(page, minTargetSize, targetSelector);
        check(
          `${width}px meets ${minTargetSize}x${minTargetSize}px minimum target size`,
          targets.count > 0 && targets.tooSmall.length === 0,
        );
      }
    }

    if (onAfterViewports) {
      await onAfterViewports({ page, context, browser, baseUrl, seededUrl, openPage, check });
    }
    await context.close();

    const blocked = await browser.newContext();
    await blocked.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('denied', 'SecurityError');
        },
      });
    });
    const denied = await openPage(blocked, baseUrl);
    await denied.locator('#overlay [data-action="start"]').click();
    check(
      'storage denial is explicit and the game stays playable',
      (await denied.locator('#storage-warning').isVisible()) &&
        (await denied.evaluate(() => window.__app.game.status === 'playing')),
    );
    await denied.locator('#lang').click();
    check(
      'storage warning follows the selected language',
      (await denied.locator('#storage-warning').innerText()).startsWith(storageWarningEnPrefix),
    );
    await blocked.close();

    const corrupt = await browser.newContext();
    await corrupt.addInitScript((key) => {
      localStorage.setItem(key, '{broken');
    }, storageKey);
    const corruptPage = await openPage(corrupt, baseUrl);
    check(
      'corrupt progress is reported and reset',
      (await corruptPage.locator('#storage-warning').isVisible()) &&
        (await corruptPage.evaluate(() => window.__app.progress.best === 0)),
    );
    await corrupt.close();

    if (onStorageChecks) {
      await onStorageChecks({ browser, baseUrl, openPage, check });
    }
  } finally {
    if (browser) await browser.close();
    if (localServer) await localServer.close();
  }

  for (const problem of problems) {
    console.log('ERROR', problem);
  }
  const failed = checks.filter(([, ok]) => !ok).length;
  const passed = checks.length - failed;
  console.log(`${passed}/${checks.length} checks passed; ${problems.length} browser/network errors`);
  if (setExitCode && (failed || problems.length)) {
    process.exitCode = 1;
  }
  return { passed, failed, total: checks.length, checks, problems };
}
