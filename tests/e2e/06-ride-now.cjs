// Full Ride Now flow with two real signed-in users in two browsers.
const { chromium, BASE, login, text, shot } = require('./lib.cjs');
const step = (s) => console.log('\n=== ' + s);
(async () => {
  const b = await chromium.launch();
  const mobile = { width: 390, height: 844 };
  const rider = await login(b, 'bilal@urs.test', { geo: { latitude: 30.2010, longitude: 66.9930 }, viewport: mobile, video: true });
  const pax = await login(b, 'ayesha@urs.test', { geo: { latitude: 30.1937, longitude: 66.9886 }, viewport: mobile, video: true });

  step('Rider goes online');
  await rider.goto(BASE + '/rider/online');
  await rider.locator('button[aria-pressed]').click();
  await rider.waitForTimeout(3000);
  await shot(rider, 'e2e-01-rider-online');
  console.log((await text(rider)).match(/(online|offline)[^.]{0,80}/gi)?.slice(0, 3));

  step('Passenger requests a ride');
  await pax.goto(BASE + '/passenger/request');
  await pax.locator('button:has-text("Use my location")').first().click();
  await pax.waitForTimeout(2500);
  const destPresets = pax.locator('select[aria-label^="Where to?"]');
  const opts = await destPresets.locator('option').allInnerTexts();
  await destPresets.selectOption({ label: opts.find((o) => o.includes('Takatu')) });
  await pax.selectOption('#cat', 'bike');
  await pax.waitForTimeout(4000);
  await shot(pax, 'e2e-02-pax-quote');
  console.log('quote =>', (await text(pax)).match(/Rs\.?\s?[\d,.]+[^.]{0,80}/g)?.slice(0, 3), (await text(pax)).match(/\d+ (riders?|drivers?)[^.]{0,40}/gi));
  await pax.click('button:has-text("Request ride")');
  await pax.waitForTimeout(3000);
  await shot(pax, 'e2e-03-pax-searching');
  console.log('searching =>', (await text(pax)).match(/(Finding|Looking|Searching)[^.]{0,100}/i)?.[0]);

  step('Rider sees and accepts the request');
  await rider.waitForSelector('button:has-text("Accept")', { timeout: 30000 });
  await shot(rider, 'e2e-04-rider-request');
  await rider.click('button:has-text("Accept")');
  await rider.waitForURL(/rider\/active/, { timeout: 20000 });
  await shot(rider, 'e2e-05-rider-active');

  step('Passenger is redirected to the live ride');
  await pax.waitForURL(/passenger\/rides\/[0-9a-f-]{36}/, { timeout: 30000 });
  await pax.waitForTimeout(2500);
  await shot(pax, 'e2e-06-pax-matched');
  const codes = await pax.locator('p.font-mono').allInnerTexts();
  console.log('codes on passenger screen =>', codes);
  const [pickup, drop] = codes.map((c) => c.replace(/\D/g, ''));

  step('Rider drives toward pickup; passenger sees real GPS from the rider browser');
  await rider.context().setGeolocation({ latitude: 30.1960, longitude: 66.9900 });
  await rider.waitForTimeout(16000);
  await rider.context().setGeolocation({ latitude: 30.1940, longitude: 66.9888 });
  await pax.waitForTimeout(4000);
  await shot(pax, 'e2e-06b-pax-tracking');
  console.log('tracking =>', (await text(pax)).match(/(Last update|Waiting for the ride provider)[^.]{0,60}/)?.[0]);

  step('Rider confirms pickup with the passenger code');
  await rider.fill('input[aria-label="Trip code"]', '0000');
  await rider.click('button:has-text("Confirm pickup")');
  await rider.waitForTimeout(1500);
  console.log('wrong code =>', (await text(rider)).match(/Incorrect code[^.]*/)?.[0]);
  await rider.fill('input[aria-label="Trip code"]', pickup);
  await rider.click('button:has-text("Confirm pickup")');
  await rider.waitForTimeout(3000);
  await shot(rider, 'e2e-07-rider-picked-up');

  step('Rider completes the trip with the drop-off code and cash');
  await rider.fill('input[aria-label="Trip code"]', drop);
  await rider.locator('label:has-text("in cash from") input').check();
  await rider.click('button:has-text("Complete trip")');
  await rider.waitForTimeout(3000);
  await shot(rider, 'e2e-08-rider-complete');
  console.log('rider =>', (await text(rider)).match(/Trip completed|completed[^.]{0,60}/i)?.[0]);

  step('Passenger sees completion and rates');
  await pax.reload(); await pax.waitForTimeout(2500);
  console.log('pax ride status =>', (await text(pax)).match(/(In progress|Completed)/)?.[0]);
  await pax.click('button[aria-label="5 stars"]');
  await pax.locator('button:has-text("Yes")').first().click().catch(() => {});
  await pax.click('button:has-text("Submit")');
  await pax.waitForTimeout(2500);
  await shot(pax, 'e2e-09-pax-complete');
  console.log('after rating =>', (await text(pax)).match(/(Rate Bilal Ahmed|Thanks[^.]*|rated[^.]*)/i)?.[0]);

  step('Rider is free for the next request');
  await rider.goto(BASE + '/rider/online'); await rider.waitForTimeout(3000);
  await shot(rider, 'e2e-09b-rider-online-again');
  console.log('rider =>', (await text(rider)).match(/(You are online|online)[^.]{0,80}/i)?.[0]);

  await rider.goto(BASE + '/rider/commission'); await rider.waitForTimeout(1500);
  await shot(rider, 'e2e-10-rider-commission');
  console.log('commission =>', (await text(rider)).match(/(Outstanding|Due|due)[^.]{0,120}/g)?.slice(0, 3));
  await rider.context().close(); await pax.context().close();
  await b.close();
})();
