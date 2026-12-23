-- v2: per-user theme (NULL = follow agency default) and agency default theme
ALTER TABLE users    ADD COLUMN IF NOT EXISTS theme         text CHECK (theme         IN ('light','dark','device'));
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS default_theme text NOT NULL DEFAULT 'device' CHECK (default_theme IN ('light','dark','device'));
