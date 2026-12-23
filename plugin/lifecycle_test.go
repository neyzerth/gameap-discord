package main

import (
	"encoding/json"
	"testing"
	"time"

	pluginproto "github.com/gameap/gameap/pkg/plugin/proto"
	gameappb "github.com/gameap/gameap/pkg/proto"
)

func lifecycleEvent(eventType pluginproto.EventType, userID *uint64, serverID uint64) *pluginproto.Event {
	return &pluginproto.Event{
		Type:      eventType,
		Timestamp: 1766500000,
		Context:   &pluginproto.PluginContext{UserId: userID},
		Payload: &pluginproto.Event_ServerEvent{
			ServerEvent: &pluginproto.ServerEventPayload{
				Server: &gameappb.Server{Id: serverID, Name: "Cuervitos MC"},
			},
		},
	}
}

func TestMapLifecycleEvent(t *testing.T) {
	cases := map[pluginproto.EventType]string{
		pluginproto.EventType_EVENT_TYPE_SERVER_POST_START:   "start",
		pluginproto.EventType_EVENT_TYPE_SERVER_POST_STOP:    "stop",
		pluginproto.EventType_EVENT_TYPE_SERVER_POST_RESTART: "restart",
	}
	for eventType, want := range cases {
		got, ok := mapLifecycleEvent(eventType)
		if !ok || got != want {
			t.Fatalf("%v -> %q (%v), want %q", eventType, got, ok, want)
		}
	}
	for _, eventType := range []pluginproto.EventType{
		pluginproto.EventType_EVENT_TYPE_SERVER_PRE_START,
		pluginproto.EventType_EVENT_TYPE_SERVER_CREATED,
		pluginproto.EventType_EVENT_TYPE_PLUGIN_LOADED,
	} {
		if _, ok := mapLifecycleEvent(eventType); ok {
			t.Fatalf("%v must not map to a lifecycle action", eventType)
		}
	}
}

func TestLifecycleNoticeFromEvent(t *testing.T) {
	uid := uint64(7)
	notice, ok := lifecycleNoticeFromEvent(lifecycleEvent(pluginproto.EventType_EVENT_TYPE_SERVER_POST_START, &uid, 9))
	if !ok {
		t.Fatal("a user-initiated POST_START must produce a notice")
	}
	if notice.Kind != "server_action" || notice.Action != "start" || notice.ServerID != "9" || notice.At != 1766500000 {
		t.Fatalf("unexpected notice: %+v", notice)
	}
	if notice.ActorID == nil || *notice.ActorID != 7 {
		t.Fatalf("actor id not preserved: %+v", notice.ActorID)
	}

	// Events without an authenticated user (plugin or daemon originated) are
	// ignored so their owners' notices are not duplicated.
	if _, ok := lifecycleNoticeFromEvent(lifecycleEvent(pluginproto.EventType_EVENT_TYPE_SERVER_POST_STOP, nil, 9)); ok {
		t.Fatal("an event without user_id must be ignored")
	}
	zero := uint64(0)
	if _, ok := lifecycleNoticeFromEvent(lifecycleEvent(pluginproto.EventType_EVENT_TYPE_SERVER_POST_STOP, &zero, 9)); ok {
		t.Fatal("a zero user_id must be ignored")
	}

	// Missing server payload / server id.
	noServer := lifecycleEvent(pluginproto.EventType_EVENT_TYPE_SERVER_POST_STOP, &uid, 0)
	if _, ok := lifecycleNoticeFromEvent(noServer); ok {
		t.Fatal("a server id of 0 must be ignored")
	}
	if _, ok := lifecycleNoticeFromEvent(nil); ok {
		t.Fatal("nil event must be ignored")
	}
	if _, ok := lifecycleNoticeFromEvent(lifecycleEvent(pluginproto.EventType_EVENT_TYPE_SERVER_CREATED, &uid, 9)); ok {
		t.Fatal("unsupported event types must be ignored")
	}
}

func TestNoticesLifecycleEnabled(t *testing.T) {
	if !noticesLifecycleEnabled(json.RawMessage(`{}`), "start") {
		t.Fatal("missing lifecycle defaults to enabled")
	}
	if !noticesLifecycleEnabled(json.RawMessage(`{"lifecycle":{"start":true}}`), "stop") {
		t.Fatal("missing action flag defaults to enabled")
	}
	raw := json.RawMessage(`{"sources":{},"lifecycle":{"start":true,"stop":false,"restart":true}}`)
	if noticesLifecycleEnabled(raw, "stop") {
		t.Fatal("stop=false must disable the stop notice")
	}
	if !noticesLifecycleEnabled(raw, "start") || !noticesLifecycleEnabled(raw, "restart") {
		t.Fatal("start/restart must stay enabled")
	}
}

func TestEnsureNoticesLifecycle(t *testing.T) {
	const stored = `{"sources":{"autostop":{"enabled":true}}}`
	next, changed := ensureNoticesLifecycle(json.RawMessage(stored))
	if !changed {
		t.Fatal("a notices section without lifecycle must change")
	}
	var doc struct {
		Sources   map[string]map[string]any `json:"sources"`
		Lifecycle map[string]bool           `json:"lifecycle"`
	}
	if err := json.Unmarshal(next, &doc); err != nil {
		t.Fatal(err)
	}
	if doc.Sources["autostop"]["enabled"] != true || doc.Sources["discordconfig"]["enabled"] != true {
		t.Fatalf("sources not merged: %s", next)
	}
	for _, action := range []string{"start", "stop", "restart"} {
		if !doc.Lifecycle[action] {
			t.Fatalf("lifecycle.%s must default to true: %s", action, next)
		}
	}
	if _, changedAgain := ensureNoticesLifecycle(next); changedAgain {
		t.Fatal("ensureNoticesLifecycle must be idempotent")
	}
}

func TestAppendLifecycleItemAndPrune(t *testing.T) {
	now := time.Unix(1_766_500_000, 0)
	q := lifecycleQueue{}
	for i := 0; i < lifecycleLimit+5; i++ {
		appendLifecycleItem(&q, lifecycleNotice{Action: "start", ServerID: "9", At: now.Unix() - int64(lifecycleLimit+5-i)}, now)
	}
	if q.NextID != int64(lifecycleLimit+6) {
		t.Fatalf("next id must be monotonic, got %d", q.NextID)
	}
	if len(q.Items) != lifecycleLimit {
		t.Fatalf("queue must be capped at %d, got %d", lifecycleLimit, len(q.Items))
	}
	if q.Items[0].ID != 6 || q.Items[len(q.Items)-1].ID != int64(lifecycleLimit+5) {
		t.Fatalf("newest items must be kept: first=%d last=%d", q.Items[0].ID, q.Items[len(q.Items)-1].ID)
	}

	// Old items are dropped by the TTL.
	old := q.Items[0].At - int64(lifecycleTTL/time.Second) - 10
	appendLifecycleItem(&q, lifecycleNotice{Action: "stop", ServerID: "9", At: old}, now)
	appendLifecycleItem(&q, lifecycleNotice{Action: "stop", ServerID: "9"}, now)
	last := q.Items[len(q.Items)-1]
	if last.Action != "stop" || last.Kind != lifecycleKind || last.At != now.Unix() {
		t.Fatalf("defaults not applied: %+v", last)
	}
	for _, item := range q.Items {
		if item.At > 0 && item.At < now.Add(-lifecycleTTL).Unix() {
			t.Fatalf("expired item survived: %+v", item)
		}
	}
}
