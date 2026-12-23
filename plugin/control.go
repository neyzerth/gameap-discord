package main

// Pure control-plane model: bot presence validation (and the guild/channel/role
// names derived for the page), the panel -> bot action inbox and the onboarding
// document. No host calls — testable with `go test ./...` on the host.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"regexp"
)

var rePluginID = regexp.MustCompile(`^[a-z0-9_-]{1,64}$`)

const (
	maxPresenceBytes    = 512 * 1024
	maxPresenceGuilds   = 200
	maxPresenceChannels = 500
	maxPresenceRoles    = 500
)

// ValidatePresence checks the shape and size of the presence ping the bot posts
// to /bot/ping (contract/presence.example.json).
func ValidatePresence(raw json.RawMessage) error {
	if len(raw) > maxPresenceBytes {
		return fmt.Errorf("presence is too large (max %d bytes)", maxPresenceBytes)
	}
	root, err := objectOf(raw, "presence")
	if err != nil {
		return err
	}
	if at, ok := root["at"]; !ok {
		return fmt.Errorf("presence.at is required")
	} else if _, err := numberOf(at, "presence.at"); err != nil {
		return err
	}
	if v, ok := root["version"]; ok && !isJSONNull(v) {
		if _, err := stringOf(v, "presence.version"); err != nil {
			return err
		}
	}
	if v, ok := root["startedAt"]; ok && !isJSONNull(v) {
		if _, err := numberOf(v, "presence.startedAt"); err != nil {
			return err
		}
	}
	if v, ok := root["app"]; ok && !isJSONNull(v) {
		app, err := objectOf(v, "presence.app")
		if err != nil {
			return err
		}
		if id, ok := app["id"]; ok && !isJSONNull(id) {
			if _, err := stringOf(id, "presence.app.id"); err != nil {
				return err
			}
		}
		if tag, ok := app["tag"]; ok && !isJSONNull(tag) {
			s, err := stringOf(tag, "presence.app.tag")
			if err != nil {
				return err
			}
			if len(s) > 100 {
				return fmt.Errorf("presence.app.tag is longer than 100 characters")
			}
		}
	}
	for _, key := range []string{"latencyMs", "appliedRevision"} {
		if v, ok := root[key]; ok && !isJSONNull(v) {
			if _, err := numberOf(v, "presence."+key); err != nil {
				return err
			}
		}
	}
	if v, ok := root["guilds"]; ok && !isJSONNull(v) {
		var guilds []json.RawMessage
		if json.Unmarshal(v, &guilds) != nil {
			return fmt.Errorf("presence.guilds must be an array")
		}
		if len(guilds) > maxPresenceGuilds {
			return fmt.Errorf("presence has too many guilds (max %d)", maxPresenceGuilds)
		}
		for gi, guildRaw := range guilds {
			guild, err := objectOf(guildRaw, fmt.Sprintf("presence.guilds[%d]", gi))
			if err != nil {
				return err
			}
			id, err := stringOf(guild["id"], fmt.Sprintf("presence.guilds[%d].id", gi))
			if err != nil {
				return err
			}
			if !reDigits.MatchString(id) {
				return fmt.Errorf("presence.guilds[%d].id (%q) must be a numeric guild id", gi, id)
			}
			if nameRaw, ok := guild["name"]; ok && !isJSONNull(nameRaw) {
				name, err := stringOf(nameRaw, "guild name")
				if err != nil {
					return err
				}
				if len(name) > 100 {
					return fmt.Errorf("presence.guilds[%d].name is longer than 100 characters", gi)
				}
			}
			for _, field := range []string{"channels", "roles"} {
				fieldRaw, ok := guild[field]
				if !ok || isJSONNull(fieldRaw) {
					continue
				}
				var items []json.RawMessage
				if json.Unmarshal(fieldRaw, &items) != nil {
					return fmt.Errorf("presence.guilds[%d].%s must be an array", gi, field)
				}
				limit := maxPresenceChannels
				if field == "roles" {
					limit = maxPresenceRoles
				}
				if len(items) > limit {
					return fmt.Errorf("presence.guilds[%d] has too many %s (max %d)", gi, field, limit)
				}
				for ii, itemRaw := range items {
					entry, err := objectOf(itemRaw, fmt.Sprintf("presence.guilds[%d].%s[%d]", gi, field, ii))
					if err != nil {
						return err
					}
					itemID, err := stringOf(entry["id"], "id")
					if err != nil {
						return err
					}
					if !reDigits.MatchString(itemID) {
						return fmt.Errorf("presence.guilds[%d].%s[%d].id (%q) must be a numeric id", gi, field, ii, itemID)
					}
					name, err := stringOf(entry["name"], "name")
					if err != nil {
						return err
					}
					if len(name) > 100 {
						return fmt.Errorf("presence.guilds[%d].%s[%d].name is longer than 100 characters", gi, field, ii)
					}
				}
			}
		}
	}
	return nil
}

