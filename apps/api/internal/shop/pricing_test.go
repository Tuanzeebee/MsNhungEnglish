package shop

import (
	"regexp"
	"testing"
)

func TestTotal(t *testing.T) {
	for name, tc := range map[string]struct {
		prices                    []int64
		d                         Discount
		subtotal, discount, total int64
	}{
		"no discount":            {[]int64{50_000, 30_000}, Discount{}, 80_000, 0, 80_000},
		"odd price, no discount": {[]int64{10_500}, Discount{}, 10_500, 0, 10_500},
		"percent rounds down":    {[]int64{99_000}, Discount{Percent: 15}, 99_000, 15_000, 84_000},
		"amount rounds down":     {[]int64{50_000}, Discount{AmountVND: 20_500}, 50_000, 21_000, 29_000},
		"never below zero":       {[]int64{50_000}, Discount{AmountVND: 200_000}, 50_000, 50_000, 0},
		"free":                   {[]int64{50_000}, Discount{Percent: 100}, 50_000, 50_000, 0},
		"empty":                  {nil, Discount{Percent: 10}, 0, 0, 0},
	} {
		s, d, total := Total(tc.prices, tc.d)
		if s != tc.subtotal || d != tc.discount || total != tc.total {
			t.Errorf("%s: got %d / %d / %d", name, s, d, total)
		}
	}
}

func TestOrderCode(t *testing.T) {
	shape := regexp.MustCompile(`^MN[A-HJ-NP-Z2-9]{8}$`)
	seen := map[string]bool{}
	for range 1000 {
		c, err := NewOrderCode()
		if err != nil || !shape.MatchString(c) || seen[c] {
			t.Fatalf("code %q: %v (seen before: %v)", c, err, seen[c])
		}
		seen[c] = true
	}
}
