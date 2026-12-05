CREATE TABLE IF NOT EXISTS salon_slots (
  booking_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  PRIMARY KEY (booking_date, start_time)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS push_keys (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  audience TEXT NOT NULL CHECK (audience IN ('admin','customer')),
  booking_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  PRIMARY KEY (audience, booking_id, endpoint),
  CHECK ((audience = 'admin' AND booking_id = 0) OR (audience = 'customer' AND booking_id > 0))
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_held_booking_slots ON bookings(booking_date,start_time)
  WHERE status IN ('pending','confirmed');
CREATE INDEX IF NOT EXISTS idx_bookings_calendar_order ON bookings(booking_date DESC,start_time DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_notifications_audience_id ON notifications(audience,id DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_admin_unread ON notifications(id)
  WHERE audience='admin' AND is_read=0;
CREATE INDEX IF NOT EXISTS idx_notifications_customer_booking ON notifications(audience,booking_id,id DESC);