// DiscordNamesFromPresence derives the {"guilds":{id:{name,channels,roles}}}
// document the page uses for its pickers, out of the stored presence.
func DiscordNamesFromPresence(presenceRaw json.RawMessage) json.RawMessage {
	empty := json.RawMessage(`{"guilds":{}}`)
	if len(bytes.TrimSpace(presenceRaw)) == 0 || isJSONNull(presenceRaw) {
		return empty
	}
	var doc struct {
		Guilds []struct {
			ID       string               `json:"id"`
			Name     string               `json:"name"`
			Channels []discordMetaChannel `json:"channels"`
			Roles    []discordMetaRole    `json:"roles"`
		} `json:"guilds"`
	}
	if err := json.Unmarshal(presenceRaw, &doc); err != nil {
		return empty
	}
	guilds := map[string]discordMetaGuild{}
	for _, g := range doc.Guilds {
		if g.ID == "" {
			continue
		}
		guilds[g.ID] = discordMetaGuild{Name: g.Name, Channels: g.Channels, Roles: g.Roles}
	}
	out, err := json.Marshal(discordMeta{Guilds: guilds})
	if err != nil {
		return empty
	}
	return out
}

// --- Action inbox ------------------------------------------------------------------

const (
	InboxActionSendMessage        = "send_message"
	InboxActionSyncNow            = "sync_now"
	InboxActionReregisterCommands = "reregister_commands"

	inboxMaxItems     = 50
	inboxActionTTL    = 600 // seconds an action stays valid for the bot
	maxActionTitle    = 200
	maxActionText     = 4000
	maxActionErrorLen = 300
)

// InboxItem is one panel -> bot action. Activity: queued -> done|failed.
type InboxItem struct {
	ID        int64           `json:"id"`
	Kind      string          `json:"kind"`
	Payload   json.RawMessage `json:"payload,omitempty"`
	CreatedAt int64           `json:"createdAt"`
	ExpiresAt int64           `json:"expiresAt"`
	Status    string          `json:"status"`
	Error     string          `json:"error,omitempty"`
	Result    json.RawMessage `json:"result,omitempty"`
	AckedAt   int64           `json:"ackedAt,omitempty"`
}

// Inbox is the stored document: a monotonically increasing id and the last
// inboxMaxItems actions.
type Inbox struct {
	NextID int64       `json:"nextId"`
	Items  []InboxItem `json:"items"`
}

func NewInbox() Inbox {
	return Inbox{Items: []InboxItem{}}
}

// Normalize fills nil slices so the JSON always has the same shape.
func (in *Inbox) Normalize() {
	if in.Items == nil {
		in.Items = []InboxItem{}
	}
}

