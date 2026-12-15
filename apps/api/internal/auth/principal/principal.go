// Package principal carries the authenticated caller through the request context.
// It is separate from package auth so domain packages can read the caller without import cycles.
package principal

import "context"

type Principal struct {
	UserID int64
	Role   string
}

func (p Principal) IsStaff() bool { return p.Role == "teacher" || p.Role == "admin" }

type ctxKey struct{}

func With(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, ctxKey{}, p)
}

// From returns the caller, or a zero Principal (UserID 0) when the request is anonymous.
func From(ctx context.Context) Principal {
	p, _ := ctx.Value(ctxKey{}).(Principal)
	return p
}
