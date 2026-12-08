package api

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"time"
)

func TestCompletedTaskCleanup(t *testing.T) {
	store, handler := testAPI(t)
	token, _ := register(t, handler, "cleanup@example.com")
	workspace := expect(t, call(handler, "POST", "workspaces", token, "", object{"name": "Cleanup"}), 201)
	scope := fmt.Sprintf("?workspace_id=%.0f", workspace["id"])
	list := expect(t, call(handler, "POST", "lists"+scope, token, "", object{"name": "Tasks"}), 201)
	newTask := func(title, status string, parent any) int64 {
		t.Helper()
		body := object{"list_id": list["id"], "title": title, "status": status}
		if parent != nil {
			body["parent_id"] = parent
		}
		task := expect(t, call(handler, "POST", "tasks"+scope, token, "", body), 201)
		return int64(task["id"].(float64))
	}
	midnight := time.Now().UTC().Truncate(24 * time.Hour)
	expired := midnight.Add(-25 * time.Hour)
	old := newTask("Old", "Done", nil)
	boundary := newTask("Exactly 24 hours", "Done", nil)
	reopened := newTask("Reopened", "Done", nil)
	parent := newTask("Old parent with unfinished child", "Done", nil)
	child := newTask("Unfinished child", "Backlog", parent)
	closedParent := newTask("Old parent with old child", "Done", nil)
	closedChild := newTask("Old child", "Done", closedParent)
	recent := newTask("Recently completed", "Backlog", nil)
	for _, id := range []int64{old, reopened, parent, closedParent, closedChild} {
		_, err := store.DB.Exec("UPDATE tasks SET completed_at=$1 WHERE id=$2", expired, id)
		must(err)
	}
	_, err := store.DB.Exec("UPDATE tasks SET completed_at=$1 WHERE id=$2", midnight.Add(-24*time.Hour), boundary)
	must(err)

	patchTask := func(id int64, body object) {
		t.Helper()
		expect(t, call(handler, "PATCH", fmt.Sprintf("tasks/%d%s", id, scope), token, "", body), 200)
	}
	patchTask(old, object{"title": "Edit without resetting completion"})
	patchTask(reopened, object{"status": "Backlog"})
	patchTask(recent, object{"status": "Done"})

	var completedAt time.Time
	must(store.DB.Get(&completedAt, "SELECT completed_at FROM tasks WHERE id=$1", recent))
	if !completedAt.After(midnight.Add(-24 * time.Hour)) {
		t.Fatalf("recent completion time was not recorded: %v", completedAt)
	}
	var cleared bool
	must(store.DB.Get(&cleared, "SELECT completed_at IS NULL FROM tasks WHERE id=$1", reopened))
	if !cleared {
		t.Fatal("reopening must clear the completion time")
	}

	must(store.DeleteExpiredCompletedTasks(context.Background(), midnight))
	var remaining []int64
	must(store.DB.Select(&remaining, "SELECT id FROM tasks WHERE list_id=$1 ORDER BY id", list["id"]))
	want := []int64{boundary, reopened, parent, child, recent}
	if !slices.Equal(remaining, want) {
		t.Fatalf("remaining tasks: got %v, want %v", remaining, want)
	}
}
