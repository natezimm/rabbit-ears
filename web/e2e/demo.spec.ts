import { test, expect } from './fixtures';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

test.use({ demoMode: true });

// Headless Chromium policies differ across platforms. Enforce only the denial
// at the browser API boundary; metadata, decoding, seeking and playback are real.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let activated = false;
    for (const type of ['pointerdown', 'keydown'])
      document.addEventListener(
        type,
        event => {
          if (event.isTrusted) activated = true;
        },
        true,
      );
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!this.muted && !activated)
        return Promise.reject(new DOMException('User gesture required', 'NotAllowedError'));
      return play.call(this);
    };
  });
});

test('first visit shows the live guide, sound action and responsive controls', async ({ page, box }, info) => {
  await page.goto(`${box.url}/demo`);
  const guide = page.getByRole('region', { name: "What's on" });
  await expect(guide.getByRole('button', { name: /02 Arthur/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enable sound', exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('video.live')
        .evaluateAll(videos =>
          videos.some(video => (video as HTMLVideoElement).videoWidth > 0 && !(video as HTMLVideoElement).paused),
        ),
    )
    .toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  if (info.project.name.startsWith('phone')) {
    await expect(page.getByRole('img', { name: 'QR code for the phone remote' })).toBeHidden();
  } else {
    await expect(page.getByRole('img', { name: 'QR code for the phone remote' })).toBeVisible();
  }
  await info.attach('demo-first-visit', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await page.getByRole('button', { name: 'Enable sound', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enable sound', exact: true })).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator('video.live')
        .evaluateAll(videos =>
          videos.some(video => !(video as HTMLVideoElement).muted && !(video as HTMLVideoElement).paused),
        ),
    )
    .toBeTruthy();
  const movies = guide.getByRole('button', { name: /03 Movies/ });
  await movies.click();
  await expect(movies).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.lcd-big')).toContainText('CH 03');
});

test('phone remote updates this room without unlocking desktop audio or another room', async ({
  page,
  browser,
  box,
}) => {
  await page.goto(`${box.url}/demo?room=desktop-room`);
  const sound = page.getByRole('button', { name: 'Enable sound', exact: true });
  await expect(sound).toBeVisible();
  const other = await browser.newContext();
  try {
    const remote = await other.newPage();
    await remote.goto(`${box.url}/remote?room=desktop-room`);
    const stranger = await other.newPage();
    await stranger.goto(`${box.url}/remote?room=separate-room`);
    await expect(stranger.locator('.lcd-big')).toContainText('CH 02');
    await remote.getByRole('button', { name: /03 Movies/ }).click();
    await expect(page.locator('.guide button[aria-current="true"]')).toHaveAccessibleName(/03 Movies/);
    await expect(sound).toBeVisible();
    await expect
      .poll(() => page.locator('video.live').evaluateAll(v => v.length === 1 && (v[0] as HTMLVideoElement).muted))
      .toBeTruthy();
    await expect(stranger.locator('.lcd-big')).toContainText('CH 02');
  } finally {
    await other.close();
  }
});

test('on a phone the picture stays in view above the remote', async ({ page, box }, info) => {
  test.skip(!info.project.name.startsWith('phone'), 'phone layout only');
  await page.goto(`${box.url}/demo`);
  const up = page.getByRole('button', { name: 'Channel up' });
  await expect(up).toBeEnabled();
  await up.scrollIntoViewIfNeeded();
  const screen = await page.locator('.screen').boundingBox();
  const key = await up.boundingBox();
  expect(screen!.y).toBe(0);
  expect(key!.y).toBeGreaterThan(screen!.height);
  expect(key!.y + key!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await info.attach('demo-phone-scrolled', { body: await page.screenshot(), contentType: 'image/png' });
});

test('keyboard activates focused controls and retains TV shortcuts', async ({ page, box }) => {
  await page.goto(`${box.url}/demo`);
  const sound = page.getByRole('button', { name: 'Enable sound', exact: true });
  await expect(sound).toBeVisible();
  await sound.focus();
  await page.keyboard.press('Enter');
  await expect(sound).toHaveCount(0);
  const movies = page.locator('.guide').getByRole('button', { name: /03 Movies/ });
  await movies.focus();
  await page.keyboard.press('Space');
  await expect(movies).toHaveAttribute('aria-current', 'true');
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.guide button[aria-current="true"]')).toHaveAccessibleName(/02 Arthur/);
  await page.keyboard.press('p');
  await expect(page.locator('.lcd-big')).toContainText('STANDBY');
  await page.keyboard.press('p');
  await expect(page.locator('.lcd-big')).toContainText('CH 02');
});

test('unlock respects mute set by the phone remote', async ({ page, context, box }) => {
  await page.goto(`${box.url}/demo?room=muted-room`);
  await expect(page.getByRole('button', { name: 'Enable sound', exact: true })).toBeVisible();
  const remote = await context.newPage();
  await remote.goto(`${box.url}/remote?room=muted-room`);
  await remote.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(page.locator('.lcd-volume')).toHaveAttribute('aria-label', 'Muted');
  await page.getByRole('button', { name: 'Enable sound', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enable sound', exact: true })).toHaveCount(0);
  await expect
    .poll(() => page.locator('video.live').evaluateAll(v => v.length === 1 && (v[0] as HTMLVideoElement).muted))
    .toBeTruthy();
  await remote.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect
    .poll(() => page.locator('video.live').evaluateAll(v => v.length === 1 && !(v[0] as HTMLVideoElement).muted))
    .toBeTruthy();
});

test('says over the picture when the TV cannot be reached, and offers a retry', async ({ page, box }) => {
  // The page also retries on its own every few seconds. Keep refusing until the
  // button has been pressed, so a scheduled attempt cannot reconnect first and
  // take the button away before the click lands.
  await page.addInitScript(() => {
    document.addEventListener(
      'click',
      event => {
        if ((event.target as Element).closest?.('.screen-notice .retry'))
          (window as { retryPressed?: boolean }).retryPressed = true;
      },
      true,
    );
  });
  await page.route('**/hub/tv**', async route => {
    const pressed = await page.evaluate(() => (window as { retryPressed?: boolean }).retryPressed === true);
    await (pressed ? route.continue() : route.abort());
  });
  await page.goto(`${box.url}/demo`);
  await expect(page.locator('.guide')).toHaveCount(0);
  await expect(page.locator('.screen-notice').getByRole('status')).toContainText('NO LINK');
  await expect(page.locator('.osd').getByRole('status')).toHaveText('NO SIGNAL');
  await expect(page.locator('.lcd-big')).toHaveText('NO LINK');
  await expect(page.getByRole('button', { name: 'Channel up' })).toBeDisabled();

  await page.locator('.screen-notice').getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.guide').getByRole('button', { name: /02 Arthur/ })).toBeVisible();
  await expect(page.locator('.screen-notice')).toHaveCount(0);
  await expect(page.locator('.osd').getByRole('status')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Channel up' })).toBeEnabled();
});

test('each page has its own title and one main landmark', async ({ page, box }) => {
  for (const [path, title] of [
    ['/demo', /90s TV/],
    ['/remote', /^Remote/],
    ['/tv', /^TV/],
  ] as const) {
    await page.goto(`${box.url}${path}`);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole('main')).toHaveCount(1);
  }
  await expect(page.getByRole('img', { name: 'Television picture' })).toBeAttached();
});

test('HTTP range seeking decodes real H.264/AAC media before and after channel changes', async ({ page, box }) => {
  await page.goto(`${box.url}/demo?room=codec-check`);
  // A new demo room is registered by the SignalR handshake, not by page navigation.
  // Wait for the server-authoritative guide before probing this room's API state.
  await expect(page.locator('.guide').getByRole('button', { name: /02 Arthur/ })).toBeVisible();
  const initial = await box.api.get('/api/state?room=codec-check');
  expect(initial.ok()).toBeTruthy();
  const state = await initial.json();
  expect(state.playing?.episodeId).toBeTruthy();
  const range = await box.api.get(`/media/${state.playing.episodeId}`, {
    headers: { Range: 'bytes=0-63' },
  });
  expect(range.status()).toBe(206);
  expect(range.headers()['content-range']).toMatch(/^bytes 0-63\/\d+$/);
  expect((await range.body()).length).toBe(64);
  const video = page.locator('video.live');
  await expect
    .poll(() =>
      video.evaluate(
        (element: HTMLVideoElement) => element.readyState >= 2 && element.videoWidth > 0 && !element.paused,
      ),
    )
    .toBeTruthy();
  await video.evaluate((element: HTMLVideoElement) => {
    element.currentTime = 10;
  });
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(8);
  await page
    .locator('.guide')
    .getByRole('button', { name: /03 Movies/ })
    .click();
  await expect(page.locator('.lcd-big')).toContainText('CH 03');
  await expect
    .poll(() =>
      video.evaluateAll((videos: HTMLVideoElement[]) =>
        videos.some(v => v.videoWidth > 0 && v.readyState >= 2 && !v.paused),
      ),
    )
    .toBeTruthy();
});

test('videos put in the VCR play from this browser on their own channel, and eject takes them out', async ({
  page,
  box,
}) => {
  await page.goto(`${box.url}/demo?room=vcr-room`);
  const guide = page.getByRole('region', { name: "What's on" });
  await expect(guide.getByRole('button', { name: /02 Arthur/ })).toBeVisible();

  const uploads: string[] = [];
  page.on('request', request => {
    if (request.method() !== 'GET' || request.url().includes('Home')) uploads.push(request.url());
  });
  await page.locator('input[type=file]:not([webkitdirectory])').setInputFiles({
    name: 'Home movie.mp4',
    mimeType: 'video/mp4',
    buffer: await readFile(join(box.root, 'fixture.mp4')),
  });

  const vcr = guide.getByRole('button', { name: /00 VCR/ });
  await expect(vcr).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('status').filter({ hasText: '1 video on 1 channel' })).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('video.live')
        .evaluateAll(videos =>
          videos.some(
            video => (video as HTMLVideoElement).src.startsWith('blob:') && (video as HTMLVideoElement).videoWidth > 0,
          ),
        ),
    )
    .toBeTruthy();
  expect(uploads.filter(url => !url.includes('/hub/'))).toEqual([]);

  // Another tab on the same TV must not take the tapes away from this one.
  const second = await page.context().newPage();
  await second.goto(`${box.url}/demo?room=vcr-room`);
  await expect(second.getByRole('button', { name: /00 VCR/ })).toBeVisible();
  await second.close();
  await expect(vcr).toHaveAttribute('aria-current', 'true');

  await page.getByRole('button', { name: 'Eject' }).click();
  await expect(vcr).toHaveCount(0);
  await expect(guide.locator('button[aria-current="true"]')).not.toContainText('00 VCR');
});

test('a folder of show folders loads as one channel per show, with loose files on the VCR', async ({ page, box }) => {
  const shows = join(box.root, 'Shows');
  for (const path of [
    'Cheers/Season 1/Pilot.mp4',
    'Cheers/Season 2/Next.mp4',
    'Home videos/Beach.mp4',
    'Loose.mp4',
    'notes.txt',
  ]) {
    await mkdir(dirname(join(shows, path)), { recursive: true });
    await copyFile(join(box.root, 'fixture.mp4'), join(shows, path));
  }
  await page.goto(`${box.url}/demo?room=folder-room`);
  const guide = page.getByRole('region', { name: "What's on" });
  await expect(guide.getByRole('button', { name: /02 Arthur/ })).toBeVisible();

  await page.locator('input[webkitdirectory]').setInputFiles(shows);

  await expect(guide.getByRole('button', { name: /00 VCR/ })).toHaveAttribute('aria-current', 'true');
  await expect(guide.getByRole('button', { name: /Cheers.*2 episodes/ })).toBeVisible();
  await expect(guide.getByRole('button', { name: /Home videos.*1 episode/ })).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: '4 videos on 3 channels; 1 other files skipped' }),
  ).toBeVisible();
});

test('five tapes load and invalid replacements preserve them', async ({ page, box }) => {
  await page.goto(`${box.url}/demo?room=limits-room`);
  await expect(page.getByRole('button', { name: /02 Arthur/ })).toBeVisible();
  const picker = page.locator('input[type=file]:not([webkitdirectory])');
  const buffer = await readFile(join(box.root, 'fixture.mp4'));
  const files = Array.from({ length: 5 }, (_, i) => ({ name: `Tape ${i}.mp4`, mimeType: 'video/mp4', buffer }));
  await picker.setInputFiles(files);
  await expect(page.getByRole('status').filter({ hasText: '5 videos on 1 channel' })).toBeVisible();
  const vcr = page.getByRole('button', { name: /00 VCR/ });
  await expect(vcr).toHaveAttribute('aria-current', 'true');
  await picker.setInputFiles([...files, { ...files[0], name: 'Sixth.mp4' }]);
  await expect(page.getByRole('alert')).toContainText('up to 5');
  await expect(vcr).toHaveAttribute('aria-current', 'true');
  await picker.setInputFiles({ name: 'Broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not video') });
  await expect(page.getByRole('alert')).toContainText('Cannot read');
  await expect(page.getByRole('status').filter({ hasText: '5 videos on 1 channel' })).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('video.live')
        .evaluateAll((videos: HTMLVideoElement[]) => videos.some(v => v.src.startsWith('blob:') && !v.paused)),
    )
    .toBeTruthy();
});

