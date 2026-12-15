package importer

import (
	"bytes"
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
