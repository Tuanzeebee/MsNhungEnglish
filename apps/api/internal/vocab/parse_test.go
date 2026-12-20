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
			name:      "commas with a quoted multi-line cell",
			in:        "1,case,trường hợp,,n.,/keɪs/,\"a, b\nc\"",
			wantWords: []Word{{Word: "case", Meaning: "trường hợp", PartOfSpeech: "n.", IPA: "/keɪs/", Example: "a, b\nc"}},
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
		{
			name:      "missing meaning",
			in:        "STT\tTừ\tNghĩa\n1\tlocal\tđịa phương\n2\tcase\t",
			wantWords: []Word{{Word: "local", Meaning: "địa phương"}},
			wantErrs:  []RowError{{Row: 3, Message: "Thiếu nghĩa."}},
		},
		{
			name:     "missing word",
			in:       "1\t\tchính phủ",
			wantErrs: []RowError{{Row: 1, Message: "Thiếu từ."}},
		},
		{
			name:     "cell too long",
			in:       "1\tword\t" + long,
			wantErrs: []RowError{{Row: 1, Message: "Ô quá dài (tối đa 500 ký tự)."}},
		},
		{
			name:      "too many rows",
			in:        many.String(),
			wantErrs:  []RowError{{Row: MaxRows + 1, Message: "Quá 5000 dòng."}},
			wantCount: MaxRows,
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
