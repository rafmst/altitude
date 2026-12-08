package api

import (
	"regexp"
	"strconv"
	"strings"
	"time"
)

var resourcePattern = regexp.MustCompile(`^(lists|tasks)(?:/([1-9][0-9]*))?$`)
var spaces = regexp.MustCompile(`[\s\p{Z}\-]+`)
var icons = strings.Split("bud lightning triangle columns leaf smartphone laptop cog offset spline split facets petals spiral hourglass orbit grid stack diamond flower spark waves rings tiles hexagon asterisk loop sun prism arcs cross ✳ ◈ ❋ ◉ ✦ ☀ ♡ ⚑", " ")

func (q *request) crud(path string) response {
	match := resourcePattern.FindStringSubmatch(path)
	if match == nil {
		fail(404, "Not found.")
	}
	kind := match[1]
	id, _ := strconv.ParseInt(match[2], 10, 64)
	if match[2] != "" && id < 1 {
		fail(404, "Not found.")
	}
	method := q.r.Method
	var current object
	if id > 0 {
		current = q.owned(kind, id)
	}
	if id > 0 && method == "GET" {
		return response{current, 200}
	}
	if id > 0 && method == "DELETE" {
		q.exec("DELETE FROM "+kind+" WHERE id=?", id)
		return response{nil, 204}
	}
	if !(method == "POST" && id == 0) && !(method == "PATCH" && id > 0) {
		fail(405, "Method not allowed.")
	}
	v := merge(current, q.body)
	values := object{}
	if kind == "lists" {
		name := strings.Trim(spaces.ReplaceAllString(strings.ToLower(text(v, "name", 120, true)), "-"), "-")
		if name == "" {
			fail(422, "Invalid name.")
		}
		icon, ok := defaults(v, "icon", "orbit").(string)
		if !ok || !contains(icons, icon) {
			fail(422, "Invalid list symbol.")
		}
		favorite, ok := defaults(v, "is_favorite", false).(bool)
		if !ok {
			fail(422, "Invalid favorite value.")
		}
		values = object{"name": name, "description": text(v, "description", 2000, false), "color": color(defaults(v, "color", "#9271df"), "Invalid list color."), "icon": icon, "is_favorite": favorite}
		for field, allowed := range map[string][]string{
			"view_mode":     {"list", "board"},
			"status_filter": {"all", "open", "done"},
			"task_sort":     {"custom", "oldest", "newest", "az", "za", "status", "priority", "due_date"},
		} {
			if raw, present := q.body[field]; present {
				value, ok := raw.(string)
				if !ok || !contains(allowed, value) {
					fail(422, "Invalid list setting: "+field+".")
				}
				values[field] = value
			}
		}
		if raw, present := q.body["sort_descending"]; present {
			value, ok := raw.(bool)
			if !ok {
				fail(422, "Invalid list sort direction.")
			}
			values["sort_descending"] = value
		}
		if id > 0 {
			// Partial updates on different devices must not overwrite other fields.
			for field := range values {
				if _, present := q.body[field]; !present {
					delete(values, field)
				}
			}
			if len(values) == 0 {
				return response{current, 200}
			}
		}
		if id == 0 {
			values["workspace_id"] = q.workspace
		}
	} else {
		parent := integer(v, "list_id")
		q.owned("lists", parent)
		status, ok := defaults(v, "status", "Backlog").(string)
		if !ok || !contains([]string{"Backlog", "In progress", "Done"}, status) {
			fail(422, "Invalid task status or priority.")
		}
		priority, ok := defaults(v, "priority", "None").(string)
		if !ok || !contains([]string{"None", "Low", "Medium", "High"}, priority) {
			fail(422, "Invalid task status or priority.")
		}
		due := v["due_date"]
		if due != nil {
			date, ok := due.(string)
			if !ok {
				fail(422, "Invalid due date.")
			}
			parsed, err := time.Parse("2006-01-02", date)
			if err != nil || parsed.Format("2006-01-02") != date {
				fail(422, "Invalid due date.")
			}
		}
		values = object{"list_id": parent, "title": text(v, "title", 240, true), "description": text(v, "description", 10000, false), "status": status, "priority": priority, "due_date": due}
	}
	// Parent locks serialize appends, reorders and deletion of the same scope.
	return q.transaction(func() response {
		parentTable, parentID, scope := "workspaces", q.workspace, "workspace_id"
		if kind == "tasks" {
			parentTable = "lists"
			parentID = number(values["list_id"])
			scope = "list_id"
		}
		if kind == "lists" {
			workspace := q.lockWorkspace(parentID)
			if id == 0 {
				values["user_id"] = workspace["user_id"]
			}
		} else if q.one("SELECT id FROM "+parentTable+" WHERE id=? FOR UPDATE", parentID) == nil {
			fail(404, "Not found.")
		}
		if id == 0 {
			values["position"] = q.one("SELECT COALESCE(MAX(position),0)+1 AS value FROM "+kind+" WHERE "+scope+"=?", parentID)["value"]
			if kind == "lists" {
				values["favorite_position"] = q.one("SELECT COALESCE(MAX(favorite_position),0)+1 AS value FROM lists WHERE workspace_id=?", q.workspace)["value"]
			}
		}
		var previousStatus any
		if kind == "tasks" {
			if id > 0 {
				locked := q.one(`SELECT t.status FROM tasks t JOIN lists l ON l.id=t.list_id
					WHERE t.id=? AND l.workspace_id=? FOR UPDATE OF t`, id, q.workspace)
				if locked == nil {
					fail(404, "Not found.")
				}
				previousStatus = locked["status"]
				if _, changesStatus := q.body["status"]; !changesStatus {
					delete(values, "status")
				}
			}
			parent := v["parent_id"]
			if parent != nil {
				parentID := integer(v, "parent_id")
				ancestor := q.owned("tasks", parentID)
				if parentID == id || ancestor["parent_id"] != nil || number(ancestor["list_id"]) != number(values["list_id"]) {
					fail(422, "Subtasks must belong to a top-level task in the same list.")
				}
				if id > 0 && q.one("SELECT id FROM tasks WHERE parent_id=? LIMIT 1", id) != nil {
					fail(422, "A task with subtasks cannot become a subtask.")
				}
				parent = parentID
			}
			values["parent_id"] = parent
			if id > 0 && number(current["list_id"]) != number(values["list_id"]) {
				q.exec("UPDATE tasks SET list_id=? WHERE parent_id=?", values["list_id"], id)
			}
		}
		columns, marks, updates := []string{}, []string{}, []string{}
		args := []any{}
		for key, val := range values {
			columns = append(columns, key)
			marks = append(marks, "?")
			updates = append(updates, key+"=?")
			args = append(args, val)
		}
		status := 200
		if id > 0 {
			args = append(args, id)
			q.exec("UPDATE "+kind+" SET "+strings.Join(updates, ",")+" WHERE id=?", args...)
		} else {
			status = 201
			id = number(q.one("INSERT INTO "+kind+" ("+strings.Join(columns, ",")+") VALUES ("+strings.Join(marks, ",")+") RETURNING id", args...)["id"])
		}
		result := q.owned(kind, id)
		if kind == "tasks" && previousStatus != nil && previousStatus != "Done" && result["status"] == "Done" {
			q.notifyTaskCompleted(result)
		}
		return response{result, status}
	})
}
func (q *request) reorder(path string) response {
	kind := "lists"
	if path == "tasks/reorder" {
		kind = "tasks"
	}
	raw, ok := q.body["ids"].([]any)
	if !ok || len(raw) > 10000 {
		fail(422, "Provide unique ordered IDs.")
	}
	ids := []int64{}
	seen := map[int64]bool{}
	for _, v := range raw {
		id := number(v)
		if id < 1 {
			fail(422, "Invalid ordered ID.")
		}
		if seen[id] {
			fail(422, "Provide unique ordered IDs.")
		}
		seen[id] = true
		ids = append(ids, id)
	}
	parent := q.workspace
	if kind == "tasks" {
		parent = integer(q.body, "list_id")
		q.owned("lists", parent)
	}
	status := q.body["status"]
	moved := number(q.body["moved_id"])
	if status != nil {
		s, ok := status.(string)
		if !ok || kind != "tasks" || !contains([]string{"Backlog", "In progress", "Done"}, s) || !seen[moved] {
			fail(422, "Invalid board move.")
		}
	}
	favorite := q.body["is_favorite"]
	column := "position"
	if favorite != nil {
		f, ok := favorite.(bool)
		if !ok || kind != "lists" {
			fail(422, "Invalid list ordering group.")
		}
		if f {
			column = "favorite_position"
		}
	}
	return q.transaction(func() response {
		parentTable := "workspaces"
		if kind == "tasks" {
			parentTable = "lists"
		}
		if kind == "lists" {
			q.lockWorkspace(parent)
		} else if q.one("SELECT id FROM "+parentTable+" WHERE id=? FOR UPDATE", parent) == nil {
			fail(404, "Not found.")
		}
		var rows []object
		if kind == "tasks" {
			rows = q.rows("SELECT id,status FROM tasks WHERE list_id=? FOR UPDATE", parent)
		} else {
			query := "SELECT id FROM lists WHERE workspace_id=?"
			args := []any{parent}
			if favorite != nil {
				query += " AND is_favorite=?"
				args = append(args, favorite)
			}
			rows = q.rows(query+" FOR UPDATE", args...)
		}
		if len(rows) != len(ids) {
			fail(409, "The items changed. Refresh and try again.")
		}
		var previousStatus any
		for _, row := range rows {
			if number(row["id"]) == moved {
				previousStatus = row["status"]
			}
			if !seen[number(row["id"])] {
				fail(409, "The items changed. Refresh and try again.")
			}
		}
		for i, id := range ids {
			q.exec("UPDATE "+kind+" SET "+column+"=? WHERE id=?", i, id)
		}
		if status != nil {
			q.exec("UPDATE tasks SET status=? WHERE id=?", status, moved)
			if status == "Done" && previousStatus != "Done" {
				q.notifyTaskCompleted(q.owned("tasks", moved))
			}
		}
		if kind == "tasks" {
			q.exec("UPDATE lists SET task_sort='custom',sort_descending=FALSE WHERE id=?", parent)
		}
		return response{nil, 204}
	})
}
