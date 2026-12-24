// Package shop sells exams: the shop window, orders priced by the server, bank payments through
// SePay, and what staff do by hand.
package shop

import "crypto/rand"

const (
	codePrefix   = "MN"
	codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // 32 letters, none that look alike (0/O, 1/I)
	codeLength   = 8
)

// Discount is a percentage or a fixed amount. The zero value is no discount.
type Discount struct {
	Percent   int32
	AmountVND int64
}

// Total adds up a cart. A discounted total is rounded down to a whole thousand đồng.
func Total(prices []int64, d Discount) (subtotal, discount, total int64) {
	for _, p := range prices {
		subtotal += p
	}
	off := subtotal*int64(d.Percent)/100 + d.AmountVND
	if off <= 0 {
		return subtotal, 0, subtotal
	}
	total = max(0, subtotal-off) / 1000 * 1000
	return subtotal, subtotal - total, total
}

// NewOrderCode makes the text a student puts in the transfer: hard to guess, easy to type.
func NewOrderCode() (string, error) {
	b := make([]byte, codeLength)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	for i := range b {
		b[i] = codeAlphabet[int(b[i])%len(codeAlphabet)] // 256 is a multiple of 32: no bias
	}
	return codePrefix + string(b), nil
}
