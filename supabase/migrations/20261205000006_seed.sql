-- =====================================================================
-- URS — initial configuration for the BUITEMS pilot.
-- Every value below is editable from the Admin dashboard; nothing here
-- is read from source code at runtime.
-- NOTE: campus coordinates are approximate and MUST be confirmed by the
-- campus admin (Admin → Campuses) before the pilot.
-- =====================================================================

insert into public.campuses (university_name, name, code, city, address, lat, lng) values
  ('BUITEMS', 'City Campus',   'BUITEMS-CITY',   'Quetta', 'BUITEMS City Campus, Quetta', 30.1937, 66.9886),
  ('BUITEMS', 'Takatu Campus', 'BUITEMS-TAKATU', 'Quetta', 'BUITEMS Takatu Campus, Airport Road, Quetta', 30.2715, 66.9390)
on conflict (code) do nothing;

insert into public.vehicle_categories (code, name, default_mileage_kmpl, max_passengers, requires_helmet, requires_seatbelt) values
  ('bike', 'Motorcycle', 40, 1, true, false),
  ('car',  'Car',        12, 4, false, true)
on conflict (code) do nothing;

-- Bike: Rs. 300 one-time (per specification). Car: initial value, set by admin.
insert into public.vehicle_fee_settings (category_code, fee_amount, effective_from) values
  ('bike', 300,  '2026-01-01T00:00:00Z'),
  ('car',  1000, '2026-01-01T00:00:00Z');

insert into public.admin_settings (key, value, description, is_public) values
  ('commission.rate_percent',            '10',      'Platform commission on completed passenger contributions (%)', true),
  ('commission.due_days',                '7',       'Days after a cash trip before commission is due', true),
  ('commission.grace_days',              '3',       'Grace period after the due date before suspension', true),
  ('commission.reminder_days_before',    '2',       'Send a reminder this many days before the due date', true),
  ('commission.auto_suspend',            'true',    'Automatically suspend ride publishing for verified overdue commission', false),
  ('fuel.petrol_price_pkr',              '280',     'Reference petrol price per litre (PKR)', true),
  ('fuel.road_factor',                   '1.3',     'Road distance ≈ straight-line × factor when no map route is available', true),
  ('fuel.max_route_factor',              '2.0',     'Maximum allowed route distance ÷ straight-line distance', true),
  ('booking.max_seats_per_request',      '2',       'Maximum seats a passenger can request at once', true),
  ('booking.max_days_ahead',             '14',      'How far ahead rides can be published (days)', true),
  ('booking.request_expiry_minutes',     '180',     'Pending requests expire after this many minutes', true),
  ('cancellation.provider_cutoff_minutes','60',     'Provider cancellations closer than this to departure are logged as late', true),
  ('cancellation.passenger_cutoff_minutes','30',    'Passenger cancellations closer than this to departure are logged as late', true),
  ('ride.start_window_minutes',          '60',      'A ride can be started this many minutes before departure', true),
  ('location.retention_days',            '30',      'GPS points are deleted after this many days', true),
  ('safety.max_emergency_contacts',      '5',       'Maximum emergency contacts per user', true),
  ('safety.helmet_required',             'true',    'Helmet compliance required for motorcycle rides', true),
  ('safety.seatbelt_required',           'true',    'Seat-belt compliance required for car rides', true),
  ('payments.mode',                      '"sandbox"', 'sandbox = clearly-labelled test payments; live = real gateways', true),
  ('payments.methods',                   '["cash", "digital", "bank_transfer"]', 'Enabled payment methods', true),
  ('app.languages',                      '["en", "ur"]', 'Enabled interface languages', true),
  ('notifications.push_enabled',         'false',   'Send push notifications via Firebase Cloud Messaging', false),
  ('notifications.email_enabled',        'true',    'Send email notifications', false)
on conflict (key) do nothing;
