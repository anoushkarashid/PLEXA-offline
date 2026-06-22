CREATE EXTENSION IF NOT EXISTS vector;

-- Semantic cache: avoid re-calling Gemini for equivalent questions.
CREATE TABLE llm_cache (
  id            BIGSERIAL PRIMARY KEY,
  business_date DATE        NOT NULL,
  scope         TEXT        NOT NULL,
  question      TEXT        NOT NULL,
  embedding     VECTOR(768) NOT NULL,
  narrative     TEXT        NOT NULL,
  grounded      BOOLEAN     NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX ON llm_cache USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Operational metadata for the validation gate.
CREATE TABLE validation_log (
  run_id        TEXT        NOT NULL,
  figures_seen  INT         NOT NULL,
  figures_ok    INT         NOT NULL,
  rejected      INT         NOT NULL,
  ts            TIMESTAMPTZ DEFAULT now()
);
