package app

import (
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"gopkg.in/yaml.v3"

	"msnhung/api/internal/config"
)

// TestRoutesMatchOpenAPI keeps docs/openapi.yaml and the chi router in lockstep.
func TestRoutesMatchOpenAPI(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "docs", "openapi.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}
	if err := yaml.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	var documented []string
	for path, item := range spec.Paths {
		for method := range item {
			switch method {
			case "get", "post", "put", "delete", "patch":
				documented = append(documented, strings.ToUpper(method)+" "+path)
			}
		}
	}

	a := New(config.Config{JWTSecret: []byte("x"), S3: config.S3{Endpoint: "localhost:9000"}}, nil)
	h, err := a.Router()
	if err != nil {
		t.Fatal(err)
	}
	var routed []string
	err = chi.Walk(h.(chi.Router), func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		route = strings.TrimSuffix(route, "/")
		if strings.HasSuffix(route, "/*") {
			return nil
		}
		routed = append(routed, method+" "+strings.ReplaceAll(route, "/*/", "/"))
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	for _, r := range routed {
		if !slices.Contains(documented, r) {
			t.Errorf("route %q is not documented in docs/openapi.yaml", r)
		}
	}
	for _, d := range documented {
		if !slices.Contains(routed, d) {
			t.Errorf("docs/openapi.yaml documents %q but the router has no such route", d)
		}
	}
}
