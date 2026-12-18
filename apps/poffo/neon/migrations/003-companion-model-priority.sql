ALTER TABLE companion_model_settings
  ADD COLUMN IF NOT EXISTS fallback_models jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(fallback_models) = 'array' AND jsonb_array_length(fallback_models) <= 3);
