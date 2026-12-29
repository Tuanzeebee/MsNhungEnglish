package user

import "testing"

func TestLookValidate(t *testing.T) {
	tests := []struct {
		look Look
		bad  []string
	}{
		{Look{"atlas", "default"}, nil},
		{Look{"orbit", "whale"}, nil},
		{Look{"", ""}, []string{"theme", "background"}},
		{Look{"tide", "javascript:alert(1)"}, []string{"background"}},
	}
	for _, tt := range tests {
		got := tt.look.validate()
		if len(got) != len(tt.bad) {
			t.Errorf("%+v: %v, want errors on %v", tt.look, got, tt.bad)
		}
		for _, field := range tt.bad {
			if got[field] == "" {
				t.Errorf("%+v: no message for %s", tt.look, field)
			}
		}
	}
}
