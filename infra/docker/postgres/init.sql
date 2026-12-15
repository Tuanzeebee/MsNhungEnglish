-- Runs once, on the first start of an empty volume. The integration tests use this database
-- (TEST_DATABASE_URL) and wipe it on every run.
CREATE DATABASE msnhung_test;
