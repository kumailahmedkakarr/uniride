const { chromium, BASE, login, text, shot } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const p = await login(b, 'admin@urs.test');
  console.log('admin landed', p.url());
  for (const kind of ['students', 'staff']) {
    await p.goto(BASE + '/admin/verification/' + kind);
    await shot(p, 'admin-verify-' + kind);
    const btn = p.locator('button:has-text("Approve")').first();
    if (!(await btn.count())) { console.log(kind, 'no approve button:', (await text(p)).slice(0, 500)); continue; }
    await btn.click();
    await p.click('button:has-text("Confirm")');
    await p.waitForTimeout(2500);
    console.log(kind, '=>', (await text(p)).slice(0, 300));
  }
  await b.close();
})();
