CREATE TABLE IF NOT EXISTS public.admin_import_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dataset text NOT NULL CHECK (dataset IN ('routine', 'offers', 'classroom')),
  scope text NOT NULL DEFAULT '*',
  snapshot jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(snapshot) = 'array'),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz
);

CREATE INDEX IF NOT EXISTS admin_import_history_created_idx
  ON public.admin_import_history(created_at DESC);

ALTER TABLE public.admin_import_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_import_history FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_import_history TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.admin_import_history_id_seq TO service_role;
