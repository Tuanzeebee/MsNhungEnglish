-- +goose Up
-- The weekly timetable: when a class meets. Times are zero-padded 'HH:MM' (Vietnam time), so text order is time order.
CREATE TABLE class_slots (
    class_id   bigint  NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
    weekday    integer NOT NULL CHECK (weekday BETWEEN 1 AND 7), -- ISO: 1 = Monday … 7 = Sunday
    start_time text    NOT NULL CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    end_time   text    NOT NULL CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    PRIMARY KEY (class_id, weekday, start_time),
    CHECK (end_time > start_time)
);

-- +goose Down
DROP TABLE class_slots;
