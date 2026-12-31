-- Lets platform admins set an account to inactive.
-- Run once on a database created before this change. Running it again is safe.

BEGIN;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check
    CHECK (status IN ('pending', 'active', 'inactive', 'suspended', 'deleted'));

COMMIT;
