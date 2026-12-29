package class

import (
	"cmp"
	"context"
	"regexp"
	"slices"

	"msnhung/api/internal/store"
)

const maxSlots = 21

var clock = regexp.MustCompile(`^([01][0-9]|2[0-3]):[0-5][0-9]$`)

// Slot is one weekly lesson: Weekday 1 = Monday … 7 = Sunday, Start and End are "HH:MM" in Vietnam time.
type Slot struct {
	Weekday int    `json:"weekday"`
	Start   string `json:"start"`
	End     string `json:"end"`
}

// checkSlots sorts the slots in place and returns the user-facing problem, or "". Two classes may share a time
// (several rooms or teachers); one class may not overlap itself.
func checkSlots(slots []Slot) string {
	if len(slots) > maxSlots {
		return "Mỗi lớp tối đa 21 buổi một tuần."
	}
	for _, s := range slots {
		if s.Weekday < 1 || s.Weekday > 7 {
			return "Thứ trong tuần không hợp lệ."
		}
		if !clock.MatchString(s.Start) || !clock.MatchString(s.End) {
			return "Nhập đủ giờ bắt đầu và giờ kết thúc."
		}
		if s.End <= s.Start {
			return "Giờ kết thúc phải sau giờ bắt đầu."
		}
	}
	slices.SortFunc(slots, func(a, b Slot) int {
		return cmp.Or(cmp.Compare(a.Weekday, b.Weekday), cmp.Compare(a.Start, b.Start))
	})
	for i := 1; i < len(slots); i++ {
		if slots[i].Weekday == slots[i-1].Weekday && slots[i].Start < slots[i-1].End {
			return "Các khung giờ của lớp bị trùng nhau trong cùng một ngày."
		}
	}
	return ""
}

// setSlots replaces a class's timetable; call it in a transaction.
func setSlots(ctx context.Context, q *store.Queries, classID int64, slots []Slot) error {
	if err := q.ClearClassSlots(ctx, classID); err != nil {
		return err
	}
	for _, s := range slots {
		if err := q.AddClassSlot(ctx, store.AddClassSlotParams{
			ClassID: classID, Weekday: int32(s.Weekday), StartTime: s.Start, EndTime: s.End,
		}); err != nil {
			return err
		}
	}
	return nil
}

// loadSlots fills in the timetable of each class.
func loadSlots(ctx context.Context, q *store.Queries, classes []Class) error {
	ids := make([]int64, len(classes))
	at := make(map[int64]int, len(classes))
	for i, c := range classes {
		ids[i], at[c.ID] = c.ID, i
	}
	rows, err := q.ListClassSlots(ctx, ids)
	if err != nil {
		return err
	}
	for _, r := range rows {
		c := &classes[at[r.ClassID]]
		c.Slots = append(c.Slots, Slot{Weekday: int(r.Weekday), Start: r.StartTime, End: r.EndTime})
	}
	return nil
}
