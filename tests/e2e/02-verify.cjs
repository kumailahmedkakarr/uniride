const { chromium, BASE, login, text, shot } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  for (const [email, student] of [['ayesha@urs.test', true], ['bilal@urs.test', false]]) {
    const p = await login(b, email);
    console.log(email, 'landed on', p.url());
    if (!p.url().includes('/onboarding/verify')) await p.goto(BASE + '/onboarding/verify');
    const inputs = p.locator('input[type=file]');
    const n = await inputs.count();
    for (let i = 0; i < n; i++) { await inputs.nth(i).setInputFiles('public/icons/icon-512.png'); await p.waitForTimeout(2500); }
    await p.fill('#department', 'Computer Science');
    await p.fill('#program', student ? 'BS Software Engineering' : 'Lecturer');
    if (student) await p.fill('#semester', '5');
    await p.click('button:has-text("Submit for verification")');
    await p.waitForTimeout(3000);
    console.log(email, '=>', (await text(p)).slice(0, 400));
    await shot(p, 'verify-' + email.split('@')[0]);
  }
  await b.close();
})();
