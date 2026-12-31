-- Lets the API create student numbers, and makes them unique in each school.
-- Only for databases created before this change. Run once, in a transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f db/migrate_student_number.sql
--
-- It stops, and changes nothing, if a school already uses a number twice. To find those:
--   SELECT school_id, lower(student_number), array_agg(student_id) FROM school_enrollments
--   WHERE ended_on IS NULL AND student_number IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1;

ALTER TABLE schools
    ADD COLUMN last_student_number INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX school_enrollments_student_number_key
    ON school_enrollments (school_id, lower(student_number)) WHERE ended_on IS NULL;
