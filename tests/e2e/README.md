# End-to-end tests against a real local Supabase stack

These scripts drive the real web app in Chromium, using real accounts on a real
Supabase stack (auth, PostgREST, realtime, storage). Nothing is mocked: every
step goes through the same pages and database functions a user would use.

```bash
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta
# put the printed API URL / anon / service_role keys into .env.local (see .env.example)
npx next dev -p 3000
node tests/e2e/01-register.cjs        # admin, passenger (student), rider (staff)
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  -c "insert into user_roles (user_id, role) select id,'super_admin' from profiles where email='admin@urs.test'"
node tests/e2e/02-verify.cjs          # identity documents
node tests/e2e/03-admin-verify.cjs    # admin approves both
node tests/e2e/04-vehicle.cjs         # licence + bike + documents
node tests/e2e/05-pay-approve.cjs     # sandbox fee, admin approves licence and vehicle
node tests/e2e/06-ride-now.cjs        # online → request → accept → live GPS → codes → cash → rating
node tests/e2e/07-auth.cjs            # account system A–Z (31 checks; reads emails from Mailpit)
```

Set `SHOTS=/some/dir` to keep screenshots and screen recordings. Browser
geolocation is set per context to points around BUITEMS City Campus; the GPS
points the passenger sees are the ones the rider's browser actually reported.
Test accounts use `@urs.test` addresses and the password `Password1234` —
local stack only.
