package exam

import (
	"context"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/store"
)

// CanView is the one rule for who may see an exam's content. Every route that returns questions,
// answers or files of an exam must ask it.
func (s *Service) CanView(ctx context.Context, e Summary, p principal.Principal) (bool, error) {
	if p.IsStaff() {
		return true, nil
	}
	if e.PriceVND == 0 && e.Published && (e.Visibility == "public" || p.UserID != 0) {
		return true, nil
	}
	if p.UserID == 0 {
		return false, nil
	}
	return s.q.OwnsExam(ctx, store.OwnsExamParams{UserID: p.UserID, ExamID: e.ID}) // also after it stopped selling
}
