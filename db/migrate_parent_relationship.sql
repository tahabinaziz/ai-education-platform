-- Lets an invitation save a parent's relationship without a child, for the children assigned later.
-- Only for databases created before this change, after migrate_parent_invitations.sql. Run once, in a transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f db/migrate_parent_relationship.sql

ALTER TABLE invitations
    DROP CONSTRAINT invitations_parent_check,
    ADD CONSTRAINT invitations_parent_check CHECK ((role = 'parent' OR relationship IS NULL) AND (student_id IS NULL OR relationship IS NOT NULL));
