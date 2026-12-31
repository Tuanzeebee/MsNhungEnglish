package vocab

import (
	"fmt"
	"reflect"
	"strings"
	"testing"
)

func TestParseTable(t *testing.T) {
	long := strings.Repeat("ă", MaxCell+1)
	var many strings.Builder
	for i := 1; i <= MaxRows+1; i++ {
		fmt.Fprintf(&many, "%d\tword%d\tnghĩa\n", i, i)
	}

	tests := []struct {
		name      string
		in        string
		wantWords []Word
		wantErrs  []RowError
		wantCount int // checked instead of wantWords when > 0
	}{
		{
			name: "tabs from Excel",
			in: "1\tgovernment\tchính phủ\t\tn.\t/ˈɡʌvənmənt/\tShe has resigned from the Government.\n" +
				"2\tlocal\tđịa phương\t\tadj.\t/ˈləʊkl/\tOur children go to the local school.",
			wantWords: []Word{
				{Word: "government", Meaning: "chính phủ", PartOfSpeech: "n.", IPA: "/ˈɡʌvənmənt/", Example: "She has resigned from the Government."},
				{Word: "local", Meaning: "địa phương", PartOfSpeech: "adj.", IPA: "/ˈləʊkl/", Example: "Our children go to the local school."},
			},
		},
		{
			name:      "a line break inside a cell becomes a space: the grid has one-line cells",
			in:        "1,case,trường hợp,,n.,/keɪs/,\"a, b\nc\"",
			wantWords: []Word{{Word: "case", Meaning: "trường hợp", PartOfSpeech: "n.", IPA: "/keɪs/", Example: "a, b c"}},
		},
		{
			name:      "header row is skipped",
			in:        "STT\tWord\tNghĩa\tHọ của từ\tTừ loại\tPhiên âm\tVí dụ\n1\tsocial\tcó tính xã hội\tsociety n. xã hội",
			wantWords: []Word{{Word: "social", Meaning: "có tính xã hội", Family: "society n. xã hội"}},
		},
		{
			name:      "Vietnamese header in upper case",
			in:        "STT,TỪ,NGHĨA\n1,state,tình trạng",
			wantWords: []Word{{Word: "state", Meaning: "tình trạng"}},
		},
		{
			name:      "BOM, CRLF and blank lines",
			in:        "\uFEFF1\tfact\tsự thật\r\n\r\n2\tarea\tkhu vực\r\n\r\n",
			wantWords: []Word{{Word: "fact", Meaning: "sự thật"}, {Word: "area", Meaning: "khu vực"}},
		},
		{
			name:      "cells are trimmed",
			in:        "  1 \t  power \t quyền lực  ",
			wantWords: []Word{{Word: "power", Meaning: "quyền lực"}},
		},
		{ // incomplete rows come back so the teacher can fix them in the grid
			name:      "missing meaning",
			in:        "STT\tTừ\tNghĩa\n1\tlocal\tđịa phương\n2\tcase\t",
			wantWords: []Word{{Word: "local", Meaning: "địa phương"}, {Word: "case"}},
		},
		{
			name:      "missing word",
			in:        "1\t\tchính phủ",
			wantWords: []Word{{Meaning: "chính phủ"}},
		},
		{
			name:      "cell too long",
			in:        "1\tword\t" + long,
			wantWords: []Word{{Word: "word", Meaning: long}},
		},
		{
			name:      "no STT column",
			in:        "go\tđi\t\tv.\ncome\tđến",
			wantWords: []Word{{Word: "go", Meaning: "đi", PartOfSpeech: "v."}, {Word: "come", Meaning: "đến"}},
		},
		{
			name:      "header without STT",
			in:        "Từ,Nghĩa\ngo,đi",
			wantWords: []Word{{Word: "go", Meaning: "đi"}},
		},
		{
			name:      "no STT and the first word is \"word\"",
			in:        "word\ttừ ngữ\ngo\tđi",
			wantWords: []Word{{Word: "word", Meaning: "từ ngữ"}, {Word: "go", Meaning: "đi"}},
		},
		{
			name:      "no STT and \"word\" means \"từ\"",
			in:        "word\ttừ\ngo\tđi\ncome\tđến",
			wantWords: []Word{{Word: "word", Meaning: "từ"}, {Word: "go", Meaning: "đi"}, {Word: "come", Meaning: "đến"}},
		},
		{
			name:      "no STT and \"vocabulary\" means \"từ vựng\"",
			in:        "vocabulary\ttừ vựng\ngo\tđi",
			wantWords: []Word{{Word: "vocabulary", Meaning: "từ vựng"}, {Word: "go", Meaning: "đi"}},
		},
		{
			name:      "no STT and the first word is \"no\"",
			in:        "no\tkhông\ngo\tđi",
			wantWords: []Word{{Word: "no", Meaning: "không"}, {Word: "go", Meaning: "đi"}},
		},
		{
			name:      "STT title makes a header whatever the word column is called",
			in:        "STT\tTiếng Anh (US)\tNghĩa\n1\tgo\tđi",
			wantWords: []Word{{Word: "go", Meaning: "đi"}},
		},
		{
			name:      "English header",
			in:        "No\tVocabulary\tMeaning\n1\tgo\tđi",
			wantWords: []Word{{Word: "go", Meaning: "đi"}},
		},
		{
			name:      "title row and an empty row above the header",
			in:        "1200 TỪ VỰNG\t \t\n\t\t\nBài\tTừ mới\tÝ nghĩa\n1\tgo\tđi",
			wantWords: []Word{{Word: "go", Meaning: "đi"}},
		},
		{
			name:      "a lone word above the data is kept, and does not decide the numbering",
			in:        "UNIT 1\t\t\n1\tgo\tđi",
			wantWords: []Word{{Word: "UNIT 1"}, {Word: "go", Meaning: "đi"}},
		},
		{
			name:      "numbers written 1. and 2)",
			in:        "1.\tgo\tđi\n2)\tcome\tđến",
			wantWords: []Word{{Word: "go", Meaning: "đi"}, {Word: "come", Meaning: "đến"}},
		},
		{
			name:      "blank STT cells still are the STT column",
			in:        "\tgo\tđi\n\tcome\tđến",
			wantWords: []Word{{Word: "go", Meaning: "đi"}, {Word: "come", Meaning: "đến"}},
		},
		{
			name:      "numbered but empty rows are skipped",
			in:        "1\tgo\tđi\n2\t\t\n3\t\t",
			wantWords: []Word{{Word: "go", Meaning: "đi"}},
		},
		{
			name:      "too many rows",
			in:        many.String(),
			wantErrs:  []RowError{{Row: MaxRows + 1, Message: "Quá 5000 dòng."}},
			wantCount: MaxRows,
		},
		{
			// Excel quotes a cell only when it has a line break; a cell that merely starts with a quote makes the reader
			// run on through the next rows. That must be an error, never a silently merged word.
			name: "cell starting with a quote swallows the next rows",
			in:   "1\tgo\tđi\t\tv.\t/ɡəʊ/\t\"Go!\" he said.\n2\tcome\tđến\t\tv.\t/kʌm/\tCome here.\n",
			wantErrs: []RowError{{Row: 1, Message: "Một ô bắt đầu bằng dấu ngoặc kép làm dính các dòng sau. " +
				"Thêm một ký tự trước dấu ngoặc kép (ví dụ dấu cách) rồi dán lại."}},
		},
		{
			name: "the fix the error suggests: a space before the quote",
			in:   "1\tgo\tđi\t\tv.\t\t \"Go!\" he said.\n2\tcome\tđến\t\tv.\t\tCome here.",
			wantWords: []Word{
				{Word: "go", Meaning: "đi", PartOfSpeech: "v.", Example: "\"Go!\" he said."},
				{Word: "come", Meaning: "đến", PartOfSpeech: "v.", Example: "Come here."},
			},
		},
		{
			name:      "paste that starts with a blank line is still read as tabs",
			in:        "\n1\tgo\tđi",
			wantWords: []Word{{Word: "go", Meaning: "đi"}},
		},
		{
			name:      "CSV with semicolons (Excel on Vietnamese Windows)",
			in:        "STT;Từ;Nghĩa;Họ của từ;Từ loại;Phiên âm;Ví dụ\n1;go;đi;;v.;/ɡəʊ/;Hello, world",
			wantWords: []Word{{Word: "go", Meaning: "đi", PartOfSpeech: "v.", IPA: "/ɡəʊ/", Example: "Hello, world"}},
		},
		{
			name:      "stray quote inside a cell is kept",
			in:        "1\tsay\tnói\t\tv.\t\tHe said \"hi\" to me.",
			wantWords: []Word{{Word: "say", Meaning: "nói", PartOfSpeech: "v.", Example: "He said \"hi\" to me."}},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			words, errs := ParseTable(tt.in)
			if tt.wantCount > 0 {
				if len(words) != tt.wantCount {
					t.Errorf("got %d words, want %d", len(words), tt.wantCount)
				}
			} else {
				if tt.wantWords == nil {
					tt.wantWords = []Word{}
				}
				if !reflect.DeepEqual(words, tt.wantWords) {
					t.Errorf("words = %+v, want %+v", words, tt.wantWords)
				}
			}
			if tt.wantErrs == nil {
				tt.wantErrs = []RowError{}
			}
			if !reflect.DeepEqual(errs, tt.wantErrs) {
				t.Errorf("errors = %+v, want %+v", errs, tt.wantErrs)
			}
		})
	}
}
