-- Shared fixed-window counters for rate limiting across serverless instances.
CREATE TABLE rate_limit_buckets (
  key_hash   text PRIMARY KEY CHECK (key_hash ~ '^[a-f0-9]{64}$'),
  hit_count  integer NOT NULL CHECK (hit_count >= 0),
  expires_at timestamptz NOT NULL
);

CREATE INDEX rate_limit_buckets_expires_at_idx ON rate_limit_buckets (expires_at);