func validateActionPayload(kind string, payload json.RawMessage) error {
	switch kind {
	case InboxActionSendMessage:
		entry, err := objectOf(payload, "payload")
		if err != nil {
			return err
		}
		channelID, err := stringOf(entry["channelId"], "payload.channelId")
		if err != nil {
			return err
		}
		if !reDigits.MatchString(channelID) || len(channelID) > 32 {
			return fmt.Errorf("payload.channelId (%q) must be a numeric channel id", channelID)
		}
		title := ""
		if v, ok := entry["title"]; ok && !isJSONNull(v) {
			title, err = stringOf(v, "payload.title")
			if err != nil {
				return err
			}
		}
		text := ""
		if v, ok := entry["text"]; ok && !isJSONNull(v) {
			text, err = stringOf(v, "payload.text")
			if err != nil {
				return err
			}
		}
		if len(title) > maxActionTitle {
			return fmt.Errorf("payload.title is longer than %d characters", maxActionTitle)
		}
		if len(text) > maxActionText {
			return fmt.Errorf("payload.text is longer than %d characters", maxActionText)
		}
		if len(bytes.TrimSpace([]byte(title))) == 0 && len(bytes.TrimSpace([]byte(text))) == 0 {
			return fmt.Errorf("payload needs a non-empty title or text")
		}
		return nil
	case InboxActionSyncNow, InboxActionReregisterCommands:
		trimmed := bytes.TrimSpace(payload)
		if len(trimmed) == 0 || isJSONNull(trimmed) {
			return nil
		}
		entry, err := objectOf(trimmed, "payload")
		if err != nil {
			return err
		}
		if len(entry) > 0 {
			return fmt.Errorf("%s does not take a payload", kind)
		}
		return nil
	default:
		return fmt.Errorf("unknown action kind %q", kind)
	}
}

// Enqueue validates and appends one action, expiring it after inboxActionTTL.
func (in *Inbox) Enqueue(kind string, payload json.RawMessage, now int64) (InboxItem, error) {
	if err := validateActionPayload(kind, payload); err != nil {
		return InboxItem{}, err
	}
	in.Normalize()
	in.NextID++
	stored := json.RawMessage(`{}`)
	if trimmed := bytes.TrimSpace(payload); len(trimmed) > 0 && !isJSONNull(trimmed) {
		stored = compactJSON(trimmed)
	}
	item := InboxItem{
		ID:        in.NextID,
		Kind:      kind,
		Payload:   stored,
		CreatedAt: now,
		ExpiresAt: now + inboxActionTTL,
		Status:    "queued",
	}
	in.Items = append(in.Items, item)
	if len(in.Items) > inboxMaxItems {
		in.Items = in.Items[len(in.Items)-inboxMaxItems:]
	}
	return item, nil
}

// ItemsAfter returns the queued actions with id > after, oldest first.
func (in *Inbox) ItemsAfter(after int64) []InboxItem {
	out := []InboxItem{}
	for _, item := range in.Items {
		if item.ID > after && item.Status == "queued" {
			out = append(out, item)
		}
	}
	return out
}

// Ack records the bot's outcome for one action. found=false when the id is
// unknown; already=true when it was acknowledged before.
func (in *Inbox) Ack(id int64, ok bool, errMsg string, result json.RawMessage, now int64) (item InboxItem, found bool, already bool) {
	for i := range in.Items {
		if in.Items[i].ID != id {
			continue
		}
		if in.Items[i].Status != "queued" {
			return in.Items[i], true, true
		}
		if ok {
			in.Items[i].Status = "done"
		} else {
			in.Items[i].Status = "failed"
			msg := errMsg
			if len(msg) > maxActionErrorLen {
				msg = msg[:maxActionErrorLen]
			}
			if msg == "" {
				msg = "failed"
			}
			in.Items[i].Error = msg
		}
		if trimmed := bytes.TrimSpace(result); len(trimmed) > 0 && !isJSONNull(trimmed) {
			in.Items[i].Result = compactJSON(trimmed)
		}
		in.Items[i].AckedAt = now
		return in.Items[i], true, false
	}
	return InboxItem{}, false, false
}

// Recent returns the last n actions (all statuses), oldest first.
func (in *Inbox) Recent(n int) []InboxItem {
	if n <= 0 || len(in.Items) == 0 {
		return []InboxItem{}
	}
	start := len(in.Items) - n
	if start < 0 {
		start = 0
	}
	out := make([]InboxItem, len(in.Items)-start)
	copy(out, in.Items[start:])
	return out
}

// --- Onboarding ------------------------------------------------------------------------

// Onboarding is the wizard progress stored apart from the bundle.
type Onboarding struct {
	DoneAt    int64 `json:"doneAt,omitempty"`
	TestOkAt  int64 `json:"testOkAt,omitempty"`
	SkippedAt int64 `json:"skippedAt,omitempty"`
}

type onboardingUpdate struct {
	Done    *bool `json:"done"`
	TestOk  *bool `json:"testOk"`
	Skipped *bool `json:"skipped"`
}

