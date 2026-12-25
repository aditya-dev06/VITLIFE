-- Private Supabase Storage bucket for VIT Life chat media (3.5 MB limit)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-media',
  'chat-media',
  false,
  3700000,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'application/pdf',
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Dedicated Postgres metadata table for chat media (keeps MongoDB Atlas tiny)
CREATE TABLE IF NOT EXISTS public.chat_media (
  media_id text PRIMARY KEY,
  channel text,
  owner_email text NOT NULL,
  content_type text NOT NULL,
  file_name text,
  size_bytes integer NOT NULL DEFAULT 0,
  bucket text NOT NULL DEFAULT 'chat-media',
  object_path text NOT NULL,
  blur_thumbnail text,
  encrypted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_media_channel_created_at
  ON public.chat_media (channel, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_media_owner_email
  ON public.chat_media (owner_email);

-- Strict RLS: deny direct anon/authenticated access; Express backend uses service_role
ALTER TABLE public.chat_media ENABLE ROW LEVEL SECURITY;
