package exam

import (
	"bytes"
	"context"
	"errors"

	"msnhung/api/internal/storage"
)

const (
	MinPrice    = 10_000
	MaxPrice    = 100_000_000
	MaxPDFBytes = 50 << 20
	maxBlurb    = 500
)

// Files is the store of audio, pictures and PDFs (storage.Handler).
type Files interface {
	IsPrivate(url string) bool
	Canonical(url string) string
	Sign(ctx context.Context, url string) (string, error)
	SignDownload(ctx context.Context, url, filename string) (string, error)
	MakePrivate(ctx context.Context, url string) (string, error)
	ReadPrivate(ctx context.Context, url string, maxBytes int64) ([]byte, error)
}

// InvalidError is a field → Vietnamese message map found while saving (a 422).
type InvalidError map[string]string

func (InvalidError) Error() string { return "invalid exam" }

// links visits every file link of the input.
func (in *Input) links(visit func(string) (string, error)) error {
	one := func(u *string) (err error) {
		if u != nil {
			*u, err = visit(*u)
		}
		return err
	}
	if err := one(in.AudioURL); err != nil {
		return err
	}
	for si := range in.Sections {
		if err := one(in.Sections[si].AudioURL); err != nil {
			return err
		}
		for i := range in.Sections[si].ImageURLs {
			if err := one(&in.Sections[si].ImageURLs[i]); err != nil {
				return err
			}
		}
	}
	return nil
}

// prepareFiles makes the input's links fit to store: never signed, and for an exam with a price only
// files in the private bucket. oldPDF is the PDF already saved, which was checked back then.
func (s *Service) prepareFiles(ctx context.Context, in *Input, oldPDF *string) error {
	price := int64(0)
	if in.PriceVND != nil {
		price = *in.PriceVND
	}
	if s.Files == nil { // command line and seed
		if price > 0 || in.PDFURL != nil {
			return InvalidError{"price_vnd": "Kho file riêng cho đề bán chưa được cấu hình."}
		}
		return nil
	}
	moved := map[string]string{}
	err := in.links(func(u string) (string, error) {
		u = s.Files.Canonical(u)
		if price == 0 {
			return u, nil
		}
		if to, ok := moved[u]; ok {
			return to, nil
		}
		to, err := s.Files.MakePrivate(ctx, u)
		moved[u] = to
		return to, err
	})
	if errors.Is(err, storage.ErrForeignURL) {
		return InvalidError{"audio_url": "Đề bán chỉ dùng được ảnh và audio tải lên từ trang này, không dùng link ngoài."}
	}
	if err != nil {
		return err
	}
	return s.preparePDF(ctx, in, oldPDF)
}

func (s *Service) preparePDF(ctx context.Context, in *Input, old *string) error {
	if in.PDFURL == nil {
		return nil
	}
	*in.PDFURL = s.Files.Canonical(*in.PDFURL)
	if old != nil && *old == *in.PDFURL {
		return nil
	}
	data, err := s.Files.ReadPrivate(ctx, *in.PDFURL, MaxPDFBytes)
	switch {
	case errors.Is(err, storage.ErrTooLarge):
		return InvalidError{"pdf_url": "File PDF tối đa 50 MB."}
	case errors.Is(err, storage.ErrForeignURL), err == nil && !bytes.HasPrefix(data, []byte("%PDF-")):
		return InvalidError{"pdf_url": "File tải lên không phải PDF, vui lòng chọn lại."}
	}
	return err
}

// signFiles turns the stored links into ones the browser can open for a few hours.
func (s *Service) signFiles(ctx context.Context, e *FullExam) error {
	if s.Files == nil {
		return nil
	}
	sign := func(u *string) (err error) {
		if u != nil {
			*u, err = s.Files.Sign(ctx, *u)
		}
		return err
	}
	if err := sign(e.AudioURL); err != nil {
		return err
	}
	for si := range e.Sections {
		if err := sign(e.Sections[si].AudioURL); err != nil {
			return err
		}
		for i := range e.Sections[si].ImageURLs {
			if err := sign(&e.Sections[si].ImageURLs[i]); err != nil {
				return err
			}
		}
	}
	return nil
}
