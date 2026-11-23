-- Support multi-gigabyte video/media file sizes (e.g. 3-hour movies > 2.14 GB)
ALTER TABLE files
  ALTER COLUMN size_bytes TYPE BIGINT;