test('cancelled metadata probe releases its URL and keeps the previous tapes', async ({ page, box }) => {
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    const active = new Set<string>();
    Object.assign(window, { tapeUrls: active, stallProbe: false });
    URL.createObjectURL = object => {
      const url = create(object);
      active.add(url);
      return url;
    };
    URL.revokeObjectURL = url => {
      active.delete(url);
      revoke(url);
    };
    const createElement = document.createElement.bind(document);
    document.createElement = ((...args: Parameters<typeof createElement>) => {
      const element = createElement(...args);
      if (args[0] === 'video')
        element.addEventListener('loadedmetadata', event => {
          if ((window as unknown as { stallProbe: boolean }).stallProbe && !element.isConnected)
            event.stopImmediatePropagation();
        });
      return element;
    }) as typeof document.createElement;
  });
  await page.goto(`${box.url}/demo?room=cancel-room`);
  await expect(page.getByRole('button', { name: /02 Arthur/ })).toBeVisible();
  const picker = page.locator('input[type=file]:not([webkitdirectory])');
  const file = { name: 'Tape.mp4', mimeType: 'video/mp4', buffer: await readFile(join(box.root, 'fixture.mp4')) };
  await picker.setInputFiles(file);
  await expect(page.getByRole('status').filter({ hasText: '1 video on 1 channel' })).toBeVisible();
  await page.evaluate(() => {
    Object.assign(window, { stallProbe: true });
  });
  await picker.setInputFiles({ ...file, name: 'Second.mp4' });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Loading cancelled');
  await expect(page.locator('.vcr')).toContainText('1 video on 1 channel');
  await page.getByRole('button', { name: 'Eject', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { tapeUrls: Set<string> }).tapeUrls.size)).toBe(0);
});

