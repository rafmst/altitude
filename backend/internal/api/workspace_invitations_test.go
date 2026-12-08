package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSharedWorkspaceInvitations(t *testing.T) {
	t.Setenv("FCM_CREDENTIALS_FILE", "mock-fcm-credentials")
	store, handler := testAPI(t)
	owner, _ := register(t, handler, "owner@example.com")
	member, _ := register(t, handler, "member@example.com")
	outsider, _ := register(t, handler, "outsider@example.com")
	var deliveries int
	var deliveryErr error
	handler = newHandler(store.DB, func(_ context.Context, to, workspace, inviter string) error {
		if (to != "member@example.com" && to != "owner@example.com") || workspace != "Shared plans" || inviter != "Test" {
			t.Fatalf("unexpected invitation details: %q, %q, %q", to, workspace, inviter)
		}
		deliveries++
		return deliveryErr
	}, sendPasswordResetEmail)
	send := func(method, path, token string, body any, status int) object {
		t.Helper()
		return expect(t, call(handler, method, path, token, "", body), status)
	}

	readNotifications := func(token string, count int) []object {
		t.Helper()
		result := call(handler, "GET", "notifications", token, "", nil)
		var notifications []object
		if result.Code != 200 || json.Unmarshal(result.Body.Bytes(), &notifications) != nil || len(notifications) != count {
			t.Fatalf("expected %d notifications, got %d: %s", count, result.Code, result.Body.String())
		}
		return notifications
	}

	const pushRegistrationID = "54b85f95-73d1-4adb-a803-a8ae3c2225e6"
	send("POST", "android-push", member, object{"registration_id": pushRegistrationID, "token": "fake-test-device"}, 204)
	send("DELETE", "android-push", outsider, object{"registration_id": pushRegistrationID}, 204)

	const avatar = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+gH1sAAAAASUVORK5CYII="
	send("PATCH", "account", owner, object{"avatar": avatar}, 200)
	workspace := send("POST", "workspaces", owner, object{"name": "Shared plans", "color": "#32846a"}, 201)
	id := fmt.Sprintf("%.0f", workspace["id"])
	scope := "?workspace_id=" + id
	route := "workspaces/" + id
	membersRoute := route + "/members"
	readMembers := func(token string, count int) []object {
		t.Helper()
		result := call(handler, "GET", membersRoute, token, "", nil)
		var members []object
		if result.Code != 200 || json.Unmarshal(result.Body.Bytes(), &members) != nil || len(members) != count {
			t.Fatalf("expected %d workspace members, got %d: %s", count, result.Code, result.Body.String())
		}
		return members
	}
	list := send("POST", "lists"+scope, owner, object{"name": "Plans"}, 201)
	task := send("POST", "tasks"+scope, owner, object{"list_id": list["id"], "title": "Plan together"}, 201)
	taskRoute := fmt.Sprintf("tasks/%.0f", task["id"])
	send("PATCH", taskRoute+scope, owner, object{"status": "Done"}, 200)
	send("PATCH", taskRoute+scope, owner, object{"status": "Backlog"}, 200)
	readNotifications(owner, 0)

	send("POST", route+"/invitations", outsider, object{"email": "member@example.com"}, 404)
	deliveryErr = errors.New("relay unavailable")
	send("POST", route+"/invitations", owner, object{"email": "member@example.com"}, 503)
	snapshot := send("GET", "workspace", member, nil, 200)
	if len(snapshot["invitations"].([]any)) != 0 {
		t.Fatal("failed delivery left an invitation")
	}
	readNotifications(member, 0)

	deliveryErr = nil
	invitation := send("POST", route+"/invitations", owner, object{"email": " Member@Example.com "}, 201)
	if invitation["status"] != "pending" || deliveries != 2 {
		t.Fatalf("expected pending invitation after relay accepted it: %v", invitation)
	}
	send("POST", route+"/invitations", owner, object{"email": "member@example.com"}, 409)
	if deliveries != 2 {
		t.Fatal("duplicate invitation sent another email")
	}

	decision := fmt.Sprintf("workspace-invitations/%.0f", invitation["id"])
	resend := decision + "/resend"
	send("POST", resend, outsider, nil, 404)
	send("POST", resend, member, nil, 404)
	deliveryErr = errors.New("relay unavailable")
	send("POST", resend, owner, nil, 503)
	deliveryErr = nil
	send("POST", resend, owner, nil, 204)
	send("POST", resend, owner, nil, 429)
	if deliveries != 4 {
		t.Fatalf("expected exactly one successful resend after the failed delivery, got %d calls", deliveries)
	}
	inviteNotification := readNotifications(member, 1)[0]
	if inviteNotification["kind"] != "workspace_invited" || inviteNotification["invitation_pending"] != true || inviteNotification["read_at"] != nil {
		t.Fatalf("invalid invitation notification: %v", inviteNotification)
	}
	notificationRoute := fmt.Sprintf("notifications/%.0f", inviteNotification["id"])
	send("PATCH", notificationRoute, outsider, nil, 404)
	send("GET", notificationRoute, outsider, nil, 404)
	send("GET", notificationRoute, member, nil, 200)
	var queued int
	if err := store.DB.Get(&queued, "SELECT count(*) FROM android_push_queue WHERE registration_id=$1", pushRegistrationID); err != nil || queued != 1 {
		t.Fatalf("expected a single queued push after invite and resend, got %d (%v)", queued, err)
	}
	pushRelay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload struct {
			Message struct {
				Token string
				Data  map[string]string
			}
		}
		if r.Method != "POST" || json.NewDecoder(r.Body).Decode(&payload) != nil ||
			payload.Message.Token != "fake-test-device" ||
			payload.Message.Data["registration_id"] != pushRegistrationID ||
			payload.Message.Data["kind"] != "workspace_invited" ||
			payload.Message.Data["notification_id"] != fmt.Sprintf("%.0f", inviteNotification["id"]) {
			t.Error("invalid FCM notification payload")
			w.WriteHeader(400)
			return
		}
		w.WriteHeader(200)
	}))
	defer pushRelay.Close()
	pushSender := androidPushSender{client: pushRelay.Client(), endpoint: pushRelay.URL}
	if delivered, err := pushSender.deliverNext(context.Background(), store.DB); err != nil || !delivered {
		t.Fatalf("could not deliver queued push: %v", err)
	}
	if delivered, err := pushSender.deliverNext(context.Background(), store.DB); err != nil || delivered {
		t.Fatalf("delivered the same push twice: %v", err)
	}

	snapshot = send("GET", "workspace", member, nil, 200)
	if len(snapshot["invitations"].([]any)) != 1 || len(snapshot["workspaces"].([]any)) != 0 {
		t.Fatalf("pending invitation should appear in inbox only: %v", snapshot)
	}
	inbox := snapshot["invitations"].([]any)[0].(map[string]any)
	if inbox["workspace_color"] != "#32846a" || inbox["inviter_avatar"] != avatar || inbox["inviter_name"] != "Test" {
		t.Fatal("pending invitation is missing workspace or inviter appearance")
	}
	send("GET", "workspace"+scope, member, nil, 404)
	send("GET", membersRoute, member, nil, 404)
	if listed := readMembers(owner, 1)[0]; listed["is_owner"] != true || listed["avatar"] != avatar {
		t.Fatalf("expected the owner and their avatar: %v", listed)
	}
	send("GET", taskRoute+scope, member, nil, 404)
	send("PATCH", decision, outsider, object{"status": "accepted"}, 404)
	send("PATCH", decision, member, object{"status": "accepted"}, 200)
	send("PATCH", decision, member, object{"status": "accepted"}, 200)
	if notification := readNotifications(member, 1)[0]; notification["invitation_pending"] != false || notification["read_at"] == nil {
		t.Fatalf("invitation decision did not mark notification as read: %v", notification)
	}
	send("POST", resend, owner, nil, 404)
	send("PATCH", decision, member, object{"status": "ignored"}, 404)
	send("GET", membersRoute, outsider, nil, 404)
	for _, token := range []string{owner, member} {
		listed := readMembers(token, 2)
		if listed[0]["is_owner"] != true || listed[1]["is_owner"] != true || listed[0]["id"] == listed[1]["id"] {
			t.Fatalf("expected two members with equal permissions: %v", listed)
		}
		for _, person := range listed {
			if _, exists := person["email"]; exists {
				t.Fatal("workspace member response exposed an email address")
			}
		}
	}

	snapshot = send("GET", "workspace"+scope, member, nil, 200)
	metadata := snapshot["workspace"].(map[string]any)
	if metadata["is_owner"] != true || metadata["is_shared"] != true || len(snapshot["tasks"].([]any)) != 1 || len(snapshot["lists"].([]any)) != 1 || len(snapshot["invitations"].([]any)) != 0 {
		t.Fatalf("accepted workspace snapshot = %v", snapshot)
	}
	ownerWorkspace := send("GET", "workspace"+scope, owner, nil, 200)["workspace"].(map[string]any)
	if ownerWorkspace["is_owner"] != true || ownerWorkspace["is_shared"] != true {
		t.Fatalf("missing owner shared-workspace indicator: %v", ownerWorkspace)
	}

	send("PATCH", taskRoute+scope, member, object{"status": "Done"}, 200)
	if updated := send("GET", taskRoute+scope, owner, nil, 200); updated["status"] != "Done" {
		t.Fatalf("member edit was not visible to owner: %v", updated)
	}
	send("PATCH", taskRoute+scope, member, object{"status": "Done"}, 200)
	completion := readNotifications(owner, 1)[0]
	if completion["kind"] != "task_completed" || completion["task_title"] != "Plan together" || completion["read_at"] != nil {
		t.Fatalf("invalid completion notification: %v", completion)
	}
	readNotifications(member, 1)
	readNotifications(outsider, 0)
	completionRoute := fmt.Sprintf("notifications/%.0f", completion["id"])
	send("PATCH", completionRoute, member, nil, 404)
	send("PATCH", completionRoute, owner, nil, 204)
	send("PATCH", completionRoute, owner, nil, 204)
	if readNotifications(owner, 1)[0]["read_at"] == nil {
		t.Fatal("completion notification is still unread")
	}
	send("PATCH", taskRoute+scope, member, object{"status": "Backlog"}, 200)
	send("POST", "tasks/reorder"+scope, owner, object{
		"ids": []any{task["id"]}, "list_id": list["id"], "moved_id": task["id"], "status": "Done",
	}, 204)
	if notification := readNotifications(member, 2)[0]; notification["kind"] != "task_completed" || notification["read_at"] != nil {
		t.Fatalf("board move did not leave an unread completion: %v", notification)
	}
	memberList := send("POST", "lists"+scope, member, object{"name": "Member list"}, 201)
	send("PATCH", "account/list-shortcuts", member, object{"list_ids": []any{list["id"]}}, 200)
	send("POST", "lists/reorder"+scope, member, object{"ids": []any{memberList["id"], list["id"]}}, 204)
	send("PATCH", route, member, object{"description": "Edited by a member"}, 200)
	send("DELETE", route, member, object{"confirmation_name": "Wrong name"}, 422)
	if result := call(handler, "GET", route+"/invitations", member, "", nil); result.Code != 200 {
		t.Fatalf("member could not view invitations: %d %s", result.Code, result.Body.String())
	}

	private := send("POST", "workspaces", outsider, object{"name": "Private"}, 201)
	privateList := send("POST", "lists", outsider, object{"name": "Private list"}, 201)
	send("PATCH", taskRoute+scope, member, object{"list_id": privateList["id"]}, 404)
	send("GET", fmt.Sprintf("workspace?workspace_id=%.0f", private["id"]), member, nil, 404)

	ownerRoute := fmt.Sprintf("%s/%.0f", membersRoute, workspace["owner_id"])
	memberRoute := fmt.Sprintf("%s/%.0f", membersRoute, snapshot["user"].(map[string]any)["id"])
	send("DELETE", memberRoute, outsider, nil, 404)
	removed := call(handler, "DELETE", ownerRoute, member, "", nil)
	if removed.Code != 200 {
		t.Fatalf("member could not remove original creator: %d %s", removed.Code, removed.Body.String())
	}
	readMembers(member, 1)
	readNotifications(owner, 0)
	send("PATCH", completionRoute, owner, nil, 404)
	send("GET", taskRoute+scope, owner, nil, 404)
	send("GET", taskRoute+scope, member, nil, 200)
	send("DELETE", memberRoute, member, nil, 409)
	send("POST", "lists"+scope, member, object{"name": "After transfer"}, 201)

	reinvited := send("POST", route+"/invitations", member, object{"email": "owner@example.com"}, 201)
	newDecision := fmt.Sprintf("workspace-invitations/%.0f", reinvited["id"])
	send("PATCH", newDecision, owner, object{"status": "accepted"}, 200)
	fallback := send("POST", "workspaces", member, object{"name": "Personal"}, 201)
	afterLeaving := send("DELETE", memberRoute, member, nil, 200)
	if afterLeaving["workspace"].(map[string]any)["id"] != fallback["id"] || len(afterLeaving["list_shortcuts"].([]any)) != 0 {
		t.Fatalf("leaving did not return the remaining workspace without shared shortcuts: %v", afterLeaving)
	}
	readMembers(owner, 1)
	send("GET", membersRoute, member, nil, 404)
	send("GET", taskRoute+scope, owner, nil, 200)

	send("DELETE", route, owner, object{"confirmation_name": "Shared plans"}, 200)
	send("GET", membersRoute, member, nil, 404)
	send("GET", "workspace"+scope, member, nil, 404)
	snapshot = send("GET", "workspace", member, nil, 200)
	if len(snapshot["list_shortcuts"].([]any)) != 0 {
		t.Fatalf("deleted shared list remained in shortcuts: %v", snapshot)
	}
}

