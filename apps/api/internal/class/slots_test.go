package class

import "testing"

func TestCheckSlots(t *testing.T) {
	tests := []struct {
		name  string
		slots []Slot
		ok    bool
	}{
		{"none", nil, true},
		{"back to back, unsorted", []Slot{{1, "19:30", "21:00"}, {1, "18:00", "19:30"}}, true},
		{"same time, other day", []Slot{{1, "18:00", "19:30"}, {7, "18:00", "19:30"}}, true},
		{"overlap, unsorted", []Slot{{2, "19:00", "20:30"}, {2, "18:00", "19:30"}}, false},
		{"same slot twice", []Slot{{2, "18:00", "19:30"}, {2, "18:00", "19:30"}}, false},
		{"ends before it starts", []Slot{{2, "18:00", "17:00"}}, false},
		{"zero length", []Slot{{2, "18:00", "18:00"}}, false},
		{"weekday 0", []Slot{{0, "18:00", "19:30"}}, false},
		{"weekday 8", []Slot{{8, "18:00", "19:30"}}, false},
		{"not zero-padded", []Slot{{2, "8:00", "09:30"}}, false},
		{"empty time", []Slot{{2, "", "09:30"}}, false},
		{"24:00", []Slot{{2, "22:00", "24:00"}}, false},
		{"too many", make([]Slot, maxSlots+1), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if msg := checkSlots(tt.slots); (msg == "") != tt.ok {
				t.Fatalf("checkSlots = %q, want ok = %v", msg, tt.ok)
			}
		})
	}
}
