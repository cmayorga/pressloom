-- Runs once on first container start.
-- Separate database for integration tests (pnpm db:test:prepare applies migrations to it).
CREATE DATABASE pressloom_test OWNER pressloom;