func TestIgnoreWorkspaceInvitation(t *testing.T) {
	store, handler := testAPI(t)
	owner, _ := register(t, handler, "owner@example.com")
	invitee, _ := register(t, handler, "invitee@example.com")
	handler = newHandler(store.DB, func(context.Context, string, string, string) error { return nil }, sendPasswordResetEmail)
	workspace := expect(t, call(handler, "POST", "workspaces", owner, "", object{"name": "Shared plans"}), 201)
	route := fmt.Sprintf("workspaces/%.0f/invitations", workspace["id"])
	invitation := expect(t, call(handler, "POST", route, owner, "", object{"email": "invitee@example.com"}), 201)
	decision := fmt.Sprintf("workspace-invitations/%.0f", invitation["id"])
	expect(t, call(handler, "PATCH", decision, invitee, "", object{"status": "ignored"}), 200)
	expect(t, call(handler, "PATCH", decision, invitee, "", object{"status": "ignored"}), 200)
	expect(t, call(handler, "PATCH", decision, invitee, "", object{"status": "accepted"}), 404)
	snapshot := expect(t, call(handler, "GET", "workspace", invitee, "", nil), 200)
	if len(snapshot["invitations"].([]any)) != 0 || len(snapshot["workspaces"].([]any)) != 0 {
		t.Fatalf("ignored invitation still appears in the inbox or switcher: %v", snapshot)
	}
	list := call(handler, "GET", route, owner, "", nil)
	if list.Code != 200 || !strings.Contains(list.Body.String(), `"status":"inactive"`) {
		t.Fatalf("owner cannot see the inactive invitation: %s", list.Body.String())
	}
	expect(t, call(handler, "POST", decision+"/resend", invitee, "", nil), 404)
	expect(t, call(handler, "POST", decision+"/resend", owner, "", nil), 204)
	snapshot = expect(t, call(handler, "GET", "workspace", invitee, "", nil), 200)
	if len(snapshot["invitations"].([]any)) != 1 || len(snapshot["workspaces"].([]any)) != 0 {
		t.Fatalf("reopened invitation should be pending without workspace access: %v", snapshot)
	}
	expect(t, call(handler, "PATCH", decision, invitee, "", object{"status": "accepted"}), 200)
}
