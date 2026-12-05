// Account system A–Z against a local Supabase stack with email confirmation ON.
// Emails are read from the stack's Mailpit inbox (http://127.0.0.1:54324).
const { chromium, BASE, text, shot } = require('./lib.cjs');
const MAIL = process.env.MAILPIT || 'http://127.0.0.1:54324';
let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };
const RUN = Date.now().toString().slice(-6);
const d = (n) => String(n).padStart(7, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function latestLink(to, kind) {
  for (let i = 0; i < 20; i++) {
    const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('to:' + to)}&limit=1`)).json();
    const m = r.messages?.[0];
    if (m && (!kind || m.Subject.toLowerCase().includes(kind))) {
      const full = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json();
      const link = (full.HTML.match(/href="([^"]+)"/) || [])[1];
      if (link) return { subject: m.Subject, link: link.replace(/&amp;/g, '&') };
    }
    await sleep(500);
  }
  throw new Error('no email for ' + to);
}
const clearMail = () => fetch(`${MAIL}/api/v1/messages`, { method: 'DELETE' });

async function register(page, u) {
  await page.goto(BASE + '/register');
  await page.fill('#fullName', u.name);
  await page.selectOption('#category', u.cat || 'student');
  await page.selectOption('#campusId', { index: 1 });
  await page.fill('#universityId', u.uid); await page.fill('#cnic', u.cnic);
  await page.fill('#email', u.email); await page.fill('#phone', u.phone);
  await page.fill('#password', u.pw || 'Password1234'); await page.fill('#confirmPassword', u.pw2 || u.pw || 'Password1234');
  await page.setInputFiles('#photo', 'public/icons/icon-512.png');
  await page.check('input[name=acceptTerms]');
  await page.click('button:has-text("Create account")');
  await page.waitForTimeout(3000);
  return text(page);
}
async function signIn(page, email, pw) {
  await page.goto(BASE + '/login');
  await page.fill('#email', email); await page.fill('#password', pw);
  await page.click('button:has-text("Sign in")');
  await page.waitForTimeout(3000);
}

(async () => {
  await clearMail();
  const b = await chromium.launch();
  const ctx = await b.newContext(); const p = await ctx.newPage();
  const zara = { name: 'Zara Baloch', uid: 'Z' + RUN, cnic: `54400-${d(RUN)}-4`, email: `zara${RUN}@urs.test`, phone: '03004444444' };

  console.log('\n# Registration validation');
  let t = await register(p, { ...zara, pw: 'short' });
  ok(/at least 10 characters/i.test(t), 'weak password rejected');
  t = await register(p, { ...zara, pw2: 'Different123' });
  ok(/Passwords do not match/.test(t), 'mismatched confirmation rejected');
  t = await register(p, { ...zara, cnic: '12345' });
  ok(/13 digits/.test(t), 'malformed CNIC rejected');
  t = await register(p, { ...zara, phone: '12345' });
  ok(/valid Pakistani mobile/.test(t), 'invalid phone rejected');

  console.log('\n# Duplicate identity');
  t = await register(p, { name: 'Fake Ayesha', uid: '99999', cnic: '54400-2222222-2', email: `fake${RUN}@urs.test`, phone: '03009999999' });
  ok(/already exists or is under review/.test(t), 'verified CNIC cannot register again');
  t = await register(p, { name: 'Fake Two', uid: '55123', cnic: `54403-${d(RUN)}-8`, email: `fakeb${RUN}@urs.test`, phone: '03008888888' });
  ok(/already exists or is under review/.test(t), 'verified CMS ID cannot register again');

  console.log('\n# Sign-up with email confirmation');
  t = await register(p, zara);
  ok(t.includes(`sent a confirmation link to ${zara.email}`), 'register asks to confirm email');
  t = await register(p, { ...zara, cnic: `54402-${d(RUN)}-4`, uid: 'Y' + RUN });
  ok(/already registered/i.test(t), 'same email cannot register twice');
  await signIn(p, zara.email, 'Password1234');
  ok(/confirm your email first/i.test(await text(p)), 'unconfirmed user cannot sign in');
  await clearMail();
  await p.click('button:has-text("Resend confirmation email")'); await p.waitForTimeout(2000);
  ok(/new confirmation link was sent/i.test(await text(p)), 'resend confirmation works');
  const confirm = await latestLink(zara.email);
  console.log('      email:', confirm.subject);
  await p.goto(confirm.link); await p.waitForTimeout(3000);
  ok(/onboarding\/verify/.test(p.url()), `confirm link signs in and opens verification (${new URL(p.url()).pathname})`);
  await shot(p, 'auth-01-confirmed');

  console.log('\n# Cross-device confirmation (link opened in another browser)');
  const p2c = await b.newContext(); const p2 = await p2c.newPage();
  const omar = { name: 'Omar Khan', uid: 'O' + RUN, cnic: `54401-${d(RUN)}-5`, email: `omar${RUN}@urs.test`, phone: '03005555555' };
  await clearMail(); await register(p2, omar);
  const omarLink = await latestLink(omar.email);
  const other = await (await b.newContext()).newPage();
  await other.goto(omarLink.link); await other.waitForTimeout(3000);
  ok(/onboarding\/verify/.test(other.url()), `link opened on another device confirms and signs in (${new URL(other.url()).pathname})`);

  console.log('\n# Sign in / out and route protection');
  const anon = await (await b.newContext()).newPage();
  await anon.goto(BASE + '/passenger/bookings');
  ok(/\/login\?next=%2Fpassenger%2Fbookings/.test(anon.url()), 'signed-out user is sent to login with next=');
  await anon.fill('#email', 'ayesha@urs.test'); await anon.fill('#password', 'WrongPassword1');
  await anon.click('button:has-text("Sign in")'); await anon.waitForTimeout(2500);
  ok(/Incorrect email or password/.test(await text(anon)), 'wrong password rejected without revealing which part');
  await anon.fill('#password', 'Password1234'); await anon.click('button:has-text("Sign in")');
  await anon.waitForURL(/\/passenger\/bookings/, { timeout: 30000 }).catch(() => {});
  ok(/\/passenger\/bookings/.test(anon.url()), 'after sign-in returns to the page they wanted');
  await anon.goto(BASE + '/login'); await anon.waitForTimeout(1000);
  ok(!/\/login/.test(new URL(anon.url()).pathname), 'signed-in user visiting /login goes to dashboard');
  await anon.locator('form[action="/auth/signout"] button').first().click(); await anon.waitForTimeout(2500);
  ok(/\/login/.test(anon.url()), 'sign out works');
  await anon.goto(BASE + '/passenger'); await anon.waitForTimeout(1000);
  ok(/\/login/.test(anon.url()), 'after sign out protected pages are closed');

  console.log('\n# Forgot password');
  await clearMail();
  const f = await (await b.newContext()).newPage();
  await f.goto(BASE + '/login'); await f.click('a:has-text("Forgot password?")'); await f.waitForURL(/forgot-password/);
  await f.fill('#email', zara.email); await f.click('button:has-text("Send reset link")'); await f.waitForTimeout(2000);
  ok(/Check your email/.test(await text(f)), 'reset request accepted');
  await f.goto(BASE + '/forgot-password'); await f.fill('#email', 'nobody@urs.test'); await f.click('button:has-text("Send reset link")'); await f.waitForTimeout(2000);
  ok(/Check your email/.test(await text(f)), 'unknown email gets the same answer (no account probing)');
  const reset = await latestLink(zara.email);
  console.log('      email:', reset.subject);
  // Open the email on a different device (fresh browser), as people usually do.
  const phone = await (await b.newContext()).newPage();
  await phone.goto(reset.link); await phone.waitForTimeout(3000);
  ok(/\/reset-password/.test(phone.url()) && /Set a new password/.test(await text(phone)), 'reset link opened on another device shows "Set a new password"');
  await f.close();
  await shot(phone, 'auth-02-reset');
  await phone.fill('#password', 'NewPassword99'); await phone.fill('#confirm', 'NewPassword98'); await phone.click('button:has-text("Save new password")'); await phone.waitForTimeout(800);
  ok(/do not match/.test(await text(phone)), 'reset rejects mismatched passwords');
  await phone.fill('#password', 'weak'); await phone.fill('#confirm', 'weak'); await phone.click('button:has-text("Save new password")'); await phone.waitForTimeout(800);
  ok(/at least 10/.test(await text(phone)), 'reset rejects weak password');
  await phone.fill('#password', 'NewPassword99'); await phone.fill('#confirm', 'NewPassword99'); await phone.click('button:has-text("Save new password")'); await phone.waitForTimeout(3000);
  ok(!/reset-password/.test(phone.url()), `new password saved, moved on to ${new URL(phone.url()).pathname}`);
  const g = await (await b.newContext()).newPage();
  await signIn(g, zara.email, 'Password1234');
  ok(/Incorrect email or password/.test(await text(g)), 'old password no longer works');
  await g.fill('#password', 'NewPassword99'); await g.click('button:has-text("Sign in")'); await g.waitForTimeout(3000);
  ok(!/\/login/.test(new URL(g.url()).pathname), 'new password works');
  const reuse = await (await b.newContext()).newPage();
  await reuse.goto(reset.link); await reuse.waitForTimeout(2500);
  ok(/\/login/.test(reuse.url()) && /invalid or has expired/.test(await text(reuse)), 'a used reset link does not work a second time');

  console.log('\n# Change password from profile');
  await g.goto(BASE + '/passenger/profile'); await g.waitForTimeout(2000);
  await g.fill('#currentPw', 'WrongOne123'); await g.fill('#pw', 'Another12345'); await g.fill('#pw2', 'Another12345');
  await g.click('button:has-text("Change password")'); await g.waitForTimeout(2500);
  ok(/Current password is incorrect/.test(await text(g)), 'wrong current password blocks the change');
  await g.fill('#currentPw', 'NewPassword99'); await g.fill('#pw', 'Another12345'); await g.fill('#pw2', 'Another00000');
  await g.click('button:has-text("Change password")'); await g.waitForTimeout(800);
  ok(/do not match/.test(await text(g)), 'mismatched new passwords blocked');
  await g.fill('#currentPw', 'NewPassword99'); await g.fill('#pw', 'Another12345'); await g.fill('#pw2', 'Another12345');
  await g.click('button:has-text("Change password")'); await g.waitForTimeout(3000);
  ok(/Password updated/.test(await text(g)), 'password changed');
  await shot(g, 'auth-03-profile');

  console.log('\n# Pages');
  await g.goto(BASE + '/no-such-page');
  ok(/Page not found/.test(await text(g)), 'friendly 404 page');

  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
