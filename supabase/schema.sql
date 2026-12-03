CREATE TABLE public.lokasi_kegiatan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  nama_lokasi text NOT NULL CHECK (btrim(nama_lokasi) <> ''),
  nama_bidang text NOT NULL CHECK (
    nama_bidang IN ('Dayasos', 'Rehsos', 'UPTD PPA', 'KHP2HA', 'P3A', 'PSKB')
  ),
  detail_informasi jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(detail_informasi) = 'object'),
  tahun_kegiatan integer NOT NULL CHECK (tahun_kegiatan BETWEEN 1900 AND 9999),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX lokasi_kegiatan_bidang_tahun_idx
  ON public.lokasi_kegiatan (nama_bidang, tahun_kegiatan DESC);

ALTER TABLE public.lokasi_kegiatan ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.lokasi_kegiatan TO anon, authenticated;

CREATE POLICY "Public can read activity locations"
  ON public.lokasi_kegiatan
  FOR SELECT
  TO anon, authenticated
  USING (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'lokasi_kegiatan'
  ) THEN
    ALTER PUBLICATION supabase_realtime
      ADD TABLE public.lokasi_kegiatan;
  END IF;
END;
$$;

-- Do not store identifying or sensitive case information in detail_informasi.