// applyOnboardingUpdate applies a partial update: {done|skipped|testOk: bool}.
// Unknown keys and non-boolean values are rejected.
func applyOnboardingUpdate(cur Onboarding, body []byte, now int64) (Onboarding, error) {
	var upd onboardingUpdate
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&upd); err != nil {
		return cur, fmt.Errorf("invalid onboarding body: %v", err)
	}
	if upd.Done != nil {
		if *upd.Done {
			cur.DoneAt = now
			cur.SkippedAt = 0
		} else {
			cur.DoneAt = 0
			cur.SkippedAt = 0
		}
	}
	if upd.Skipped != nil {
		if *upd.Skipped {
			cur.SkippedAt = now
			cur.DoneAt = 0
		} else {
			cur.SkippedAt = 0
		}
	}
	if upd.TestOk != nil {
		if *upd.TestOk {
			cur.TestOkAt = now
		} else {
			cur.TestOkAt = 0
		}
	}
	return cur, nil
}

// ValidateNotices checks the `notices` section: which plugins may send notices
// (`{ "sources": { "<pluginId>": { "enabled": bool } } }`) and the lifecycle
// toggles (`"lifecycle": { "start": bool, "stop": bool, "restart": bool }`).
func ValidateNotices(raw json.RawMessage) error {
	root, err := objectOf(raw, "notices")
	if err != nil {
		return err
	}
	for key := range root {
		if key != "sources" && key != "lifecycle" {
			return fmt.Errorf("notices: unknown key %q (only sources and lifecycle are allowed)", key)
		}
	}
	rawSources, ok := root["sources"]
	if ok && !isJSONNull(rawSources) {
		sources, err := objectOf(rawSources, "notices.sources")
		if err != nil {
			return err
		}
		for id, entryRaw := range sources {
			if !rePluginID.MatchString(id) {
				return fmt.Errorf("notices.sources: %q is not a valid plugin id (^[a-z0-9_-]{1,64}$)", id)
			}
			entry, err := objectOf(entryRaw, "notices.sources."+id)
			if err != nil {
				return err
			}
			for key := range entry {
				if key != "enabled" {
					return fmt.Errorf("notices.sources.%s: unknown key %q", id, key)
				}
			}
			if v, ok := entry["enabled"]; ok {
				if _, err := boolOf(v, "notices.sources."+id+".enabled"); err != nil {
					return err
				}
			}
		}
	}
	if rawLife, ok := root["lifecycle"]; ok && !isJSONNull(rawLife) {
		life, err := objectOf(rawLife, "notices.lifecycle")
		if err != nil {
			return err
		}
		for key := range life {
			if key != "start" && key != "stop" && key != "restart" {
				return fmt.Errorf("notices.lifecycle: unknown key %q", key)
			}
		}
		for _, action := range lifecycleActionNames {
			if v, ok := life[action]; ok {
				if _, err := boolOf(v, "notices.lifecycle."+action); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

// DefaultNotices returns the notices section used when a legacy bundle does not
// have one: the Idle Auto-Stop source is enabled only when some server already
// has the per-server pluginNotices flag on; the plugin's own source is always
// present (the bot polls it for lifecycle notices) and lifecycle defaults to
// start/stop/restart enabled.
func DefaultNotices(serversRaw json.RawMessage) json.RawMessage {
	enabled := false
	if len(bytes.TrimSpace(serversRaw)) > 0 {
		if servers, err := objectOf(serversRaw, "servers"); err == nil {
			for _, entryRaw := range servers {
				entry, err := objectOf(entryRaw, "server")
				if err != nil {
					continue
				}
				if v, ok := entry["pluginNotices"]; ok {
					if on, err := boolOf(v, "pluginNotices"); err == nil && on {
						enabled = true
						break
					}
				}
			}
		}
	}
	sources := map[string]any{"discordconfig": map[string]any{"enabled": true}}
	if enabled {
		sources["autostop"] = map[string]any{"enabled": true}
	}
	out, err := json.Marshal(map[string]any{
		"sources":   sources,
		"lifecycle": map[string]bool{"start": true, "stop": true, "restart": true},
	})
	if err != nil {
		return json.RawMessage(`{"sources":{"discordconfig":{"enabled":true}},"lifecycle":{"start":true,"stop":true,"restart":true}}`)
	}
	return out
}
