package app

import (
	"fmt"
	"slices"
	"testing"

	"msnhung/api/internal/config"
)

type showcaseItem struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	ImageURL string `json:"image_url"`
	Score    string `json:"score"`
}

func TestShowcase(t *testing.T) {
	const files = "http://files.test/bucket"
	a, srv := setup(t, func(c *config.Config) { c.S3.PublicURL = files })
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "khoe@example.com", "Học sinh")
	visitor := newClient(t, srv.URL, false)
	list := func(kind string) (names []string, items []showcaseItem) {
		visitor.json("GET", "/v1/showcase?kind="+kind, nil, 200, &items)
		for _, i := range items {
			names = append(names, i.Name)
		}
		return names, items
	}
	if names, _ := list("program"); len(names) != 4 || names[1] != "LUYỆN THI TOEIC" {
		t.Fatalf("programs from the migration = %v", names)
	}
	visitor.json("GET", "/v1/showcase?kind=x", nil, 422, nil)

	const path = "/v1/manage/showcase"
	pic := files + "/uploads/2026/12/0123456789abcdef01234567.webp"
	add := func(kind, name string) showcaseItem {
		var it showcaseItem
		teacher.json("POST", path, map[string]string{"kind": kind, "name": name, "image_url": pic, "score": " 865 "}, 201, &it)
		return it
	}
	first, second := add("student", "Bạn A"), add("student", "Bạn B")
	if first.Score != "865" || first.ImageURL != pic {
		t.Fatalf("created = %+v", first)
	}
	if names, _ := list("student"); !slices.Equal(names, []string{"Bạn B", "Bạn A"}) {
		t.Fatalf("students = %v, want the newest first", names)
	}
	add("teacher", "Cô A")
	add("teacher", "Cô B")
	if names, _ := list("teacher"); !slices.Equal(names, []string{"Cô A", "Cô B"}) {
		t.Fatalf("teachers = %v, want the newest last", names)
	}
	teacher.json("PUT", path+"/order", map[string]any{"kind": "student", "ids": []int64{first.ID, second.ID}}, 204, nil)
	if names, _ := list("student"); !slices.Equal(names, []string{"Bạn A", "Bạn B"}) {
		t.Fatalf("students after reordering = %v", names)
	}

	// Only our own uploaded pictures, never another site's URL or an exam file.
	for _, bad := range []string{"javascript:alert(1)", "https://evil.test/a.jpg", files + "/uploads/2026/12/0123456789abcdef01234567.pdf", files + "/uploads/../x.jpg"} {
		teacher.json("POST", path, map[string]string{"kind": "student", "name": "X", "image_url": bad}, 422, nil)
	}
	teacher.json("POST", path, map[string]string{"kind": "student", "name": " "}, 422, nil)
	teacher.json("POST", path, map[string]string{"kind": "x", "name": "X"}, 422, nil)

	// The stock photo of a seeded program may stay when its text is edited.
	_, programs := list("program")
	one := fmt.Sprintf("%s/%d", path, programs[0].ID)
	var edited showcaseItem
	teacher.json("PUT", one, map[string]string{"name": "GIAO TIẾP", "image_url": programs[0].ImageURL}, 200, &edited)
	if edited.Name != "GIAO TIẾP" || edited.ImageURL != programs[0].ImageURL {
		t.Fatalf("edited = %+v", edited)
	}

	student.json("POST", path, map[string]string{"kind": "student", "name": "Tôi"}, 403, nil)
	student.json("PUT", one, map[string]string{"name": "X"}, 403, nil)
	student.json("PUT", path+"/order", map[string]any{"kind": "student", "ids": []int64{second.ID}}, 403, nil)
	student.json("DELETE", one, nil, 403, nil)
	visitor.json("DELETE", one, nil, 401, nil)
	teacher.json("DELETE", one, nil, 204, nil)
	teacher.json("DELETE", one, nil, 404, nil)
	teacher.json("PUT", one, map[string]string{"name": "X"}, 404, nil)
}
