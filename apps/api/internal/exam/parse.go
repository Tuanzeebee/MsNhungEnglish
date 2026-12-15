package exam

import (
	"fmt"
	"regexp"
	"strings"
)

// ParseError points at one question block the parser could not read.
type ParseError struct {
	Block   int    `json:"block"` // 1-based block number
	Message string `json:"message"`
}

func (e ParseError) Error() string { return fmt.Sprintf("Câu %d: %s", e.Block, e.Message) }

var (
	blankLines  = regexp.MustCompile(`\n[ \t]*\n`)
	optionLine  = regexp.MustCompile(`^(\*?)\s*([A-Fa-f])[.)]\s*(.*)$`)
	explainLine = regexp.MustCompile(`(?i)^(giải thích|giai thich|explain)\s*:\s*(.*)$`)
	numberStart = regexp.MustCompile(`(?i)^(câu\s*)?\d+\s*[.):]\s*`)
)

// ParseText reads questions in the teacher's Word format:
//
//  1. She ___ to school every day.
//     A. go
//     *B. goes
//     Giải thích: Chủ ngữ số ít → goes.
//
// Blocks are separated by blank lines, "*" marks the correct option, the explanation line is
// optional. It is a port of parseBulk in legacy-html/quan-tri.html, stricter about missing answers.
func ParseText(text string) ([]QuestionInput, []ParseError) {
	text = strings.ReplaceAll(text, "\r", "")
	var (
		out  []QuestionInput
		errs []ParseError
	)
	block := 0
	for _, raw := range blankLines.Split(text, -1) {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		block++
		q := QuestionInput{}
		marked := 0
		for line := range strings.SplitSeq(raw, "\n") {
			line = strings.TrimSpace(line)
			if line == "" {
				continue
			}
			if m := explainLine.FindStringSubmatch(line); m != nil {
				q.Explanation = strings.TrimSpace(m[2])
				continue
			}
			if m := optionLine.FindStringSubmatch(line); m != nil && q.Prompt != "" {
				correct := m[1] == "*"
				if correct {
					marked++
				}
				q.Options = append(q.Options, OptionInput{Content: strings.TrimSpace(m[3]), IsCorrect: correct})
				continue
			}
			if q.Prompt == "" {
				q.Prompt = numberStart.ReplaceAllString(line, "")
			} else {
				q.Prompt += " " + line // question text spanning several lines (same as legacy)
			}
		}

		switch {
		case q.Prompt == "":
			errs = append(errs, ParseError{block, "thiếu nội dung câu hỏi."})
		case len(q.Options) < minOptions:
			errs = append(errs, ParseError{block, fmt.Sprintf("cần ít nhất %d đáp án (A., B., ...).", minOptions)})
		case len(q.Options) > maxOptions:
			errs = append(errs, ParseError{block, fmt.Sprintf("tối đa %d đáp án.", maxOptions)})
		case marked == 0:
			errs = append(errs, ParseError{block, "chưa đánh dấu đáp án đúng (*)."})
		case marked > 1:
			errs = append(errs, ParseError{block, "chỉ được đánh dấu 1 đáp án đúng (*)."})
		default:
			out = append(out, q)
		}
	}
	if block == 0 {
		errs = append(errs, ParseError{1, "không có nội dung."})
	}
	return out, errs
}
