package exam

import (
	"encoding/json"
	"maps"
	"strings"
	"testing"
)

// readmeSample is the format documented in legacy-html/README.md and the exam-content skill.
const readmeSample = `1. She ___ to school every day.
A. go
*B. goes
C. going
D. gone
Giải thích: Chủ ngữ số ít → goes.

2. I have lived here ___ 2019.
A. for
*B. since
`

func TestParseText(t *testing.T) {
	tests := []struct {
		name       string
		text       string
		wantQ      int
		wantErrs   int
		check      func(t *testing.T, qs []QuestionInput)
		errContain string
	}{
		{
			name: "readme sample", text: readmeSample, wantQ: 2,
			check: func(t *testing.T, qs []QuestionInput) {
				q := qs[0]
				if q.Prompt != "She ___ to school every day." {
					t.Errorf("prompt = %q", q.Prompt)
				}
				if len(q.Options) != 4 || !q.Options[1].IsCorrect || q.Options[0].IsCorrect || q.Options[1].Content != "goes" {
					t.Errorf("options = %+v", q.Options)
				}
				if q.Explanation != "Chủ ngữ số ít → goes." {
					t.Errorf("explanation = %q", q.Explanation)
				}
				if len(qs[1].Options) != 2 || !qs[1].Options[1].IsCorrect || qs[1].Explanation != "" {
					t.Errorf("second question = %+v", qs[1])
				}
			},
		},
		{
			name:  "Câu prefix, parenthesis options, lower-case letters and windows newlines",
			text:  "Câu 1: Choose the right word.\r\na) cat\r\n*b) dog\r\n\r\n\r\n",
			wantQ: 1,
			check: func(t *testing.T, qs []QuestionInput) {
				if qs[0].Prompt != "Choose the right word." || qs[0].Options[1].Content != "dog" || !qs[0].Options[1].IsCorrect {
					t.Errorf("got %+v", qs[0])
				}
			},
		},
		{
			name:  "multi-line question text and explain variants",
			text:  "3) Read the sentence.\nThen pick the answer:\nA. x\n* B. y\nexplain: because",
			wantQ: 1,
			check: func(t *testing.T, qs []QuestionInput) {
				if qs[0].Prompt != "Read the sentence. Then pick the answer:" {
					t.Errorf("prompt = %q", qs[0].Prompt)
				}
				if !qs[0].Options[1].IsCorrect || qs[0].Explanation != "because" {
					t.Errorf("got %+v", qs[0])
				}
			},
		},
		{
			name: "giai thich without diacritics", text: "1. Q\n*A. a\nB. b\nGiai thich: ok", wantQ: 1,
			check: func(t *testing.T, qs []QuestionInput) {
				if qs[0].Explanation != "ok" {
					t.Errorf("explanation = %q", qs[0].Explanation)
				}
			},
		},
		{name: "no answer marked", text: "1. Q\nA. a\nB. b", wantErrs: 1, errContain: "chưa đánh dấu"},
		{name: "two answers marked", text: "1. Q\n*A. a\n*B. b", wantErrs: 1, errContain: "chỉ được"},
		{name: "only one option", text: "1. Q\n*A. a", wantErrs: 1, errContain: "ít nhất 2"},
		{name: "empty text", text: "  \n\n ", wantErrs: 1, errContain: "không có nội dung"},
		{
			name: "good and bad blocks report the bad block number",
			text: readmeSample + "\n3. Broken\nA. a\nB. b\n", wantQ: 2, wantErrs: 1, errContain: "Câu 3",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			qs, errs := ParseText(tc.text)
			if len(qs) != tc.wantQ || len(errs) != tc.wantErrs {
				t.Fatalf("got %d questions, %d errors (%v); want %d, %d", len(qs), len(errs), errs, tc.wantQ, tc.wantErrs)
			}
			if tc.errContain != "" && !strings.Contains(errs[0].Error(), tc.errContain) {
				t.Errorf("error %q does not contain %q", errs[0].Error(), tc.errContain)
			}
			if tc.check != nil {
				tc.check(t, qs)
			}
		})
	}
}

