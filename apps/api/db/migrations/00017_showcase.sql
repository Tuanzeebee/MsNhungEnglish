-- +goose Up
-- What the center shows about itself on the home page: study programs, teachers, students' results.
-- Which text columns are used depends on kind; unused ones stay ''.
CREATE TABLE showcase_items (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind        text NOT NULL CHECK (kind IN ('program', 'teacher', 'student')),
    position    integer NOT NULL,
    name        text NOT NULL,
    subtitle    text NOT NULL DEFAULT '',
    image_url   text NOT NULL DEFAULT '',
    note        text NOT NULL DEFAULT '', -- program: short highlights
    achievement text NOT NULL DEFAULT '', -- teacher
    certificate text NOT NULL DEFAULT '', -- teacher
    education   text NOT NULL DEFAULT '', -- teacher
    experience  text NOT NULL DEFAULT '', -- teacher
    score       text NOT NULL DEFAULT '', -- student
    exam        text NOT NULL DEFAULT '', -- student: which exam the score is from
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX showcase_items_kind_position_idx ON showcase_items (kind, position, id);

-- The four programs the home page showed until now (approved copy), so the teacher can edit them.
INSERT INTO showcase_items (kind, position, name, subtitle, note, image_url) VALUES
('program', 1, 'TIẾNG ANH GIAO TIẾP', 'Phản xạ nói tự nhiên cho người đi làm và sinh viên', 'Lớp nhỏ  •  Luyện nói 1-1',
 'https://images.unsplash.com/photo-1758612214844-8e3a0ff255c3?auto=format&fit=crop&crop=faces&q=80'),
('program', 2, 'LUYỆN THI TOEIC', 'Lộ trình từ 0 đến 650+ cho sinh viên ra trường', 'Đề sát thực tế  •  Chấm điểm tự động',
 'https://images.unsplash.com/photo-1544168190-79c17527004f?auto=format&fit=crop&crop=faces&q=80'),
('program', 3, 'LUYỆN THI IELTS', 'Nền tảng 4 kỹ năng, chữa Writing & Speaking chi tiết', 'Band 5.0 - 6.5+',
 'https://images.unsplash.com/photo-1514369118554-e20d93546b30?auto=format&fit=crop&crop=faces&q=80'),
('program', 4, 'TIẾNG ANH THIẾU NHI', 'Học qua trò chơi, xây phát âm chuẩn từ nhỏ', '6 - 12 tuổi  •  Báo cáo cho phụ huynh',
 'https://images.unsplash.com/photo-1704748082614-8163a88e56b8?auto=format&fit=crop&crop=faces&q=80');

-- +goose Down
DROP TABLE showcase_items;
