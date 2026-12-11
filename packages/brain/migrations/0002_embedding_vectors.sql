CREATE EXTENSION IF NOT EXISTS vector;
-- Tamam brain kernel — migration 0002: recall vectors on nodes.
-- Schema-agnostic embeddings so recall works for any node kind the user creates.

CREATE TABLE IF NOT EXISTS knowledge_node_vectors (
  node_id       uuid PRIMARY KEY REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
  dim           integer NOT NULL,
  vec           halfvec(1536) NOT NULL,
  model         text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);
