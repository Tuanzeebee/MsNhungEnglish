package importer

import (
	"bytes"
	"errors"
	"image"
	"image/jpeg"
)

var errEmptyCrop = errors.New("crop box is empty")

// CropJPEG cuts box [x, y, w, h] (pixels) out of a JPEG page image. The box is clamped to the
// image; a box with nothing left inside the image is an error.
func CropJPEG(src []byte, box [4]int) ([]byte, error) {
	img, err := jpeg.Decode(bytes.NewReader(src))
	if err != nil {
		return nil, err
	}
	r := image.Rect(box[0], box[1], box[0]+box[2], box[1]+box[3]).Intersect(img.Bounds())
	if box[2] <= 0 || box[3] <= 0 || r.Empty() {
		return nil, errEmptyCrop
	}
	sub, ok := img.(interface {
		SubImage(image.Rectangle) image.Image
	})
	if !ok {
		return nil, errors.New("unsupported jpeg image type")
	}
	var out bytes.Buffer
	if err := jpeg.Encode(&out, sub.SubImage(r), &jpeg.Options{Quality: 90}); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}
