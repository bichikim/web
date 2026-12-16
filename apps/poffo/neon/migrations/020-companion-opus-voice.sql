ALTER TABLE companion_conversation_audio
  ADD COLUMN opus_timeline jsonb,
  ADD CONSTRAINT companion_conversation_audio_opus CHECK (
    opus_timeline IS NULL OR (
      frames IS NOT NULL AND substring(frames FOR 4) = decode('4f676753', 'hex')
      AND jsonb_typeof(opus_timeline) = 'array'
    )
  );
