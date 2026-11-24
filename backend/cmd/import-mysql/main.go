// import-mysql copies the current MySQL schema into an empty PostgreSQL database.
package main

import (
	"altitude/backend/internal/store"
	"context"
	"database/sql"
	"fmt"
	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
	"log/slog"
	"os"
	"strings"
	"time"
)

type table struct {
	name    string
	columns []string
}

var tables = []table{
	{"users", strings.Split("id,name,email,password_hash,avatar", ",")},
	{"workspaces", strings.Split("id,user_id,name,description,color", ",")},
	{"lists", strings.Split("id,user_id,workspace_id,name,description,color,icon,is_favorite,position,favorite_position", ",")},
	{"tasks", strings.Split("id,list_id,title,description,status,priority,due_date,position", ",")},
	{"tokens", strings.Split("token_hash,user_id,kind,family,expires_at,used_at", ",")},
	{"auth_attempts", strings.Split("bucket,attempts,resets_at", ",")},
}

func main() {
	if err := run(); err != nil {
		slog.Error("Import failed; no imported data was committed", "error", err)
		os.Exit(1)
	}
}
func run() error {
	if os.Getenv("MYSQL_DSN") == "" || os.Getenv("DATABASE_URL") == "" {
		return fmt.Errorf("MYSQL_DSN and DATABASE_URL are required; stop API writes before importing")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	defer cancel()
	source, err := sqlx.Open("mysql", os.Getenv("MYSQL_DSN"))
	if err != nil {
		return err
	}
	defer source.Close()
	src, err := source.BeginTxx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return err
	}
	defer src.Rollback()
	target, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer target.Close()
	if err = store.Migrate(ctx, target.DB.DB); err != nil {
		return err
	}
	dst, err := target.DB.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer dst.Rollback()
	if _, err = dst.ExecContext(ctx, "SELECT pg_advisory_xact_lock(72011821)"); err != nil {
		return err
	}
	if _, err = dst.ExecContext(ctx, "LOCK TABLE users,workspaces,lists,tasks,tokens,auth_attempts IN ACCESS EXCLUSIVE MODE"); err != nil {
		return err
	}
	for _, t := range tables {
		var count int
		if err = dst.GetContext(ctx, &count, "SELECT COUNT(*) FROM "+t.name); err != nil {
			return err
		}
		if count != 0 {
			return fmt.Errorf("destination %s is not empty; refusing to overwrite", t.name)
		}
	}
	for _, t := range tables {
		cols := strings.Join(t.columns, ",")
		rows, err := src.QueryxContext(ctx, "SELECT "+cols+" FROM "+t.name)
		if err != nil {
			return fmt.Errorf("%s: %w (source database must use the latest flat-list MySQL schema)", t.name, err)
		}
		count := 0
		for rows.Next() {
			values, err := rows.SliceScan()
			if err != nil {
				rows.Close()
				return err
			}
			for i, v := range values {
				if b, ok := v.([]byte); ok {
					values[i] = string(b)
				}
				if t.columns[i] == "is_favorite" {
					values[i] = fmt.Sprint(values[i]) == "1"
				}
			}
			marks := make([]string, len(values))
			for i := range marks {
				marks[i] = fmt.Sprintf("$%d", i+1)
			}
			if _, err = dst.ExecContext(ctx, "INSERT INTO "+t.name+" ("+cols+") VALUES ("+strings.Join(marks, ",")+")", values...); err != nil {
				rows.Close()
				return fmt.Errorf("copy %s: %w", t.name, err)
			}
			count++
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
		var copied int
		if err = dst.GetContext(ctx, &copied, "SELECT COUNT(*) FROM "+t.name); err != nil {
			return err
		}
		if copied != count {
			return fmt.Errorf("%s row count mismatch", t.name)
		}
		if t.columns[0] == "id" {
			if _, err = dst.ExecContext(ctx, "SELECT setval(pg_get_serial_sequence('"+t.name+"','id'),COALESCE(MAX(id),1),MAX(id) IS NOT NULL) FROM "+t.name); err != nil {
				return err
			}
		}
		slog.Info("Verified copied rows", "table", t.name, "rows", count)
	}
	if err = dst.Commit(); err != nil {
		return err
	}
	slog.Info("Import complete; original MySQL data is unchanged")
	return nil
}
