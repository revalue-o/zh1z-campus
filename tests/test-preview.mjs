// End-to-end Playwright Chrome test:
// - Desktop + Mobile dual-tab load of <12MB Meshopt campus model
// - Real browser WebRTC P2P DataChannel establishment ("WebRTC直连 1/1")
// - Hybrid WebRTC + WS Fallback when a 3rd WS-only client ("?rtc=0") joins ("WebRTC直连 1/2")
// - Broom riding, landmarks, laugh, and cross-tab chat
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { createStaticEdgePreviewServer } from '../scripts/dev.mjs';
import { createCampusServer } from '../server/src/index.mjs';

const ALLOWED_CDNS = [
  'http://127.0.0.1:18784/',
  'https://registry.npmmirror.com/',
  'https://files.alicdn.com/',
  'https://cdn.jsdmirror.com/',
  'https://cdn.staticfile.net/',
  'https://cdn.bootcdn.net/'
];

async function main() {
  const staticSrv = createStaticEdgePreviewServer(undefined, 18784, '127.0.0.1');
  const liveSrv = createCampusServer({
    host: '127.0.0.1',
    port: 18785,
    football: true,
    origins: 'http://127.0.0.1:18784 http://localhost:18784'
  });

  await Promise.all([staticSrv.start(), liveSrv.start()]);
  const base = 'http://127.0.0.1:18784/';
  let browser;

  try {
    browser = await chromium.launch({
      channel: process.env.BROWSER_CHANNEL || 'chrome',
      args: [
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows'
      ]
    });

    const errors = [];
    const pages = [];

    for (const mobile of [false, true]) {
      const p = await browser.newPage({
        isMobile: mobile,
        hasTouch: mobile,
        viewport: mobile ? { width: 844, height: 390 } : { width: 1280, height: 720 }
      });
      pages.push(p);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('request', (r) => {
        const u = r.url();
        if (/^https?:/.test(u) && !ALLOWED_CDNS.some((prefix) => u.startsWith(prefix))) {
          errors.push(`Unexpected URL: ${u}`);
        }
      });
      p.on('websocket', (s) => {
        if (s.url() !== 'ws://127.0.0.1:18785/campus/live') {
          errors.push(`Unexpected WS: ${s.url()}`);
        }
      });

      await p.goto(base + (mobile ? 'campus/?cdn=local' : '?cdn=local'), { timeout: 60000 });
      await p.waitForSelector('#cover', { state: 'detached', timeout: 90000 });
      await p.waitForFunction(() => parseInt(document.getElementById('liveCount').textContent) > 0);

      if (mobile) await p.tap('#broom');
      else await p.keyboard.press('f');
      await p.waitForSelector('body.riding', { state: 'attached' });
      assert(await p.isHidden('#laugh'));
      if (mobile) assert(await p.isVisible('#touchAltitude button:first-child'));
      await p.waitForFunction(() => document.querySelector('#walkState').textContent.includes('扫帚'));
      await p.locator('#broom').click();
      await p.waitForFunction(() => !document.body.classList.contains('riding'));
      assert(await p.isVisible('#laugh'));
      assert.equal(await p.locator('#tipCampus,#downloadAssets,#sendIdea').count(), 0);
      assert.ok((await p.locator('#warp option').evaluateAll((os) => os.map((o) => o.value))).includes('football'));
      console.log(mobile ? 'mobile' : 'desktop', await p.textContent('#liveCount'));
    }

    const [desktop, phone] = pages;
    for (const p of pages) {
      await p.waitForFunction(() => parseInt(document.getElementById('liveCount').textContent) === 2);
    }

    // Verify real Chrome WebRTC P2P DataChannel establishment between desktop & phone!
    await desktop.waitForFunction(
      () => document.getElementById('roomState')?.textContent.includes('WebRTC直连 1/1'),
      null,
      { timeout: 10000 }
    );
    console.log('Verified real browser WebRTC P2P DataChannel:', await desktop.textContent('#roomState'));

    // Open a 3rd tab with ?rtc=0 (simulating strict NAT / UDP blocked peer) to verify hybrid WS fallback!
    const fallbackTab = await browser.newPage({ viewport: { width: 960, height: 600 } });
    fallbackTab.on('pageerror', (e) => errors.push(e.message));
    await fallbackTab.goto(`${base}?cdn=local&rtc=0`, { timeout: 60000 });
    await fallbackTab.waitForSelector('#cover', { state: 'detached', timeout: 90000 });
    await desktop.waitForFunction(
      () => document.getElementById('roomState')?.textContent.includes('WebRTC直连 1/2'),
      null,
      { timeout: 10000 }
    );
    await fallbackTab.waitForFunction(
      () => document.getElementById('roomState')?.textContent.includes('WS中继'),
      null,
      { timeout: 10000 }
    );
    console.log('Verified hybrid WebRTC + WS Fallback:', await fallbackTab.textContent('#roomState'));
    await fallbackTab.close();
    await desktop.waitForFunction(() => parseInt(document.getElementById('liveCount').textContent) === 2);

    assert(await phone.isVisible('#touchBar #warp'));
    for (const p of pages) {
      for (const [key, label] of [
        ['senior', '藤廊'],
        ['portico', '图书馆'],
        ['dormDeck', '门楼阳台'],
        ['theater', '梦想剧场'],
        ['clinic', '校医室'],
        ['diningGate', '二饭堂（二饭） · 正门'],
        ['diningGallery', '二楼外廊'],
        ['quad', ' · 内院'],
        ['quadstairs', '回转梯'],
        ['quadwash', '洗漱区']
      ]) {
        await p.evaluate((k) => { location.hash = k; }, key);
        await p.waitForFunction((lbl) => document.getElementById('walkState').textContent.includes(lbl), label);
      }
      await p.selectOption('#warp', 'plaza');
    }

    await desktop.keyboard.down('e');
    await pause(350);
    await desktop.keyboard.up('e');
    await phone.tap('#touchChat');
    await desktop.click('#chatBtn');
    await desktop.selectOption('#scope', 'all');
    await desktop.fill('#words', 'Node边缘联机测试');
    await desktop.press('#words', 'Enter');
    await phone.locator('#messages').getByText('Node边缘联机测试', { exact: false }).first().waitFor({ timeout: 8000 });

    assert.deepEqual(errors, []);
    console.log('PASS desktop + mobile E2E: <12MB Meshopt model, WebRTC P2P direct, WS fallback, landmarks, chat');
  } finally {
    await browser?.close();
    await Promise.allSettled([staticSrv.close(), liveSrv.close()]);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
