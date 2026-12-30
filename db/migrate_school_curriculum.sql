-- Gives each school one curriculum.
-- Only for databases created before this change. Run once, in a transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f db/migrate_school_curriculum.sql

ALTER TABLE schools
    ADD COLUMN curriculum_id INTEGER,
    ADD CONSTRAINT schools_curriculum_id_fkey FOREIGN KEY (curriculum_id) REFERENCES curricula (id);

-- Schools with classes get the curriculum of their classes' grades. The others
-- stay empty until a platform admin chooses one.
UPDATE schools SET curriculum_id = used.curriculum_id
FROM (
    SELECT c.school_id, min(g.curriculum_id) AS curriculum_id
    FROM classes c JOIN grades g ON g.id = c.grade_id
    GROUP BY c.school_id
    HAVING count(DISTINCT g.curriculum_id) = 1
) used
WHERE used.school_id = schools.id;
