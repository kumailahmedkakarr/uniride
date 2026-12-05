-- Continues the state left by 10_end_to_end.sql (same database).
select t.login('c0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_get_cnic_ciphertext('b0000000-0000-0000-0000-000000000001', 'curiosity only here')$$, 'Super admin');
select t.expect_error($$select public.admin_broadcast(null, 'all', 'Hello', 'World!!')$$, 'Super admin');
select t.logout();
select t.login('e0000000-0000-0000-0000-000000000001');
select t.eq(public.admin_broadcast((select id from public.campuses where code = 'BUITEMS-TAKATU'), 'all', 'Takatu notice', 'Road closed today'), 1, 'campus broadcast scoped');
select t.expect_error($$select public.admin_broadcast((select id from public.campuses where code = 'BUITEMS-CITY'), 'all', 'x notice', 'not mine!!')$$, 'Not authorised');
select t.eq((select count(*) from public.admin_campus_breakdown()), 1::bigint, 'campus admin sees own campus only');
select t.logout();
select t.login('a0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_get_cnic_ciphertext('b0000000-0000-0000-0000-000000000001', 'short')$$, 'reason');
select t.eq(public.admin_get_cnic_ciphertext('b0000000-0000-0000-0000-000000000001', 'Police verification request #12'), 'ciphertext', 'super admin reveal');
select t.logout();
select t.eq((select count(*) from public.audit_logs where action = 'cnic_revealed'), 1::bigint, 'reveal audited');
\echo admin extras ok
