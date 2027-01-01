-- Lets a school invite a parent without a child, and records who accepted an invitation.
-- Only for databases created before this change. Run once, in a transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f db/migrate_parent_invitations.sql

ALTER TABLE invitations
    ADD COLUMN accepted_by INTEGER,
    ADD CONSTRAINT invitations_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES users (id) ON DELETE SET NULL,
    DROP CONSTRAINT invitations_parent_check,
    ADD CONSTRAINT invitations_parent_check CHECK ((student_id IS NULL) = (relationship IS NULL) AND (role = 'parent' OR student_id IS NULL));

-- Parents who joined before and are still linked to the child in their invitation.
UPDATE invitations SET accepted_by = l.parent_user_id
FROM guardian_links l JOIN users u ON u.id = l.parent_user_id
WHERE invitations.role = 'parent' AND invitations.accepted_at IS NOT NULL
    AND l.student_id = invitations.student_id AND lower(u.email) = invitations.email;
