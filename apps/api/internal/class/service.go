package class

import (
	"context"
	"errors"
	"slices"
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
	return out, load(ctx, s.q, out)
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
	err = load(ctx, q, out)
	return out[0], err
}

// load fills in what the class rows do not carry: the timetable and the word banks.
func load(ctx context.Context, q *store.Queries, classes []Class) error {
	if err := loadSlots(ctx, q, classes); err != nil {
		return err
	}
	ids := make([]int64, len(classes))
	byID := make(map[int64]*Class, len(classes))
	for i := range classes {
		ids[i] = classes[i].ID
		byID[ids[i]] = &classes[i]
	}
	decks, err := q.ListClassDecks(ctx, ids)
	if err != nil {
		return err
	}
	for _, d := range decks {
		c := byID[d.ClassID]
		c.VocabSets = append(c.VocabSets, Deck{ID: d.VocabSetID, Title: d.Title, Level: d.Level, WordCount: int(d.WordCount), Progress: int(d.Progress)})
	}
	checks, err := q.LastCheckedDecks(ctx, ids)
	if err != nil {
		return err
	}
	last := map[int64]int64{}
	for _, x := range checks {
		if x.VocabSetID != nil {
			last[x.ClassID] = *x.VocabSetID
		}
	}
	for i := range classes {
		classes[i].CurrentSetID = currentDeck(classes[i].VocabSets, last[classes[i].ID])
	}
	return nil
}

// setDecks makes ids the class's word banks, in that order. Only the difference is written: a bank that stays keeps
// its mark, one that goes loses it.
func setDecks(ctx context.Context, q *store.Queries, classID int64, ids []int64) error {
	unique := make([]int64, 0, len(ids))
	for _, id := range ids {
		if !slices.Contains(unique, id) {
			unique = append(unique, id)
		}
	}
	if err := q.DetachOtherDecks(ctx, store.DetachOtherDecksParams{ClassID: classID, SetIds: unique}); err != nil {
		return err
	}
	n, err := q.AttachDecks(ctx, store.AttachDecksParams{ClassID: classID, SetIds: unique})
	if err == nil && int(n) != len(unique) {
		return ErrNoDeck
	}
	return err
}

// lockDeck locks a class's mark in one bank and returns it with the bank's word count. The words are counted after
// the lock, so a save that deletes words cannot slip in between.
func (s *Service) lockDeck(ctx context.Context, q *store.Queries, classID, setID int64) (progress, words int, err error) {
	p, err := q.LockClassDeck(ctx, store.LockClassDeckParams{ClassID: classID, VocabSetID: setID})
	if errors.Is(err, pgx.ErrNoRows) {
		if _, err := s.get(ctx, q, classID); err != nil {
			return 0, 0, err // no such class
		}
		return 0, 0, ErrDeckNotInClass
	}
	if err != nil {
		return 0, 0, err
	}
	n, err := q.CountDeckWords(ctx, setID)
	return int(p), int(n), err
}

func (s *Service) Create(ctx context.Context, in Input) (Class, error) {
	if in.BatchSize == 0 {
		in.BatchSize = defaultBatch
	}
	var out Class
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		id, err := q.CreateClass(ctx, store.CreateClassParams{Name: in.Name, BatchSize: int32(in.BatchSize)})
		if err != nil {
			return err
		}
		if err := setDecks(ctx, q, id, in.VocabSetIDs); err != nil {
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
	code, err := s.q.GetJoinCode(ctx, id)
	if err != nil {
		return Detail{}, err
	}
	d := Detail{Class: c, JoinCode: code, Members: make([]Member, len(members)), Sessions: make([]Session, len(sessions))}
	for i, m := range members {
		d.Members[i] = Member{ID: m.ID, Name: m.Name, Email: m.Email}
	}
	for i, x := range sessions {
		d.Sessions[i] = Session{ID: x.ID, VocabSetID: x.VocabSetID, VocabSetTitle: x.VocabSetTitle, From: int(x.FromPos), To: int(x.ToPos), Kind: x.Kind, EndedAt: x.EndedAt}
	}
	return d, nil
}

// Update replaces a class's settings. The marks have their own route (SetProgress), so a stale form cannot undo them.
func (s *Service) Update(ctx context.Context, id int64, in Update) (Class, error) {
	var out Class
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		if _, err := q.LockClass(ctx, id); errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return err
		}
		if err := q.UpdateClass(ctx, store.UpdateClassParams{ID: id, Name: in.Name, BatchSize: int32(in.BatchSize)}); err != nil {
			return err
		}
		if in.VocabSetIDs != nil {
			if err := setDecks(ctx, q, id, in.VocabSetIDs); err != nil {
				return err
			}
		}
		if in.Slots != nil {
			if err := setSlots(ctx, q, id, in.Slots); err != nil {
				return err
			}
		}
		var err error
		out, err = s.get(ctx, q, id)
		return err
	})
	return out, err
}