func TestValidate(t *testing.T) {
	good := func() Input {
		return Input{Title: " Đề 1 ", Skill: "Grammar", Level: "Cơ bản", Minutes: 10, Sections: []SectionInput{{Questions: []QuestionInput{{
			Prompt: "Q", Options: []OptionInput{{Content: "a", IsCorrect: true}, {Content: "b"}},
		}}}}}
	}
	tests := []struct {
		name    string
		mutate  func(*Input)
		wantKey string
	}{
		{name: "valid", mutate: func(*Input) {}},
		{name: "bad skill", mutate: func(in *Input) { in.Skill = "Math" }, wantKey: "skill"},
		{name: "bad level", mutate: func(in *Input) { in.Level = "Pro" }, wantKey: "level"},
		{name: "zero minutes", mutate: func(in *Input) { in.Minutes = 0 }, wantKey: "minutes"},
		{name: "empty title", mutate: func(in *Input) { in.Title = "   " }, wantKey: "title"},
		{name: "no questions", mutate: func(in *Input) { in.Sections = nil }, wantKey: "sections"},
		{name: "two correct", mutate: func(in *Input) { in.Sections[0].Questions[0].Options[1].IsCorrect = true }, wantKey: "sections[0].questions[0]"},
		{name: "no correct", mutate: func(in *Input) { in.Sections[0].Questions[0].Options[0].IsCorrect = false }, wantKey: "sections[0].questions[0]"},
		{name: "blank option", mutate: func(in *Input) { in.Sections[0].Questions[0].Options[1].Content = " " }, wantKey: "sections[0].questions[0]"},
		{name: "non-http audio", mutate: func(in *Input) { s := "javascript:alert(1)"; in.Sections[0].AudioURL = &s }, wantKey: "sections[0].audio_url"},
		{name: "part 1 allows empty prompt", mutate: func(in *Input) {
			in.Skill = "TOEIC"
			in.Sections[0].Part = ptr(int16(1))
			in.Sections[0].Questions[0] = letterQuestion(4)
		}},
		{name: "part 5 needs a prompt", mutate: func(in *Input) {
			in.Skill = "TOEIC"
			in.Sections[0].Part = ptr(int16(5))
			in.Sections[0].Questions[0].Prompt = ""
		}, wantKey: "sections[0].questions[0]"},
		{name: "part out of range", mutate: func(in *Input) { in.Sections[0].Part = ptr(int16(8)) }, wantKey: "sections[0].part"},
		{name: "bad visibility", mutate: func(in *Input) { in.Visibility = "secret" }, wantKey: "visibility"},
		{name: "audio marks reversed", mutate: func(in *Input) {
			in.Sections[0].AudioStartMs = ptr(int32(5000))
			in.Sections[0].AudioEndMs = ptr(int32(1000))
		}, wantKey: "sections[0].audio_start_ms"},
		{name: "audio marks need both", mutate: func(in *Input) { in.Sections[0].AudioStartMs = ptr(int32(5000)) }, wantKey: "sections[0].audio_start_ms"},
		{name: "toeic needs parts", mutate: func(in *Input) { in.Skill = "TOEIC" }, wantKey: "sections[0].part"},
		{name: "non-http image", mutate: func(in *Input) { in.Sections[0].ImageURLs = []string{"data:x"} }, wantKey: "sections[0].image_urls"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			in := good()
			tc.mutate(&in)
			in.Normalize()
			errs := in.Validate()
			if tc.wantKey == "" && len(errs) > 0 {
				t.Fatalf("unexpected errors: %v", errs)
			}
			if tc.wantKey != "" {
				if _, ok := errs[tc.wantKey]; !ok {
					t.Fatalf("want error on %q, got %v", tc.wantKey, errs)
				}
			}
		})
	}
}

func TestValidateNumbers(t *testing.T) {
	q := func(n *int32) QuestionInput {
		return QuestionInput{Number: n, Prompt: "Q", Options: []OptionInput{{Content: "a", IsCorrect: true}, {Content: "b"}}}
	}
	const q1, q2 = "sections[0].questions[0]", "sections[0].questions[1]"
	tests := []struct {
		name string
		a, b *int32
		want map[string]string
	}{
		{"none numbered", nil, nil, map[string]string{}},
		{"all numbered", ptr(int32(101)), ptr(int32(102)), map[string]string{}},
		{"one missing", ptr(int32(101)), nil, map[string]string{q2: "Câu 2: thiếu số câu (các câu khác đã có số)."}},
		{"duplicate", ptr(int32(101)), ptr(int32(101)), map[string]string{q2: "Số câu 101 bị trùng."}},
		{"out of range", ptr(int32(0)), ptr(int32(201)), map[string]string{q1: "Số câu phải từ 1 đến 200.", q2: "Số câu phải từ 1 đến 200."}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			in := Input{Title: "Đề 1", Skill: "Grammar", Level: "Cơ bản", Minutes: 10, Sections: []SectionInput{{Questions: []QuestionInput{q(tc.a), q(tc.b)}}}}
			in.Normalize()
			if errs := in.Validate(); !maps.Equal(errs, tc.want) {
				t.Fatalf("got %v, want %v", errs, tc.want)
			}
		})
	}
}

func TestPublicHidesAnswers(t *testing.T) {
	full := FullExam{Sections: []FullSection{{Media: Media{Part: ptr(int16(2))}, Transcript: "secret-transcript", Questions: []FullQuestion{{
		ID: 1, Prompt: "Q", Explanation: "secret", Options: []FullOption{{ID: 10, Content: "a", IsCorrect: true}},
	}}}}}
	p := full.Public()
	if got := p.Sections[0].Questions[0]; got.Prompt != "Q" || got.Options[0].ID != 10 || *p.Sections[0].Part != 2 {
		t.Fatalf("public view lost data: %+v", got)
	}
	b, err := json.Marshal(p)
	if err != nil {
		t.Fatal(err)
	}
	for _, leak := range []string{"secret", "transcript", "is_correct", "explanation"} {
		if strings.Contains(string(b), leak) {
			t.Errorf("public JSON leaks %q: %s", leak, b)
		}
	}
}

func letterQuestion(n int) QuestionInput {
	q := QuestionInput{}
	for i := range n {
		q.Options = append(q.Options, OptionInput{Content: string(rune('A' + i)), IsCorrect: i == 0})
	}
	return q
}

func ptr[T any](v T) *T { return &v }
