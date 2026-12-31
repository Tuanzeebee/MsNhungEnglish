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
	first := -1 // column of the word: 1 after an STT column, 0 without one; -1 = not known yet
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
				return strings.TrimSpace(rec[i])
			}
			return ""
		}
		if row == 1 {
			if isHeader(cell(0), cell(1)) {
				first = 1
				continue
			}
			if isPlainHeader(cell(0), cell(1)) {
				first = 0
				continue
			}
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
		if first < 0 { // no header: the first row tells whether the table is numbered
			first = 0
			if _, err := strconv.Atoi(cell(0)); err == nil || cell(0) == "" {
				first = 1
			}
		}
		w := Word{Word: cell(first), Meaning: cell(first + 1), Family: cell(first + 2), PartOfSpeech: cell(first + 3),
			IPA: cell(first + 4), Example: cell(first + 5)}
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

// isHeader: a first row whose STT is not a number and whose word column is titled "Word"/"Từ".
func isHeader(stt, word string) bool {
	if _, err := strconv.Atoi(stt); err == nil {
		return false
	}
	return isWordTitle(word)
}

// isPlainHeader: a first row without STT, titled "Word"/"Từ" and "Nghĩa…". Both are checked because "word" is a word
// to learn as well.
func isPlainHeader(word, meaning string) bool {
	m := strings.ToLower(meaning)
	return isWordTitle(word) && (m == "meaning" || strings.HasPrefix(m, "nghĩa"))
}

func isWordTitle(s string) bool {
	s = strings.ToLower(s)
	return s == "word" || s == "từ" || s == "từ vựng"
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
