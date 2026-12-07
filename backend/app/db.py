from contextlib import contextmanager

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from . import config

SCHEMA = f"""
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL,
  name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  content BYTEA NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_ws ON documents (workspace_id);

CREATE TABLE IF NOT EXISTS chunks (
  id UUID PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL,
  position INTEGER NOT NULL,
  page INTEGER,
  section TEXT,
  line_start INTEGER NOT NULL,
  line_end INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding vector({config.EMBEDDING_DIM}) NOT NULL,
  tsv tsvector GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(section, '') || ' ' || content)
  ) STORED
);
CREATE INDEX IF NOT EXISTS chunks_ws ON chunks (workspace_id);
CREATE INDEX IF NOT EXISTS chunks_tsv ON chunks USING GIN (tsv);
-- Vector search is an exact scan: accurate and fast enough per workspace at MVP size.

CREATE TABLE IF NOT EXISTS components (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  type TEXT NOT NULL,
  UNIQUE (workspace_id, name_key)
);

CREATE TABLE IF NOT EXISTS mentions (
  component_id UUID NOT NULL REFERENCES components(id) ON DELETE CASCADE,
  chunk_id UUID NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
  description TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (component_id, chunk_id)
);

CREATE TABLE IF NOT EXISTS relationships (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL,
  source_id UUID NOT NULL REFERENCES components(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES components(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  evidence TEXT NOT NULL,
  chunk_id UUID NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
  UNIQUE (source_id, target_id, kind, chunk_id)
);
CREATE INDEX IF NOT EXISTS relationships_ws ON relationships (workspace_id);
"""

_pool: ConnectionPool | None = None


def init() -> None:
    global _pool
    if not config.DATABASE_URL:
        raise RuntimeError("DATABASE_URL is not set")
    _pool = ConnectionPool(
        config.DATABASE_URL,
        min_size=1,
        max_size=5,
        kwargs={"row_factory": dict_row},
        check=ConnectionPool.check_connection,
    )
    with connection() as conn:
        conn.execute(SCHEMA)
        # Background jobs do not survive a restart.
        conn.execute(
            "UPDATE documents SET status = 'failed', error = 'Interrupted by a restart. Upload again.' "
            "WHERE status IN ('queued', 'processing')"
        )


def close() -> None:
    if _pool:
        _pool.close()


@contextmanager
def connection():
    """One transaction: commits on success, rolls back on error."""
    assert _pool is not None, "database not initialised"
    with _pool.connection() as conn:
        yield conn


def delete_workspace(workspace_id: str) -> None:
    import uuid
    try:
        ws = str(uuid.UUID(workspace_id))
    except ValueError:
        return
    with connection() as conn:
        conn.execute("DELETE FROM documents WHERE workspace_id = %s", (ws,))
        conn.execute("DELETE FROM components WHERE workspace_id = %s", (ws,))


def purge_old(hours: int = 6) -> None:
    """Drop sessions older than `hours` (keeps the free database small)."""
    with connection() as conn:
        conn.execute("DELETE FROM documents WHERE created_at < now() - make_interval(hours => %s)", (hours,))
        conn.execute(
            "DELETE FROM components c WHERE NOT EXISTS (SELECT 1 FROM mentions m WHERE m.component_id = c.id)"
        )
