package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestValidatePresence(t *testing.T) {
	valid := `{
	  "version": "1.0.0", "startedAt": 1766500000000, "at": 1766503600000,
	  "app": {"id": "1234567890", "tag": "Gameap-bot#2986"},
	  "guilds": [{"id": "111", "name": "Cuervitos",
	    "channels": [{"id": "222", "name": "minecraft-log"}],
	    "roles": [{"id": "333", "name": "mod"}]}],
	  "latencyMs": 42, "appliedRevision": 8
	}`
	if err := ValidatePresence(json.RawMessage(valid)); err != nil {
		t.Fatalf("valid presence rejected: %v", err)
	}
	minimal := `{"at": 1766503600000, "guilds": []}`
	if err := ValidatePresence(json.RawMessage(minimal)); err != nil {
		t.Fatalf("minimal presence rejected: %v", err)
	}
	cases := map[string]string{
		"not an object":         `[]`,
		"missing at":            `{"guilds": []}`,
		"guilds not an array":   `{"at": 1, "guilds": {}}`,
		"bad guild id":          `{"at": 1, "guilds": [{"id": "abc"}]}`,
		"guild name too long":   `{"at": 1, "guilds": [{"id": "1", "name": "` + strings.Repeat("a", 101) + `"}]}`,
		"channel id not digits": `{"at": 1, "guilds": [{"id": "1", "channels": [{"id": "x", "name": "a"}]}]}`,
		"role without name":     `{"at": 1, "guilds": [{"id": "1", "roles": [{"id": "3"}]}]}`,
		"app not an object":     `{"at": 1, "app": "x"}`,
		"latency not a number":  `{"at": 1, "latencyMs": "fast"}`,
	}
	for name, raw := range cases {
		if err := ValidatePresence(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestDiscordNamesFromPresence(t *testing.T) {
	presence := json.RawMessage(`{"version":"1.0.0","at":1,"guilds":[
	  {"id":"111","name":"Cuervitos","channels":[{"id":"222","name":"minecraft-log"}],
	   "roles":[{"id":"333","name":"mod"}]}]}`)
	got := string(DiscordNamesFromPresence(presence))
	want := `{"guilds":{"111":{"name":"Cuervitos","channels":[{"id":"222","name":"minecraft-log"}],"roles":[{"id":"333","name":"mod"}]}}}`
	if got != want {
		t.Fatalf("derived discord names = %s, want %s", got, want)
	}
	if string(DiscordNamesFromPresence(nil)) != `{"guilds":{}}` {
		t.Fatal("empty presence must yield an empty guilds map")
	}
}

func TestInboxEnqueueValidation(t *testing.T) {
	in := NewInbox()
	now := int64(1_700_000_000)

	item, err := in.Enqueue(InboxActionSendMessage, json.RawMessage(`{"channelId":"222","title":"Aviso","text":"Hola"}`), now)
	if err != nil {
		t.Fatalf("valid send_message rejected: %v", err)
	}
	if item.ID != 1 || item.Status != "queued" || item.ExpiresAt != now+inboxActionTTL {
		t.Fatalf("unexpected item: %+v", item)
	}
	if len(item.Payload) == 0 || string(item.Payload[:1]) != "{" {
		t.Fatalf("payload must be stored compacted: %s", item.Payload)
	}

	bad := []struct {
		kind    string
		payload string
	}{
		{InboxActionSendMessage, `{"channelId":"abc","text":"x"}`},
		{InboxActionSendMessage, `{"channelId":"222"}`},
		{InboxActionSendMessage, `{"channelId":"222","text":"   "}`},
		{InboxActionSendMessage, `{"channelId":"222","title":"` + strings.Repeat("a", maxActionTitle+1) + `"}`},
		{InboxActionSendMessage, `{"channelId":"222","text":"` + strings.Repeat("a", maxActionText+1) + `"}`},
		{InboxActionSendMessage, `[]`},
		{InboxActionSyncNow, `{"unexpected":true}`},
		{"drop_everything", `{}`},
	}
	for i, tc := range bad {
		if _, err := in.Enqueue(tc.kind, json.RawMessage(tc.payload), now); err == nil {
			t.Errorf("case %d (%s %s): expected an error", i, tc.kind, tc.payload)
		}
	}
	if in.NextID != 1 {
		t.Fatalf("rejected actions must not consume ids, got nextId=%d", in.NextID)
	}
}

func TestInboxItemsAfterAckAndRecent(t *testing.T) {
	in := NewInbox()
	now := int64(1_700_000_000)
	for i := 0; i < 3; i++ {
		if _, err := in.Enqueue(InboxActionSyncNow, nil, now+int64(i)); err != nil {
			t.Fatal(err)
		}
	}
	if got := len(in.ItemsAfter(0)); got != 3 {
		t.Fatalf("items after 0 = %d, want 3", got)
	}
	if got := len(in.ItemsAfter(1)); got != 2 {
		t.Fatalf("items after 1 = %d, want 2", got)
	}

	item, found, already := in.Ack(2, true, "", json.RawMessage(`{"applied":true,"revision":8}`), now+10)
	if !found || already || item.Status != "done" || item.AckedAt != now+10 {
		t.Fatalf("unexpected ack result: %+v found=%v already=%v", item, found, already)
	}
	if string(item.Result) != `{"applied":true,"revision":8}` {
		t.Fatalf("result not stored: %s", item.Result)
	}
	if _, _, already := in.Ack(2, false, "late", nil, now+11); !already {
		t.Fatal("second ack must report already-acked")
	}
	if _, found, _ := in.Ack(99, true, "", nil, now); found {
		t.Fatal("unknown action must report not found")
	}
	// Acked actions are no longer served to the bot.
	remaining := in.ItemsAfter(0)
	if len(remaining) != 2 || remaining[0].ID != 1 || remaining[1].ID != 3 {
		t.Fatalf("queued items wrong after ack: %+v", remaining)
	}

	failed, found, _ := in.Ack(3, false, "channel not found", nil, now+12)
	if !found || failed.Status != "failed" || failed.Error != "channel not found" {
		t.Fatalf("unexpected failed ack: %+v", failed)
	}

	recent := in.Recent(2)
	if len(recent) != 2 || recent[0].ID != 2 || recent[1].ID != 3 {
		t.Fatalf("recent(2) = %+v", recent)
	}
}

func TestInboxRingKeepsLastItems(t *testing.T) {
	in := NewInbox()
	for i := 0; i < inboxMaxItems+10; i++ {
		if _, err := in.Enqueue(InboxActionReregisterCommands, nil, int64(i)); err != nil {
			t.Fatal(err)
		}
	}
	if len(in.Items) != inboxMaxItems {
		t.Fatalf("ring kept %d items, want %d", len(in.Items), inboxMaxItems)
	}
	if in.Items[0].ID != 11 || in.Items[len(in.Items)-1].ID != inboxMaxItems+10 {
		t.Fatalf("ring dropped the wrong end: first=%d last=%d", in.Items[0].ID, in.Items[len(in.Items)-1].ID)
	}
}

func TestApplyOnboardingUpdate(t *testing.T) {
	var cur Onboarding
	cur, err := applyOnboardingUpdate(cur, []byte(`{"testOk":true}`), 100)
	if err != nil || cur.TestOkAt != 100 || cur.DoneAt != 0 {
		t.Fatalf("testOk update failed: %+v %v", cur, err)
	}
	cur, err = applyOnboardingUpdate(cur, []byte(`{"done":true}`), 200)
	if err != nil || cur.DoneAt != 200 || cur.TestOkAt != 100 {
		t.Fatalf("done update failed: %+v %v", cur, err)
	}
	cur, err = applyOnboardingUpdate(cur, []byte(`{"done":false}`), 300)
	if err != nil || cur.DoneAt != 0 || cur.SkippedAt != 0 {
		t.Fatalf("re-open failed: %+v %v", cur, err)
	}
	cur, err = applyOnboardingUpdate(cur, []byte(`{"skipped":true}`), 400)
	if err != nil || cur.SkippedAt != 400 {
		t.Fatalf("skip failed: %+v %v", cur, err)
	}
	if _, err := applyOnboardingUpdate(cur, []byte(`{"bogus":1}`), 500); err == nil {
		t.Fatal("unknown onboarding keys must be rejected")
	}
	if _, err := applyOnboardingUpdate(cur, []byte(`not json`), 500); err == nil {
		t.Fatal("invalid JSON must be rejected")
	}
}
