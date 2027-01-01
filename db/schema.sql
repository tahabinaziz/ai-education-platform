-- AI Education Assessment Platform (PostgreSQL)
-- Run once on an empty database.

-- ========== USERS AND SCHOOLS ==========

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,        -- save the hash, not the real password
    full_name VARCHAR(80) NOT NULL,
    platform_role VARCHAR(30) CHECK (platform_role IN ('platform_admin', 'school_admin', 'parent', 'teacher', 'student')),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'inactive', 'suspended', 'deleted')),  -- only active users can log in
    profile_pic VARCHAR(255),
    created_on TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE curricula (
    id SERIAL PRIMARY KEY,
    code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL UNIQUE,
    education_system VARCHAR(100),
    created_on TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE schools (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    country_code CHAR(2) NOT NULL,
    timezone VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended')),
    curriculum_id INTEGER,                 -- the one curriculum the school teaches; empty until it is chosen
    last_student_number INTEGER NOT NULL DEFAULT 0,  -- the last number created for a student: 7 is S-007
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT schools_curriculum_id_fkey FOREIGN KEY (curriculum_id) REFERENCES curricula (id)  -- no cascade: a curriculum in use cannot be deleted
);

CREATE TABLE school_memberships (
    id SERIAL PRIMARY KEY,
    school_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('school_admin', 'teacher')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ,
    CONSTRAINT school_memberships_school_id_fkey FOREIGN KEY (school_id) REFERENCES schools (id) ON DELETE CASCADE,
    CONSTRAINT school_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE invitations (
    id SERIAL PRIMARY KEY,
    school_id INTEGER NOT NULL,
    email VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('school_admin', 'teacher', 'parent')),
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    student_id INTEGER,                    -- the child; only for a parent, and empty if the school assigns the children later
    relationship VARCHAR(20) CHECK (relationship IN ('mother', 'father', 'guardian')),
    accepted_at TIMESTAMPTZ,               -- empty until the invitation is accepted
    accepted_by INTEGER,                   -- the user who accepted it; this is how a parent without children belongs to a school
    CONSTRAINT invitations_parent_check CHECK ((role = 'parent' OR relationship IS NULL) AND (student_id IS NULL OR relationship IS NOT NULL)),
    CONSTRAINT invitations_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT invitations_school_id_fkey FOREIGN KEY (school_id) REFERENCES schools (id) ON DELETE CASCADE
);

-- ========== CURRICULUM ==========

CREATE TABLE curriculum_versions (
    id SERIAL PRIMARY KEY,
    curriculum_id INTEGER NOT NULL,
    label VARCHAR(50) NOT NULL,
    valid_from DATE NOT NULL,
    valid_to DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'retired')),
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (curriculum_id, label),
    CONSTRAINT curriculum_versions_curriculum_id_fkey FOREIGN KEY (curriculum_id) REFERENCES curricula (id) ON DELETE CASCADE
);

CREATE TABLE grades (
    id SERIAL PRIMARY KEY,
    curriculum_id INTEGER NOT NULL,
    code VARCHAR(30) NOT NULL,
    name VARCHAR(50) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (curriculum_id, code),
    UNIQUE (curriculum_id, name),
    CONSTRAINT grades_curriculum_id_fkey FOREIGN KEY (curriculum_id) REFERENCES curricula (id) ON DELETE CASCADE
);

CREATE TABLE subjects (
    id SERIAL PRIMARY KEY,
    code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL UNIQUE,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE syllabuses (
    id SERIAL PRIMARY KEY,
    curriculum_version_id INTEGER NOT NULL,
    grade_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    subject_code VARCHAR(30),
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'retired')),
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (curriculum_version_id, grade_id, subject_id, language),
    CONSTRAINT syllabuses_curriculum_version_id_fkey FOREIGN KEY (curriculum_version_id) REFERENCES curriculum_versions (id) ON DELETE CASCADE,
    CONSTRAINT syllabuses_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES grades (id) ON DELETE CASCADE,
    CONSTRAINT syllabuses_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES subjects (id)  -- no cascade: a subject in use cannot be deleted
);

CREATE TABLE syllabus_units (
    id SERIAL PRIMARY KEY,
    syllabus_id INTEGER NOT NULL,
    parent_unit_id INTEGER,                -- the unit this one is inside; empty for a chapter
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('chapter', 'topic', 'subtopic')),
    title VARCHAR(200) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT syllabus_units_syllabus_id_fkey FOREIGN KEY (syllabus_id) REFERENCES syllabuses (id) ON DELETE CASCADE,
    CONSTRAINT syllabus_units_parent_unit_id_fkey FOREIGN KEY (parent_unit_id) REFERENCES syllabus_units (id) ON DELETE CASCADE
);

