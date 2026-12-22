package class

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/store"
	"msnhung/api/internal/user"
	"msnhung/api/internal/vocab"
)

type Service struct {
	pool  *pgxpool.Pool
	q     *store.Queries
	vocab *vocab.Service
}

func NewService(pool *pgxpool.Pool, words *vocab.Service) *Service {
	return &Service{pool: pool, q: store.New(pool), vocab: words}
}

func (s *Service) List(ctx context.Context) ([]Class, error) {
	rows, err := s.q.ListClasses(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Class, len(rows))
	for i, r := range rows {
		out[i] = fromRow(store.GetClassRow(r))
	}
	return out, loadSlots(ctx, s.q, out)
}

func (s *Service) get(ctx context.Context, q *store.Queries, id int64) (Class, error) {
	r, err := q.GetClass(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Class{}, ErrNotFound
	}
	if err != nil {
		return Class{}, err
	}
	out := []Class{fromRow(r)}
	err = loadSlots(ctx, q, out)
	return out[0], err
}

// deckWords is the word count of a word bank, or ErrNoDeck.
func deckWords(ctx context.Context, q *store.Queries, setID int64) (int, error) {
	n, err := q.DeckWordCount(ctx, setID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNoDeck
	}
	return int(n), err
}

func (s *Service) Create(ctx context.Context, in Input) (Class, error) {
	if _, err := deckWords(ctx, s.q, in.VocabSetID); err != nil {
		return Class{}, err
	}
	if in.BatchSize == 0 {
		in.BatchSize = defaultBatch
	}
	var out Class
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		id, err := q.CreateClass(ctx, store.CreateClassParams{Name: in.Name, VocabSetID: in.VocabSetID, BatchSize: int32(in.BatchSize)})
		if err != nil {
			return err
		}
		if err := setSlots(ctx, q, id, in.Slots); err != nil {
			return err
		}
		out, err = s.get(ctx, q, id)
		return err
	})
	return out, err
}

func (s *Service) Get(ctx context.Context, id int64) (Detail, error) {
	c, err := s.get(ctx, s.q, id)
	if err != nil {
		return Detail{}, err
	}
	members, err := s.q.ListClassMembers(ctx, id)
	if err != nil {
		return Detail{}, err
	}
	sessions, err := s.q.ListClassSessions(ctx, id)
	if err != nil {
		return Detail{}, err
	}
	d := Detail{Class: c, Members: make([]Member, len(members)), Sessions: make([]Session, len(sessions))}
	for i, m := range members {
		d.Members[i] = Member{ID: m.ID, Name: m.Name, Email: m.Email}
	}
	for i, x := range sessions {
		d.Sessions[i] = Session{ID: x.ID, From: int(x.FromPos), To: int(x.ToPos), Kind: x.Kind, EndedAt: x.EndedAt}
	}
	return d, nil
}

// Update replaces a class's settings; the progress must stay within its (possibly new) word bank.
func (s *Service) Update(ctx context.Context, id int64, in Update) (Class, error) {
	var out Class
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		if _, err := q.LockClass(ctx, id); errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return err
		}
		n, err := deckWords(ctx, q, in.VocabSetID)
		if err != nil {
			return err
		}
		if in.Progress < 0 || in.Progress > n {
			return ErrProgressRange
		}
		if err := q.UpdateClass(ctx, store.UpdateClassParams{
			ID: id, Name: in.Name, VocabSetID: in.VocabSetID, BatchSize: int32(in.BatchSize), Progress: int32(in.Progress),
		}); err != nil {
			return err
		}
		if in.Slots != nil {
			if err := setSlots(ctx, q, id, in.Slots); err != nil {
				return err
			}
		}
		out, err = s.get(ctx, q, id)
		return err
	})
	return out, err
}

