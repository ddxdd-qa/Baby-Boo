CREATE TABLE IF NOT EXISTS baby_entries (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('feeding', 'diaper', 'condition')),
  detail text NOT NULL CHECK (
    (kind = 'feeding' AND detail IN ('ASI kiri', 'ASI kanan', 'ASI kedua sisi', 'ASI perah', 'Susu formula'))
    OR (kind = 'diaper' AND detail IN ('Pipis', 'BAB', 'Pipis dan BAB'))
    OR (kind = 'condition' AND detail IN ('Tenang', 'Aktif', 'Tidur', 'Rewel', 'Lainnya'))
  ),
  happened_at timestamptz NOT NULL,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500)
);
CREATE INDEX IF NOT EXISTS baby_entries_time ON baby_entries (happened_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS baby_entries_kind_time ON baby_entries (kind, happened_at DESC, id DESC);
