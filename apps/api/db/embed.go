// Package db embeds the SQL migrations and sample seed data into the binary.
package db

import "embed"

//go:embed migrations/*.sql
var Migrations embed.FS

//go:embed seed/sample.json
var SampleData []byte
