-- Notes are financial history: DELETE performs a soft delete so an accidental
-- removal never destroys the audit trail. All reads filter deleted_at IS NULL.
ALTER TABLE notes ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS notes_active_transaction_date_idx
  ON notes (transaction_date DESC)
  WHERE deleted_at IS NULL;
