-- Lets an account be a school_admin. Only for databases created before this change. Run once:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f db/migrate_school_admin_role.sql

ALTER TABLE users
    DROP CONSTRAINT users_platform_role_check,
    ADD CONSTRAINT users_platform_role_check
        CHECK (platform_role IN ('admin', 'school_admin', 'parent', 'teacher', 'student'));
