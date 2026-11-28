package api

import (
	"fmt"
	"reflect"
	"sync"
	"testing"
)

func TestListShortcutsAcrossWorkspaces(t *testing.T) {
	_, h := testAPI(t)
	const route = "account/list-shortcuts"
	token, _ := register(t, h, "shortcuts@example.com")
	otherToken, _ := register(t, h, "other-shortcuts@example.com")
	home := expect(t, call(h, "POST", "workspaces", token, "", object{"name": "Home"}), 201)
	work := expect(t, call(h, "POST", "workspaces", token, "", object{"name": "Work"}), 201)
	expect(t, call(h, "POST", "workspaces", otherToken, "", object{"name": "Other"}), 201)
	createList := func(token, workspace, name string) float64 {
		t.Helper()
		return expect(t, call(h, "POST", "lists"+workspace, token, "", object{"name": name}), 201)["id"].(float64)
	}
	homeList := createList(token, fmt.Sprintf("?workspace_id=%.0f", home["id"]), "Home list")
	workScope := fmt.Sprintf("?workspace_id=%.0f", work["id"])
	workList := createList(token, workScope, "Work list")
	secondWorkList := createList(token, workScope, "Another work list")
	otherList := createList(otherToken, "", "Private list")

	shortcutIDs := func(body object) []float64 {
		t.Helper()
		rows := body["list_shortcuts"].([]any)
		ids := make([]float64, 0, len(rows))
		for _, row := range rows {
			ids = append(ids, row.(map[string]any)["id"].(float64))
		}
		return ids
	}
	expect(t, call(h, "GET", route, "", "", nil), 401)
	single := expect(t, call(h, "PATCH", route, token, "", object{"list_ids": []float64{homeList}}), 200)
	if got := shortcutIDs(single); !reflect.DeepEqual(got, []float64{homeList}) {
		t.Fatalf("one selection saved as %v", got)
	}
	order := []float64{homeList, secondWorkList, workList}
	expect(t, call(h, "PATCH", route, token, "", object{"list_ids": order}), 200)
	for _, invalid := range []any{nil, []int{}, []float64{homeList, homeList}, []float64{homeList, otherList},
		[]float64{homeList, workList, secondWorkList, otherList}, []any{"1"}} {
		expect(t, call(h, "PATCH", route, token, "", object{"list_ids": invalid}), 422)
	}
	rows := expect(t, call(h, "GET", route, token, "", nil), 200)["lists"].([]any)
	if len(rows) != 3 || rows[0].(map[string]any)["workspace_name"] != "Home" ||
		rows[2].(map[string]any)["shortcut_position"] != float64(2) {
		t.Fatalf("unexpected catalog: %+v", rows)
	}
	if got := shortcutIDs(expect(t, call(h, "GET", "workspace"+workScope, token, "", nil), 200)); !reflect.DeepEqual(got, order) {
		t.Fatalf("shortcut order = %v, want %v", got, order)
	}
	otherRows := expect(t, call(h, "GET", route, otherToken, "", nil), 200)["lists"].([]any)
	if len(otherRows) != 1 || otherRows[0].(map[string]any)["id"] != otherList || otherRows[0].(map[string]any)["shortcut_position"] != nil {
		t.Fatalf("shortcuts leaked across users: %+v", otherRows)
	}

	orders := [][]float64{{secondWorkList, homeList, workList}, {workList, secondWorkList, homeList}}
	var group sync.WaitGroup
	group.Add(len(orders))
	for _, order := range orders {
		go func(order []float64) {
			defer group.Done()
			result := call(h, "PATCH", route, token, "", object{"list_ids": order})
			if result.Code != 200 {
				t.Errorf("concurrent save returned %d: %s", result.Code, result.Body)
			}
		}(order)
	}
	group.Wait()
	got := shortcutIDs(expect(t, call(h, "GET", "workspace", token, "", nil), 200))
	if !reflect.DeepEqual(got, orders[0]) && !reflect.DeepEqual(got, orders[1]) {
		t.Fatalf("concurrent saves mixed selections: %v", got)
	}

	path := fmt.Sprintf("workspaces/%.0f", work["id"])
	afterDelete := expect(t, call(h, "DELETE", path, token, "", object{"confirmation_name": "Work"}), 200)
	if got := shortcutIDs(afterDelete); !reflect.DeepEqual(got, []float64{homeList}) {
		t.Fatalf("deletion did not remove the workspace's shortcuts: %v", got)
	}
	expect(t, call(h, "DELETE", fmt.Sprintf("lists/%.0f", homeList), token, "", nil), 204)
	if got := shortcutIDs(expect(t, call(h, "GET", "workspace", token, "", nil), 200)); len(got) != 0 {
		t.Fatalf("deleted list remained in shortcuts: %v", got)
	}
}
