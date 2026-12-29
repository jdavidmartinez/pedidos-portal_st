CREATE TABLE IF NOT EXISTS restaurant_settings (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  whatsapp_number TEXT NOT NULL CHECK (whatsapp_number ~ '^[1-9][0-9]{7,14}$'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES auth_users(id) ON DELETE SET NULL
);

INSERT INTO restaurant_settings (id, whatsapp_number)
VALUES (1, '573213166885')
ON CONFLICT (id) DO NOTHING;
