-- Keep reviewed historical copies recoverable and their old Axis UIDs routable.
-- Applying this schema does not archive existing tasks.
ALTER TABLE items ADD COLUMN axis_duplicate_of TEXT;
CREATE INDEX items_axis_canonical_idx ON items(user_id, axis_uid)
  WHERE axis_uid IS NOT NULL AND axis_duplicate_of IS NULL;

CREATE VIEW axis_canonical_assignment_keys AS
SELECT k.user_id, k.identity_key, coalesce(i.axis_duplicate_of, k.item_id) AS item_id
FROM axis_assignment_keys AS k JOIN items AS i ON i.id = k.item_id AND i.user_id = k.user_id;

CREATE TABLE axis_duplicate_archive (
  run_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  duplicate_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  canonical_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  archived_at TEXT NOT NULL,
  restored_at TEXT,
  PRIMARY KEY (run_id, duplicate_id),
  CHECK (duplicate_id <> canonical_id)
);
CREATE INDEX axis_duplicate_archive_canonical ON axis_duplicate_archive(canonical_id);

CREATE TRIGGER axis_duplicate_archive_insert AFTER INSERT ON axis_duplicate_archive BEGIN
  UPDATE items SET deleted_at = NEW.archived_at, axis_duplicate_of = NEW.canonical_id, sync_revision = sync_revision + 1
    WHERE id = NEW.duplicate_id AND user_id = NEW.user_id AND source = 'axis'
      AND axis_uid IS NOT NULL AND axis_missing = 1 AND deleted_at IS NULL AND axis_duplicate_of IS NULL
      AND NOT EXISTS (SELECT 1 FROM axis_duplicate_archive AS a WHERE a.canonical_id = NEW.duplicate_id AND a.restored_at IS NULL)
      AND EXISTS (SELECT 1 FROM items AS keeper WHERE keeper.id = NEW.canonical_id AND keeper.user_id = NEW.user_id
        AND keeper.source = 'axis' AND keeper.axis_uid IS NOT NULL AND keeper.deleted_at IS NULL AND keeper.axis_duplicate_of IS NULL
        AND keeper.class_id IS items.class_id AND keeper.type = items.type AND keeper.title = items.title
        AND keeper.due_date IS items.due_date AND keeper.due_time IS items.due_time AND keeper.notes = items.notes
        AND keeper.completed = items.completed);
  SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'Invalid Axis archive mapping') END;
END;

CREATE TRIGGER axis_duplicate_archive_restore AFTER UPDATE OF restored_at ON axis_duplicate_archive
WHEN OLD.restored_at IS NULL AND NEW.restored_at IS NOT NULL BEGIN
  UPDATE items SET deleted_at = NULL, axis_duplicate_of = NULL, sync_revision = sync_revision + 1
    WHERE id = OLD.duplicate_id AND user_id = OLD.user_id AND axis_duplicate_of = OLD.canonical_id AND deleted_at = OLD.archived_at;
  SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'Axis archive mapping changed') END;
END;