test('a 30-minute tape seeks near the end and resumes after channel surfing', async ({ page, box }) => {
  const path = join(box.root, 'Long tape.mp4');
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=blue:size=160x120:rate=1',
    '-t',
    '1800',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    path,
  ]);
  await page.goto(`${box.url}/demo?room=long-tape-room`);
  await expect(page.getByRole('button', { name: /02 Arthur/ })).toBeVisible();
  await page.locator('input[type=file]:not([webkitdirectory])').setInputFiles(path);
  const video = page.locator('video.live');
  await expect
    .poll(() =>
      video.evaluateAll((v: HTMLVideoElement[]) => v.some(x => x.src.startsWith('blob:') && x.duration === 1800)),
    )
    .toBeTruthy();
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 1780;
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(1779);
  // Allow the normal server position report to preserve the seek.
  await page.waitForTimeout(2500);
  await page
    .locator('.guide')
    .getByRole('button', { name: /02 Arthur/ })
    .click();
  await expect(page.locator('.lcd-big')).toContainText('CH 02');
  // The tape stays on screen until Arthur can play. Wait for that cut, so the
  // tape on screen after tuning back is the newly loaded one and not the old deck.
  await expect
    .poll(() => video.evaluateAll((v: HTMLVideoElement[]) => v.length === 1 && v[0].src.includes('/media/')))
    .toBeTruthy();
  await page
    .locator('.guide')
    .getByRole('button', { name: /00 VCR/ })
    .click();
  await expect
    .poll(() =>
      video.evaluateAll(
        (v: HTMLVideoElement[]) => v.length === 1 && v[0].src.startsWith('blob:') && v[0].currentTime > 1779,
      ),
    )
    .toBeTruthy();
  await video.evaluate(
    (v: HTMLVideoElement) =>
      new Promise(resolve => {
        v.addEventListener('seeked', resolve, { once: true });
        v.currentTime = 10;
      }),
  );
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeLessThan(30);
});