CREATE TABLE learning_objectives (
    id SERIAL PRIMARY KEY,
    unit_id INTEGER NOT NULL,
    code VARCHAR(30),
    description TEXT NOT NULL,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (unit_id, code),
    CONSTRAINT learning_objectives_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES syllabus_units (id) ON DELETE CASCADE
);

CREATE TABLE objective_prerequisites (
    objective_id INTEGER NOT NULL,
    prerequisite_id INTEGER NOT NULL,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (objective_id, prerequisite_id),
    CONSTRAINT objective_prerequisites_objective_id_fkey FOREIGN KEY (objective_id) REFERENCES learning_objectives (id) ON DELETE CASCADE,
    CONSTRAINT objective_prerequisites_prerequisite_id_fkey FOREIGN KEY (prerequisite_id) REFERENCES learning_objectives (id) ON DELETE CASCADE
);

-- ========== STUDENTS AND PARENTS ==========

CREATE TABLE students (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(80) NOT NULL,
    birth_year SMALLINT,
    grade_id INTEGER NOT NULL,
    school_name VARCHAR(150),
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT students_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES grades (id)  -- no cascade: a grade in use cannot be deleted
);

-- Added here because invitations is created before students.
ALTER TABLE invitations
    ADD CONSTRAINT invitations_student_id_fkey FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE;

CREATE TABLE guardian_links (
    id SERIAL PRIMARY KEY,
    parent_user_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    relationship VARCHAR(20) NOT NULL CHECK (relationship IN ('mother', 'father', 'guardian')),
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (parent_user_id, student_id),
    CONSTRAINT guardian_links_parent_user_id_fkey FOREIGN KEY (parent_user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT guardian_links_student_id_fkey FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
);

CREATE TABLE student_claim_codes (
    id SERIAL PRIMARY KEY,
    student_id INTEGER NOT NULL,
    code_hash VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_by INTEGER,                       -- empty until a parent uses the code
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT student_claim_codes_student_id_fkey FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT student_claim_codes_used_by_fkey FOREIGN KEY (used_by) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE consents (
    id SERIAL PRIMARY KEY,
    student_id INTEGER NOT NULL,
    given_by INTEGER NOT NULL,
    basis VARCHAR(20) NOT NULL CHECK (basis IN ('parent', 'school')),
    policy_version VARCHAR(20) NOT NULL,
    given_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    withdrawn_at TIMESTAMPTZ,
    CONSTRAINT consents_student_id_fkey FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT consents_given_by_fkey FOREIGN KEY (given_by) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE school_enrollments (
    id SERIAL PRIMARY KEY,
    school_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    student_number VARCHAR(50),
    started_on DATE NOT NULL DEFAULT CURRENT_DATE,
    ended_on DATE,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT school_enrollments_school_id_fkey FOREIGN KEY (school_id) REFERENCES schools (id) ON DELETE CASCADE,
    CONSTRAINT school_enrollments_student_id_fkey FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
);

-- Two students now in the same school can't have the same number. S-001 and s-001 are the same.
CREATE UNIQUE INDEX school_enrollments_student_number_key
    ON school_enrollments (school_id, lower(student_number)) WHERE ended_on IS NULL;

-- ========== CLASSES ==========

CREATE TABLE academic_years (
    id SERIAL PRIMARY KEY,
    school_id INTEGER NOT NULL,
    name VARCHAR(50) NOT NULL,
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (school_id, name),
    CONSTRAINT academic_years_school_id_fkey FOREIGN KEY (school_id) REFERENCES schools (id) ON DELETE CASCADE
);

CREATE TABLE classes (
    id SERIAL PRIMARY KEY,
    school_id INTEGER NOT NULL,
    academic_year_id INTEGER NOT NULL,
    grade_id INTEGER NOT NULL,
    name VARCHAR(50) NOT NULL,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (academic_year_id, grade_id, name),
    CONSTRAINT classes_school_id_fkey FOREIGN KEY (school_id) REFERENCES schools (id) ON DELETE CASCADE,
    CONSTRAINT classes_academic_year_id_fkey FOREIGN KEY (academic_year_id) REFERENCES academic_years (id) ON DELETE CASCADE,
    CONSTRAINT classes_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES grades (id)  -- no cascade: a grade in use cannot be deleted
);

CREATE TABLE class_teachers (
    class_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (class_id, user_id),
    CONSTRAINT class_teachers_class_id_fkey FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
    CONSTRAINT class_teachers_user_id_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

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

CREATE TABLE class_enrollments (
    id SERIAL PRIMARY KEY,
    class_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    started_on DATE NOT NULL DEFAULT CURRENT_DATE,
    ended_on DATE,
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT class_enrollments_class_id_fkey FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
    CONSTRAINT class_enrollments_student_id_fkey FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
);
