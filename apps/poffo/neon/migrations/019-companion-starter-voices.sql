-- The Companion app uses these profile IDs to pick offline voice samples.
INSERT INTO companion_voice_profile (id, name, reference_id)
VALUES
  ('d13700d4-2a68-4549-8e16-5f2c9c1f6676', '하윤', '96ed4e3f47334430b990df471d0a0268'),
  ('7097cf2c-fd77-478c-8b5c-99cf3210d958', '혜진', '849c4e02d2f347bfafcbf355507f7808'),
  ('cff0c8ef-c461-46f9-b05b-a13e3d31443c', '도현', '117adf85c36c41a792662458db470777')
ON CONFLICT (reference_id) DO NOTHING;