test('search engines and link previews find the demo page', async ({ page, box }) => {
  const robots = await page.request.get(`${box.url}/robots.txt`);
  expect(robots.headers()['content-type']).toContain('text/plain');
  const rules = (await robots.text()).split('\n');
  expect(rules).toContain('Allow: /$');
  expect(rules).toContain('Allow: /api/demo$');
  expect(rules).toContain('Disallow: /api/');

  await page.goto(`${box.url}/demo`);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /TV channels/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    'https://rabbitears.nathanzimmerman.com/social-card.png',
  );
  const card = await page.request.get(`${box.url}/social-card.png`);
  expect(card.ok()).toBe(true);
  expect((await card.body()).length).toBeLessThan(300_000);
});

test('the display font arrives as WOFF2', async ({ page, box }) => {
  const font = page.waitForResponse(response => response.url().includes('VT323'));
  await page.goto(`${box.url}/demo`);
  const response = await font;
  expect(response.url()).toMatch(/\.woff2$/);
  expect(response.headers()['content-type']).toBe('font/woff2');
});

test('a mistyped address on the demo points back to the demo', async ({ page, box }) => {
  await page.goto(`${box.url}/demi`);
  await expect(page.getByRole('heading', { name: 'NO SUCH CHANNEL' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to the demo' }).click();
  await expect(page).toHaveURL(`${box.url}/`);
  await expect(page).toHaveTitle(/90s TV/);
});
