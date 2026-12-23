package main

import (
	"encoding/json"
	"strconv"
	"time"

	pluginproto "github.com/gameap/gameap/pkg/plugin/proto"
)

const (
	lifecycleKey   = "lifecycle"
	lifecycleLimit = 200
	lifecycleTTL   = 7 * 24 * time.Hour
	lifecycleKind  = "server_action"
)

// lifecycleNotice is one server start/stop/restart announcement queued by the
// plugin from the panel's SERVER_POST_* events (contract/notices.schema.json).
type lifecycleNotice struct {
	ID       int64  `json:"id"`
	Kind     string `json:"kind"`
	Action   string `json:"action"`
	At       int64  `json:"at"`
	ServerID string `json:"server_id"`
	ActorID  *int64 `json:"actor_id,omitempty"`
}

// lifecycleQueue is the bounded queue persisted in gameap-storage under
// lifecycleKey. Ids are monotonic; the bot keeps its own cursor per server.
type lifecycleQueue struct {
	NextID int64             `json:"nextId"`
	Items  []lifecycleNotice `json:"items"`
}

// lifecycleActionNames are the actions with a toggle in notices.lifecycle.
var lifecycleActionNames = []string{"start", "stop", "restart"}

var defaultLifecycleJSON = json.RawMessage(`{"start":true,"stop":true,"restart":true}`)

// mapLifecycleEvent maps the panel's server lifecycle post-events to the
// notice action. Only POST_* events are used: they fire once the panel has
// queued the daemon task.
func mapLifecycleEvent(t pluginproto.EventType) (string, bool) {
	switch t {
	case pluginproto.EventType_EVENT_TYPE_SERVER_POST_START:
		return "start", true
	case pluginproto.EventType_EVENT_TYPE_SERVER_POST_STOP:
		return "stop", true
	case pluginproto.EventType_EVENT_TYPE_SERVER_POST_RESTART:
		return "restart", true
	default:
		return "", false
	}
}

// lifecycleNoticeFromEvent builds the notice for a SERVER_POST_* event, or
// reports false when the event must be ignored: unknown type, no server, or no
// authenticated user. Events triggered by other plugins (Idle Auto-Stop uses
// the servercontrol host module) or by the daemon carry no user id; those
// owners publish their own notices, so announcing them here would duplicate.
func lifecycleNoticeFromEvent(event *pluginproto.Event) (lifecycleNotice, bool) {
	if event == nil {
		return lifecycleNotice{}, false
	}
	action, ok := mapLifecycleEvent(event.GetType())
	if !ok {
		return lifecycleNotice{}, false
	}
	ctx := event.GetContext()
	if ctx == nil || ctx.UserId == nil || *ctx.UserId == 0 {
		return lifecycleNotice{}, false
	}
	serverEvent := event.GetServerEvent()
	if serverEvent == nil || serverEvent.GetServer() == nil || serverEvent.GetServer().GetId() == 0 {
		return lifecycleNotice{}, false
	}
	actor := int64(*ctx.UserId)
	at := event.GetTimestamp()
	if at <= 0 {
		at = time.Now().Unix()
	}
	return lifecycleNotice{
		Kind:     lifecycleKind,
		Action:   action,
		At:       at,
		ServerID: strconv.FormatUint(serverEvent.GetServer().GetId(), 10),
		ActorID:  &actor,
	}, true
}

// ensureNoticesLifecycle adds the lifecycle flags and the discordconfig source
// to a stored notices section when missing, leaving every other key intact.
func ensureNoticesLifecycle(raw json.RawMessage) (json.RawMessage, bool) {
	root, err := objectOf(raw, "notices")
	if err != nil {
		return raw, false
	}
	changed := false
	if _, ok := root["lifecycle"]; !ok {
		root["lifecycle"] = defaultLifecycleJSON
		changed = true
	}
	var sources map[string]json.RawMessage
	if rawSources, ok := root["sources"]; ok && !isJSONNull(rawSources) {
		if parsed, err := objectOf(rawSources, "notices.sources"); err == nil {
			sources = parsed
		}
	}
	if sources == nil {
		sources = map[string]json.RawMessage{}
	}
	if _, ok := sources["discordconfig"]; !ok {
		sources["discordconfig"] = json.RawMessage(`{"enabled":true}`)
		changed = true
	}
	if !changed {
		return raw, false
	}
	srcRaw, err := json.Marshal(sources)
	if err != nil {
		return raw, false
	}
	root["sources"] = srcRaw
	out, err := json.Marshal(root)
	if err != nil {
		return raw, false
	}
	return out, true
}

// noticesLifecycleEnabled reports whether an action (start|stop|restart) is
// enabled in a notices section. Missing lifecycle or flags default to true.
func noticesLifecycleEnabled(noticesRaw json.RawMessage, action string) bool {
	root, err := objectOf(noticesRaw, "notices")
	if err != nil {
		return true
	}
	rawLife, ok := root["lifecycle"]
	if !ok || isJSONNull(rawLife) {
		return true
	}
	life, err := objectOf(rawLife, "notices.lifecycle")
	if err != nil {
		return true
	}
	v, ok := life[action]
	if !ok {
		return true
	}
	on, err := boolOf(v, "lifecycle."+action)
	if err != nil {
		return true
	}
	return on
}

// pruneLifecycleQueue drops notices older than lifecycleTTL and keeps at most
// the newest lifecycleLimit items (newest last).
func pruneLifecycleQueue(q *lifecycleQueue, now time.Time) {
	if q == nil {
		return
	}
	cutoff := now.Add(-lifecycleTTL).Unix()
	kept := q.Items[:0]
	for _, item := range q.Items {
		if item.At > 0 && item.At < cutoff {
			continue
		}
		kept = append(kept, item)
	}
	if len(kept) > lifecycleLimit {
		kept = kept[len(kept)-lifecycleLimit:]
	}
	if len(kept) == 0 {
		q.Items = []lifecycleNotice{}
		return
	}
	q.Items = append([]lifecycleNotice(nil), kept...)
}

// appendLifecycleItem assigns the next id (and a timestamp when missing) and
// prunes the queue.
func appendLifecycleItem(q *lifecycleQueue, notice lifecycleNotice, now time.Time) {
	if q.NextID < 1 {
		q.NextID = 1
	}
	if notice.ID == 0 {
		notice.ID = q.NextID
		q.NextID++
	} else if notice.ID >= q.NextID {
		q.NextID = notice.ID + 1
	}
	if notice.At <= 0 {
		notice.At = now.Unix()
	}
	if notice.Kind == "" {
		notice.Kind = lifecycleKind
	}
	q.Items = append(q.Items, notice)
	pruneLifecycleQueue(q, now)
}
