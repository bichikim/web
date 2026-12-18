CREATE TABLE IF NOT EXISTS companion_model_settings (
  singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  provider text NOT NULL CHECK (provider IN ('openai', 'openrouter')),
  model text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 200)
);
