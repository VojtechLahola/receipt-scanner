CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Only the hash of the cookie is stored, so a leaked table can't be used to log in.
CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE receipts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'needs_review' CHECK (status IN ('needs_review', 'confirmed')),
  merchant     text,
  purchased_on date,
  currency     char(3) NOT NULL,
  total        integer, -- minor units (haléře, cents)
  warnings     text[] NOT NULL DEFAULT '{}',
  raw_text     text NOT NULL,
  image_name   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- The day a receipt counts towards: the purchase date, or the upload day if it is unknown.
  spent_on     date NOT NULL GENERATED ALWAYS AS
                 (COALESCE(purchased_on, (created_at AT TIME ZONE 'UTC')::date)) STORED
);
CREATE INDEX receipts_user_spent_on_idx ON receipts (user_id, spent_on DESC);

CREATE TABLE receipt_items (
  receipt_id uuid NOT NULL REFERENCES receipts (id) ON DELETE CASCADE,
  position   integer NOT NULL,
  name       text NOT NULL,
  quantity   double precision NOT NULL,
  amount     integer NOT NULL, -- line total in minor units, negative for discounts
  category   text NOT NULL CHECK (category IN (
    'groceries', 'drinks', 'household', 'drugstore', 'restaurant',
    'clothing', 'electronics', 'transport', 'health', 'other')),
  PRIMARY KEY (receipt_id, position)
);
