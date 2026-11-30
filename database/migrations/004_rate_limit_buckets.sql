-- Shared auth rate-limit counters for horizontally scaled/serverless instances.
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_hash       text NOT NULL CHECK (bucket_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz NOT NULL,
  hits              integer NOT NULL CHECK (hits > 0),
  expires_at        timestamptz NOT NULL,
  PRIMARY KEY (bucket_hash, window_started_at)
);

CREATE INDEX IF NOT EXISTS rate_limit_buckets_expires_at_idx
  ON rate_limit_buckets (expires_at);
