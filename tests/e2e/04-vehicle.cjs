const { chromium, BASE, login, text, shot } = require('./lib.cjs');
const IMG = 'public/icons/icon-512.png';
(async () => {
  const b = await chromium.launch();
  const p = await login(b, 'bilal@urs.test');
  // 1. Driving licence
  await p.goto(BASE + '/rider/profile');
  await p.locator('input[type=file]').last().setInputFiles(IMG);
  await p.waitForTimeout(2500);
  await p.fill('#num', 'QTA-DL-778899');
  await p.fill('input[name=exp]', '2029-06-30');
  await p.click('button:has-text("Submit licence for review")');
  await p.waitForTimeout(2500);
  console.log('licence =>', (await text(p)).match(/licen[^.]{0,120}/gi)?.slice(0, 4));
  // 2. Vehicle
  await p.goto(BASE + '/rider/vehicles/new');
  await p.selectOption('#category_code', 'bike');
  await p.fill('#plate_number', 'QA-7781');
  await p.fill('#make', 'Honda'); await p.fill('#model', 'CD 70');
  await p.fill('#model_year', '2022'); await p.fill('#color', 'Red');
  await p.click('button:has-text("Save and continue")');
  await p.waitForURL(/\/rider\/vehicles\/[0-9a-f-]{36}/, { timeout: 20000 });
  console.log('vehicle page', p.url());
  const files = p.locator('input[type=file]');
  for (let i = 0; i < 2; i++) { await files.nth(i).setInputFiles(IMG); await p.waitForTimeout(3000); }
  await p.waitForTimeout(1500);
  await shot(p, 'vehicle-docs');
  console.log('after docs =>', (await text(p)).slice(0, 600));
  const pay = p.locator('button:has-text("Pay Rs")');
  if (await pay.count()) {
    await pay.click();
    await p.waitForURL(/payments\/sandbox/, { timeout: 20000 });
    await shot(p, 'sandbox-pay');
    console.log('sandbox =>', (await text(p)).slice(0, 500));
  }
  await b.close();
})();
