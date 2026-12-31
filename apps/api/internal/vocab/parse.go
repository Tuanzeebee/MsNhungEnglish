package vocab

import (
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	MaxRows = 5000 // words in one paste or import
	MaxCell = 500  // runes in one cell
	// MaxImportBytes caps the body of the import routes: MaxRows realistic rows (~400 bytes each) need ~2 MB.
	MaxImportBytes = 8 << 20
)

// RowError points at a row of the pasted table (1-based, header included) that could not be read.
type RowError struct {
	Row     int    `json:"row"`
	Message string `json:"message"`
}

// ParseTable reads a table pasted from Excel/Google Sheets (tab-separated) or a CSV file. Columns: STT, Word,
// Meaning, Word family, Part of speech, IPA, Example. STT is ignored and may be missing altogether; missing trailing
// columns are empty. Rows without a word or a meaning are returned too: the teacher completes them in the grid, and
// checkWords refuses them on save.
func ParseTable(text string) ([]Word, []RowError) {
	text = strings.TrimPrefix(text, "\uFEFF")
	r := csv.NewReader(strings.NewReader(text))
	r.LazyQuotes = true // a bare quote inside an example sentence is kept as is
	r.FieldsPerRecord = -1
	r.Comma = separator(text)
	tabs := r.Comma == '\t'

	words, errs := []Word{}, []RowError{}
	first := -1 // column of the word: 1 after an STT column, 0 without one; -1 = no header or data row seen yet
	for row := 1; ; row++ {
		rec, err := r.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			// ponytail: with LazyQuotes the reader hardly ever fails; keep what was read and stop here.
			errs = append(errs, RowError{Row: row, Message: "Dòng bị hỏng định dạng."})
			break
		}
		cell := func(i int) string {
			if i < len(rec) {
				return strings.Join(strings.Fields(rec[i]), " ") // one line: the grid's cells hold no line breaks
			}
			return ""
		}
		if strings.TrimSpace(strings.Join(rec, "")) == "" {
			continue
		}
		// A pasted cell that starts with a quote (Excel adds none unless the cell has a line break) makes the reader
		// run on through the next rows; the tab inside the field gives it away.
		if tabs && strings.ContainsRune(strings.Join(rec, ""), '\t') {
			errs = append(errs, RowError{Row: row, Message: "Một ô bắt đầu bằng dấu ngoặc kép làm dính các dòng sau. " +
				"Thêm một ký tự trước dấu ngoặc kép (ví dụ dấu cách) rồi dán lại."})
			continue
		}
		at := first
		if first < 0 {
			if first = headerColumn(cell(0), cell(1), cell(2)); first >= 0 {
				words = words[:0] // only titles stood above the header
				continue
			}
			switch {
			case cell(0) == "" || isNumber(cell(0)):
				first, at = 1, 1
			case strings.TrimSpace(strings.Join(rec[1:], "")) == "": // a title, or a lone word: says nothing about the columns
				at = 0
			default:
				first, at = 0, 0
			}
		}
		w := Word{Word: cell(at), Meaning: cell(at + 1), Family: cell(at + 2), PartOfSpeech: cell(at + 3),
			IPA: cell(at + 4), Example: cell(at + 5)}
		if w == (Word{}) { // numbered in advance, not filled in
			continue
		}
		if len(words) == MaxRows {
			errs = append(errs, RowError{Row: row, Message: fmt.Sprintf("Quá %d dòng.", MaxRows)})
			break
		}
		words = append(words, w)
	}
	return words, errs
}

// separator guesses the column separator from the first non-blank line: a tab (pasted from a spreadsheet), else
// whichever of ';' (CSV from Excel set to Vietnamese) and ',' appears more often.
func separator(text string) rune {
	first := ""
	for line := range strings.Lines(text) {
		if strings.TrimSpace(line) != "" {
			first = line
			break
		}
	}
	switch {
	case strings.Contains(first, "\t"):
		return '\t'
	case strings.Count(first, ";") > strings.Count(first, ","):
		return ';'
	}
	return ','
}

// isNumber: an STT cell, also written "1." or "1)".
func isNumber(s string) bool {
	_, err := strconv.Atoi(strings.TrimRight(s, ".)"))
	return err == nil
}

// headerColumn returns the word column (0 or 1) when a row that starts with these cells is the header, else -1. A word
// title counts only next to a meaning title: "word", "vocabulary" and "no" are words to learn as well.
func headerColumn(a, b, c string) int {
	switch strings.ToLower(a) {
	case "stt", "số tt", "số thứ tự", "tt", "no.", "#":
		return 1
	}
	switch {
	case isWordTitle(a) && isMeaningTitle(b):
		return 0
	case !isNumber(a) && isWordTitle(b) && isMeaningTitle(c):
		return 1
	}
	return -1
}

func isWordTitle(s string) bool {
	s = strings.ToLower(s)
	switch s {
	case "word", "words", "new word", "new words", "vocabulary", "english", "tiếng anh":
		return true
	}
	return s == "từ" || strings.HasPrefix(s, "từ ")
}

func isMeaningTitle(s string) bool {
	s = strings.ToLower(s)
	return s == "meaning" || s == "vietnamese" || s == "tiếng việt" || strings.HasPrefix(strings.TrimPrefix(s, "ý "), "nghĩa")
}

// wordProblem is the Vietnamese reason a word cannot be saved, or "".
func wordProblem(w Word) string {
	switch {
	case w.Word == "":
		return "Thiếu từ."
	case w.Meaning == "":
		return "Thiếu nghĩa."
	}
	for _, c := range []string{w.Word, w.Meaning, w.Family, w.PartOfSpeech, w.IPA, w.Example} {
		if utf8.RuneCountInString(c) > MaxCell {
			return fmt.Sprintf("Ô quá dài (tối đa %d ký tự).", MaxCell)
		}
	}
	return ""
}
