---
name: exam-content
description: Use when creating, converting or importing exam content (questions, options, answers, explanations, reading passages, audio) — e.g. turning a teacher's Word text into an exam, writing seed data, or changing the exam JSON shape.
---

# Exam content

## Data shape (API `ExamInput`, see docs/openapi.yaml)
```json
{
  "title": "Ngữ pháp nền tảng - Đề số 1",
  "skill": "Grammar",            // Grammar | Vocabulary | Reading | Listening | Writing
  "level": "Cơ bản",             // Cơ bản | Trung cấp | Nâng cao
  "minutes": 10,
  "cover": "mint",               // mint | blue | peach | cream
  "sections": [
    {
      "passage": "Dear Mr. Brown, ...",   // optional reading text
      "audio_url": null,                  // optional, upload via POST /v1/uploads/presign
      "questions": [
        {
          "prompt": "She ___ to school every day.",
          "explanation": "Chủ ngữ số ít → goes.",
          "options": [
            { "content": "go", "is_correct": false },
            { "content": "goes", "is_correct": true }
          ]
        }
      ]
    }
  ]
}
```
Rules: each question has 2–6 options and **exactly one** correct option. An exam has at least one section with at least one question. Explanations are shown only after submission.

## The teacher's text format (pasted from Word)
```
1. She ___ to school every day.
A. go
*B. goes
C. going
D. gone
Giải thích: Chủ ngữ số ít → goes.

2. I have lived here ___ 2019.
A. for
*B. since
```
- Blocks are separated by a blank line.
- An option line is `A.` or `A)` (A–F, case-insensitive). A leading `*` marks the correct answer.
- `Giải thích:` / `Giai thich:` / `Explain:` is optional.
- A `Câu 1:` or `1.` prefix is stripped. Extra lines before the options are joined into the question text.
- The **only** parser is Go: `apps/api/internal/exam/parse.go` (tests in `parse_test.go`). Don't write a second parser in TS.

## Importing
- **From a file (dev):**
  ```bash
  cd apps/api && go run ./cmd/api import-exam -title "Thì hiện tại đơn - Đề 2" -skill Grammar -level "Cơ bản" -minutes 10 path/to/de.txt
  ```
  or `make import-exam f=path/to/de.txt title="..." skill=Grammar`.
- **Through the API:** `POST /v1/exams/import` (teacher), body `{title, skill, level, minutes, cover, passage?, text, dry_run?}`. With `dry_run: true` it only returns the parsed questions and errors. The web admin uses that for the "Nhập nhanh" preview.
- Parser errors report the block number (`Câu 3: chưa đánh dấu đáp án đúng (*)`) so the teacher can fix the text.

## Never
Never invent answers the teacher didn't mark. Never "fix" a question's content silently. Label sample or seed exams as sample data.
