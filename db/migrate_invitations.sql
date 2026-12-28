-- Lets invitations invite parents and records when they are accepted.
-- Only for databases created before this change. Run once, in a transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f db/migrate_invitations.sql

ALTER TABLE invitations
    DROP CONSTRAINT invitations_role_check,
    ADD COLUMN student_id INTEGER,
    ADD COLUMN relationship VARCHAR(20),
    ADD COLUMN accepted_at TIMESTAMPTZ,
    ADD CONSTRAINT invitations_role_check CHECK (role IN ('school_admin', 'teacher', 'parent')),
    ADD CONSTRAINT invitations_relationship_check CHECK (relationship IN ('mother', 'father', 'guardian')),
    ADD CONSTRAINT invitations_parent_check CHECK ((role = 'parent') = (student_id IS NOT NULL AND relationship IS NOT NULL)),
    ADD CONSTRAINT invitations_student_id_fkey FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE;
