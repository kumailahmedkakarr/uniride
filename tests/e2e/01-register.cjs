// Registers three real accounts through the UI against a local Supabase stack.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3000';
const SHOT = process.env.SHOTS || '/tmp';
const users = [
  { key: 'admin', name: 'Sana Admin', cat: 'staff', uid: 'EMP-1001', cnic: '54400-1111111-1', email: 'admin@urs.test', phone: '03001111111' },
  { key: 'passenger', name: 'Ayesha Khan', cat: 'student', uid: '55123', cnic: '54400-2222222-2', email: 'ayesha@urs.test', phone: '03002222222' },
  { key: 'rider', name: 'Bilal Ahmed', cat: 'staff', uid: 'EMP-2002', cnic: '54400-3333333-3', email: 'bilal@urs.test', phone: '03003333333' },
];
(async () => {
  const b = await chromium.launch();
  for (const u of users) {
    const p = await b.newPage();
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    await p.goto(BASE + '/register');
    await p.fill('#fullName', u.name);
    await p.selectOption('#category', u.cat);
    await p.selectOption('#campusId', { index: 1 });
    await p.fill('#universityId', u.uid);
    await p.fill('#cnic', u.cnic);
    await p.fill('#email', u.email);
    await p.fill('#phone', u.phone);
    await p.fill('#password', 'Password1234');
    await p.fill('#confirmPassword', 'Password1234');
    await p.setInputFiles('#photo', 'public/icons/icon-512.png');
    await p.check('input[name=acceptTerms]');
    await p.click('button:has-text("Create account")');
    await p.waitForTimeout(4000);
    const txt = (await p.locator('body').innerText()).slice(0, 300).replace(/\s+/g, ' ');
    console.log(u.key, '=>', txt);
    await p.screenshot({ path: `${SHOT}/reg-${u.key}.png`, fullPage: true });
    await p.close();
  }
  await b.close();
})();
