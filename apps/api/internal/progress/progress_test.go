package progress

import (
	"testing"
	"time"

	"msnhung/api/internal/store"
)

func day(s string) time.Time {
	d, err := time.Parse(time.DateOnly, s)
	if err != nil {
		panic(err)
	}
	return d
}

func exam(d string, id int64, best, submissions int32) store.ListExamDaysRow {
	return store.ListExamDaysRow{Day: day(d), ExamID: id, Best: best, Submissions: submissions}
}

func words(d string, n int32) store.ListWordDaysRow {
	return store.ListWordDaysRow{Day: day(d), Words: n}
}

func TestCompute(t *testing.T) {
	const today = "2026-12-30" // a Wednesday
	tests := []struct {
		name                     string
		exams                    []store.ListExamDaysRow
		words                    []store.ListWordDaysRow
		xp, level, levelXP       int
		streak, wordsDone, tests int
		studied                  bool
	}{
		{name: "nothing yet", level: 1},
		{
			name:  "same exam on two days counts twice, best of the day only",
			exams: []store.ListExamDaysRow{exam(today, 1, 8, 3), exam("2026-12-29", 1, 5, 1)},
			xp:    13, level: 1, levelXP: 13, streak: 2, tests: 3, studied: true,
		},
		{
			name:  "level up exactly at 150",
			words: []store.ListWordDaysRow{words(today, 75)},
			xp:    150, level: 2, levelXP: 0, streak: 1, wordsDone: 75, studied: true,
		},
		{
			name:  "not studied today: the streak up to yesterday is alive",
			words: []store.ListWordDaysRow{words("2026-12-29", 1), words("2026-12-28", 1), words("2026-12-26", 1)},
			xp:    6, level: 1, levelXP: 6, streak: 2,
		},
		{
			name:  "a missed day ends the streak",
			words: []store.ListWordDaysRow{words("2026-12-28", 2)},
			xp:    4, level: 1, levelXP: 4,
		},
		{
			name:  "a submission with no correct answer is still a study day",
			exams: []store.ListExamDaysRow{exam(today, 1, 0, 1)},
			level: 1, streak: 1, tests: 1, studied: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := compute(day(today), tt.exams, tt.words)
			if p.XP != tt.xp || p.Level != tt.level || p.LevelXP != tt.levelXP {
				t.Errorf("xp %d level %d (%d), want %d level %d (%d)", p.XP, p.Level, p.LevelXP, tt.xp, tt.level, tt.levelXP)
			}
			if p.Streak != tt.streak || p.StudiedToday != tt.studied {
				t.Errorf("streak %d studied %v, want %d %v", p.Streak, p.StudiedToday, tt.streak, tt.studied)
			}
			if p.Tasks[0].Value != tt.wordsDone || p.Tasks[1].Value != tt.tests {
				t.Errorf("tasks %+v, want words %d exams %d", p.Tasks, tt.wordsDone, tt.tests)
			}
		})
	}
}

func TestWeekStartsOnMonday(t *testing.T) {
	for today, monday := range map[string]string{
		"2026-12-28": "2026-12-28", // Monday
		"2026-12-30": "2026-12-28",
		"2027-01-03": "2026-12-28", // Sunday, next year
	} {
		p := compute(day(today), nil, []store.ListWordDaysRow{words(today, 3), words("2026-12-27", 9)})
		if len(p.Week) != 7 || p.Week[0].Date != monday {
			t.Errorf("%s: week %+v, want 7 days from %s", today, p.Week, monday)
		}
		sum := 0
		for _, d := range p.Week {
			sum += d.XP
		}
		if sum != 6 {
			t.Errorf("%s: %d XP this week, want 6", today, sum)
		}
	}
}

func TestStreakBadgeIsKept(t *testing.T) {
	var rows []store.ListWordDaysRow
	for i := range 7 {
		rows = append(rows, store.ListWordDaysRow{Day: day("2026-11-01").AddDate(0, 0, i), Words: 1})
	}
	p := compute(day("2026-12-30"), nil, append(rows, words("2026-12-30", 1)))
	if p.Streak != 1 || p.Badges[2].Value != 7 {
		t.Errorf("streak %d, badge %+v; want 1 and 7", p.Streak, p.Badges[2])
	}
}