// SetProgress moves a class's mark in one bank by hand ("Sửa mốc").
func (s *Service) SetProgress(ctx context.Context, classID, setID int64, progress int) (Class, error) {
	var out Class
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		_, words, err := s.lockDeck(ctx, q, classID, setID)
		if err != nil {
			return err
		}
		if progress < 0 || progress > words {
			return ErrProgressRange
		}
		if err := q.SetClassDeckProgress(ctx, store.SetClassDeckProgressParams{ClassID: classID, VocabSetID: setID, Progress: int32(progress)}); err != nil {
			return err
		}
		out, err = s.get(ctx, q, classID)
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

// EndSession records an ended check. A "normal" check moves the class's mark in that bank up to To (never down, so
// pressing "end" twice moves it once); a "makeup" check for absent students leaves it alone.
func (s *Service) EndSession(ctx context.Context, classID, userID int64, in SessionInput) (Class, error) {
	if in.Kind != "normal" && in.Kind != "makeup" {
		return Class{}, ErrBadKind
	}
	var out Class
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		progress, words, err := s.lockDeck(ctx, q, classID, in.VocabSetID)
		if err != nil {
			return err
		}
		if in.From < 1 || in.From > in.To || in.To > words {
			return ErrBadRange
		}
		if in.Kind == "normal" && in.From > progress+1 { // would leave words unchecked; moving the mark on purpose is "Sửa mốc"
			return ErrSkipsWords
		}
		// A retry after a lost response must not add a second history line (progress is safe either way).
		again, err := q.RecentSameSession(ctx, store.RecentSameSessionParams{
			ClassID: classID, VocabSetID: in.VocabSetID, FromPos: int32(in.From), ToPos: int32(in.To), Kind: in.Kind,
		})
		if err != nil {
			return err
		}
		if !again {
			if err := q.AddClassSession(ctx, store.AddClassSessionParams{
				ClassID: classID, VocabSetID: &in.VocabSetID, FromPos: int32(in.From), ToPos: int32(in.To), Kind: in.Kind, CreatedBy: &userID,
			}); err != nil {
				return err
			}
		}
		if in.Kind == "normal" {
			if err := q.SetClassDeckProgress(ctx, store.SetClassDeckProgressParams{
				ClassID: classID, VocabSetID: in.VocabSetID, Progress: int32(max(progress, in.To)),
			}); err != nil {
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
		out[i] = fromRow(store.GetClassRow{ID: r.ID, Name: r.Name, BatchSize: r.BatchSize, MemberCount: r.MemberCount})
		out[i].Visit = r.Visit
	}
	return out, load(ctx, s.q, out)
}

// canSee: its members, a student visiting it on day today, and the staff. Anyone else gets ErrNotFound.
func (s *Service) canSee(ctx context.Context, classID int64, p principal.Principal, today time.Time) error {
	if p.IsStaff() {
		return nil
	}
	ok, err := s.q.CanSeeClass(ctx, store.CanSeeClassParams{ClassID: classID, UserID: p.UserID, Today: today})
	if err == nil && (ok == nil || !*ok) {
		return ErrNotFound
	}
	return err
}

// View is a class with its word banks, for whoever canSee it.
func (s *Service) View(ctx context.Context, classID int64, p principal.Principal, today time.Time) (View, error) {
	if err := s.canSee(ctx, classID, p, today); err != nil {
		return View{}, err
	}
	c, err := s.get(ctx, s.q, classID)
	if err != nil {
		return View{}, err
	}
	return View{ID: c.ID, Name: c.Name, BatchSize: c.BatchSize, VocabSets: c.VocabSets, CurrentSetID: c.CurrentSetID}, nil
}

// ViewDeck is the words of one bank of the class, for whoever canSee it. A bank the class does not study is refused:
// its id must not open the teacher's private banks.
func (s *Service) ViewDeck(ctx context.Context, classID, setID int64, p principal.Principal, today time.Time) (DeckView, error) {
	if err := s.canSee(ctx, classID, p, today); err != nil {
		return DeckView{}, err
	}
	has, err := s.q.HasClassDeck(ctx, store.HasClassDeckParams{ClassID: classID, VocabSetID: setID})
	if err != nil {
		return DeckView{}, err
	}
	if !has {
		return DeckView{}, ErrDeckNotInClass
	}
	words, err := s.vocab.WordsOf(ctx, setID)
	return DeckView{Words: words}, err
}