func (s *Service) Delete(ctx context.Context, id int64) error {
	n, err := s.q.DeleteClass(ctx, id)
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

// AddMember puts a student in a class; adding twice is a no-op.
func (s *Service) AddMember(ctx context.Context, classID, userID int64) error {
	if _, err := s.get(ctx, s.q, classID); err != nil {
		return err
	}
	u, err := s.q.GetUserByID(ctx, userID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && u.Role != user.RoleStudent) {
		return ErrNotStudent
	}
	if err != nil {
		return err
	}
	return s.q.AddClassMember(ctx, store.AddClassMemberParams{ClassID: classID, UserID: userID})
}

func (s *Service) RemoveMember(ctx context.Context, classID, userID int64) error {
	return s.q.RemoveClassMember(ctx, store.RemoveClassMemberParams{ClassID: classID, UserID: userID})
}

// SearchStudents finds up to 20 students whose name or email contains q (the newest sign-ups when q is empty).
func (s *Service) SearchStudents(ctx context.Context, q string) ([]Member, error) {
	pattern := ""
	if q = strings.TrimSpace(q); q != "" {
		pattern = "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q) + "%"
	}
	rows, err := s.q.SearchStudents(ctx, pattern)
	if err != nil {
		return nil, err
	}
	out := make([]Member, len(rows))
	for i, r := range rows {
		out[i] = Member{ID: r.ID, Name: r.Name, Email: r.Email}
	}
	return out, nil
}

// EndSession records an ended check. A "normal" check moves the class's progress up to To (never down, so pressing
// "end" twice moves it once); a "makeup" check for absent students leaves it alone.
func (s *Service) EndSession(ctx context.Context, classID, userID int64, in SessionInput) (Class, error) {
	if in.Kind != "normal" && in.Kind != "makeup" {
		return Class{}, ErrBadKind
	}
	var out Class
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		n, err := q.ClassWordCount(ctx, classID) // locks the class row
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if in.From < 1 || in.From > in.To || in.To > int(n) {
			return ErrBadRange
		}
		if in.Kind == "normal" {
			c, err := s.get(ctx, q, classID)
			if err != nil {
				return err
			}
			if in.From > c.Progress+1 { // would leave words unchecked; moving the mark on purpose is "Sửa mốc"
				return ErrSkipsWords
			}
		}
		// A retry after a lost response must not add a second history line (progress is safe either way).
		again, err := q.RecentSameSession(ctx, store.RecentSameSessionParams{
			ClassID: classID, FromPos: int32(in.From), ToPos: int32(in.To), Kind: in.Kind,
		})
		if err != nil {
			return err
		}
		if !again {
			if err := q.AddClassSession(ctx, store.AddClassSessionParams{
				ClassID: classID, FromPos: int32(in.From), ToPos: int32(in.To), Kind: in.Kind, CreatedBy: &userID,
			}); err != nil {
				return err
			}
		}
		if in.Kind == "normal" {
			if err := q.AdvanceClassProgress(ctx, store.AdvanceClassProgressParams{ID: classID, ToPos: int32(in.To)}); err != nil {
				return err
			}
		}
		out, err = s.get(ctx, q, classID)
		return err
	})
	return out, err
}

// Mine lists the classes a student belongs to, plus a class they were approved to visit on day today (Visit).
func (s *Service) Mine(ctx context.Context, userID int64, today time.Time) ([]Class, error) {
	rows, err := s.q.ListMyClasses(ctx, store.ListMyClassesParams{UserID: userID, Today: today})
	if err != nil {
		return nil, err
	}
	out := make([]Class, len(rows))
	for i, r := range rows {
		out[i] = fromRow(store.GetClassRow{
			ID: r.ID, Name: r.Name, VocabSetID: r.VocabSetID, VocabSetTitle: r.VocabSetTitle, BatchSize: r.BatchSize,
			Progress: r.Progress, WordCount: r.WordCount, MemberCount: r.MemberCount,
		})
		out[i].Visit = r.Visit
	}
	return out, loadSlots(ctx, s.q, out)
}

// View is a class with its words, for its members, a student visiting it on day today, and the staff;
// anyone else gets ErrNotFound.
func (s *Service) View(ctx context.Context, classID int64, p principal.Principal, today time.Time) (View, error) {
	if !p.IsStaff() {
		ok, err := s.q.CanSeeClass(ctx, store.CanSeeClassParams{ClassID: classID, UserID: p.UserID, Today: today})
		if err != nil {
			return View{}, err
		}
		if ok == nil || !*ok {
			return View{}, ErrNotFound
		}
	}
	c, err := s.get(ctx, s.q, classID)
	if err != nil {
		return View{}, err
	}
	words, err := s.vocab.WordsOf(ctx, c.VocabSetID)
	if err != nil {
		return View{}, err
	}
	return View{ID: c.ID, Name: c.Name, BatchSize: c.BatchSize, Progress: c.Progress, Words: words}, nil
}
