-- D1 Database Schema
-- Cloudflare Dashboard에서 D1 데이터베이스 생성 후 이 스키마를 실행하세요

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  size INTEGER NOT NULL,
  mime_type TEXT,
  storage_key TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  password_hash TEXT,
  download_count INTEGER DEFAULT 0,
  max_downloads INTEGER,
  created_at INTEGER DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_expires_at ON files(expires_at);
CREATE INDEX IF NOT EXISTS idx_storage_key ON files(storage_key);

