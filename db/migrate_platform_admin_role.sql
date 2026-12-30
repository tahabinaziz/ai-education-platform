-- Renames the platform role admin to platform_admin.
-- Deploy the backend that knows platform_admin first. Only for databases created before
-- this change. Run once, in a transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f db/migrate_platform_admin_role.sql

ALTER TABLE users DROP CONSTRAINT users_platform_role_check;

UPDATE users SET platform_role = 'platform_admin' WHERE platform_role = 'admin';

ALTER TABLE users
    ADD CONSTRAINT users_platform_role_check
        CHECK (platform_role IN ('platform_admin', 'school_admin', 'parent', 'teacher', 'student'));
