CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    password VARCHAR(255) NOT NULL, -- store a hash, never the plain password
    email VARCHAR(255) NOT NULL UNIQUE,
    platform_role VARCHAR(255) NOT NULL,
    full_name VARCHAR(80),
    created_on TIMESTAMPTZ NOT NULL DEFAULT now(),
    status BOOLEAN DEFAULT false,
    profile_pic VARCHAR(255),
    is_superadmin BOOLEAN NOT NULL DEFAULT false
);
