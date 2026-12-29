package importer

import (
	"bytes"
	"fmt"
	"image"
	"image/jpeg"
	"testing"
)

func TestCropJPEG(t *testing.T) {
	var src bytes.Buffer
	if err := jpeg.Encode(&src, image.NewRGBA(image.Rect(0, 0, 100, 50)), nil); err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		box  [4]int
		w, h int
	}{
		{[4]int{10, 10, 20, 20}, 20, 20},
		{[4]int{90, 40, 50, 50}, 10, 10}, // clamped to the image edge
	}
	for _, c := range cases {
		out, err := CropJPEG(src.Bytes(), c.box)
		if err != nil {
			t.Fatalf("%v: %v", c.box, err)
		}
		img, err := jpeg.Decode(bytes.NewReader(out))
		if err != nil {
			t.Fatal(err)
		}
		if b := img.Bounds(); b.Dx() != c.w || b.Dy() != c.h {
			t.Fatalf("%v: got %dx%d, want %dx%d", c.box, b.Dx(), b.Dy(), c.w, c.h)
		}
	}
	for _, box := range [][4]int{{0, 0, 0, 0}, {200, 200, 10, 10}, {-50, -50, 10, 10}} {
		if _, err := CropJPEG(src.Bytes(), box); err == nil {
			t.Fatalf("%v: want error for an empty crop", box)
		}
	}
}

func TestSetImageURL(t *testing.T) {
	doc := func() map[string]any {
		return map[string]any{"exam": map[string]any{"sections": []any{
			map[string]any{"image_urls": []any{"old"}},
		}}}
	}
	urls := func(d map[string]any) []any {
		return d["exam"].(map[string]any)["sections"].([]any)[0].(map[string]any)["image_urls"].([]any)
	}
	for _, tc := range []struct {
		name  string
		image any
		want  []any
	}{
		{"replace", 0.0, []any{"new"}},
		{"append a missing photo", 1.0, []any{"old", "new"}},
		{"gap ignored", 3.0, []any{"old"}},
		{"question source ignored", nil, []any{"old"}},
	} {
		d := doc()
		setImageURL(d, map[string]any{"section": 0.0, "image": tc.image}, "new")
		if got := urls(d); fmt.Sprint(got) != fmt.Sprint(tc.want) {
			t.Errorf("%s: %v, want %v", tc.name, got, tc.want)
		}
	}
}
