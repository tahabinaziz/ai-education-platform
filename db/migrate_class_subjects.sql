-- Adds the subjects of each class.
-- Only for databases created before this change. Run once, in a transaction:
--   psql --single-transaction -v ON_ERROR_STOP=1 -f db/migrate_class_subjects.sql

-- What a class studies, and who teaches it.
CREATE TABLE class_subjects (
    class_id INTEGER NOT NULL,
    syllabus_id INTEGER NOT NULL,
    teacher_id INTEGER,                    -- empty until a teacher is chosen
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (class_id, syllabus_id),
    CONSTRAINT class_subjects_class_id_fkey FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
    CONSTRAINT class_subjects_syllabus_id_fkey FOREIGN KEY (syllabus_id) REFERENCES syllabuses (id),  -- no cascade: a syllabus in use cannot be deleted
    -- The teacher must be in the class. Removing them from it empties teacher_id.
    CONSTRAINT class_subjects_teacher_fkey FOREIGN KEY (class_id, teacher_id) REFERENCES class_teachers (class_id, user_id) ON DELETE SET NULL (teacher_id)
);
