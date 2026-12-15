-- +goose Up
-- TOEIC exams (ETS import): who may see an exam, one continuous audio for "exam" mode, and
-- per-section TOEIC part, images, audio marks (practice replay) and transcript (shown after submit).
ALTER TABLE exams
    ADD COLUMN visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'members')),
    ADD COLUMN audio_url  text,
    DROP CONSTRAINT exams_skill_check,
    ADD CONSTRAINT exams_skill_check CHECK (skill IN ('Grammar', 'Vocabulary', 'Reading', 'Listening', 'Writing', 'TOEIC'));

ALTER TABLE exam_sections
    ADD COLUMN part           smallint CHECK (part BETWEEN 1 AND 7),
    ADD COLUMN image_urls     text[]   NOT NULL DEFAULT '{}',
    ADD COLUMN audio_start_ms integer,
    ADD COLUMN audio_end_ms   integer,
    ADD COLUMN transcript     text     NOT NULL DEFAULT '';

-- practice: only the sections whose part is in `parts` are taken and graded.
ALTER TABLE attempts
    ADD COLUMN mode  text NOT NULL DEFAULT 'exam' CHECK (mode IN ('exam', 'practice')),
    ADD COLUMN parts smallint[];

-- +goose Down
ALTER TABLE attempts DROP COLUMN parts, DROP COLUMN mode;
ALTER TABLE exam_sections
    DROP COLUMN transcript, DROP COLUMN audio_end_ms, DROP COLUMN audio_start_ms,
    DROP COLUMN image_urls, DROP COLUMN part;
DELETE FROM attempts WHERE exam_id IN (SELECT id FROM exams WHERE skill = 'TOEIC');
DELETE FROM exams WHERE skill = 'TOEIC';
ALTER TABLE exams
    DROP CONSTRAINT exams_skill_check,
    ADD CONSTRAINT exams_skill_check CHECK (skill IN ('Grammar', 'Vocabulary', 'Reading', 'Listening', 'Writing')),
    DROP COLUMN audio_url,
    DROP COLUMN visibility;
