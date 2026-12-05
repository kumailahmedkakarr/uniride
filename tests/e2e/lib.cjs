const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3000';
const SHOT = process.env.SHOTS || '/tmp';
const QUETTA_CITY = { latitude: 30.2028, longitude: 66.9985 }; // near BUITEMS City Campus
async function login(browser, email, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 900 }, geolocation: opts.geo, permissions: opts.geo ? ['geolocation'] : [], ...(opts.video ? { recordVideo: { dir: SHOT + '/video', size: opts.viewport || { width: 1280, height: 900 } } } : {}), ...(opts.device || {}) });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(`[${email}] pageerror`, e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log(`[${email}] console`, m.text().slice(0, 200)); });
  await p.goto(BASE + '/login');
  await p.fill('input[name=email]', email);
  await p.fill('input[name=password]', 'Password1234');
  await p.click('button:has-text("Sign in")');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
  return p;
}
const text = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
const shot = (p, name) => p.screenshot({ path: `${SHOT}/${name}.png`, fullPage: true });
module.exports = { chromium, BASE, SHOT, login, text, shot, QUETTA_CITY };
