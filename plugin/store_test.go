package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const sampleServers = `{
  "9": {"alias": "cuervitos", "label": "Cuervitos MC", "emoji": "🐦", "announce": true,
        "logPath": "/gameap/cuervitos-mc/logs/latest.log",
        "autoStop": {"hours": 2, "warnMinutes": 15}},
  "11": {"alias": "sotf", "label": "Sons of the Forest", "announce": true, "pluginNotices": true,
         "extraKeyFromTheFuture": {"keep": true}}
}`

const sampleGuilds = `{
  "defaults": {"operatorRoleIds": [], "commandRoles": {}, "adminBypass": true,
               "feedChannelId": null, "servers": null, "locale": null},
  "guilds": {
    "1408342037538799616": {"feedChannelId": "1554590063541620897", "operatorRoleIds": [],
      "servers": null, "locale": "es-MX", "commandRoles": {"start": ["123"]}},
    "1555348847084052630": {"feedChannelId": "1555355532066562148", "operatorRoleIds": ["999"],
      "servers": ["9"], "locale": "es-MX", "commandRoles": {}, "feeds": {"9": "111"}}
  }
}`

const sampleCommands = `{"guilds": {"1555348847084052630": {"whitelistgate": {
  "description": "Administra la whitelist del servidor",
  "server": "9", "ephemeral": true,
  "subcommands": {
    "add": {"description": "Agrega un jugador y recarga",
      "templates": ["whitelistgate add {player}", "whitelistgate reload"],
      "options": [{"name": "player", "type": "string", "required": true,
        "description": "Nombre del jugador", "source": "players",
        "pattern": "^[A-Za-z0-9_]{3,16}$"}]},
    "reload": {"description": "Recarga la whitelist", "template": "whitelistgate reload"}
  }
}}}}`

const samplePower = `{"enabled": true,
  "nut": {"host": "127.0.0.1", "port": 3493, "ups": "cyberpower", "timeoutMs": 3000},
  "pollMs": 10000, "servers": ["9"], "channels": {"1555348847084052630": "1555355532066562148"},
  "notifyEveryoneOnLowBattery": true, "stopServersOnLowBattery": true,
  "stopDelayMs": 5000, "imminentOnBatteryMs": 120000}`

const sampleEvent = `{"enabled": true, "graceHours": 12, "events": [
  {"at": "2026-12-31T20:00:00-08:00", "channels": ["1554590063541620897"], "content": "Feliz año"}]}`

func TestValidSectionsPass(t *testing.T) {
	valid := map[string]string{
		SectionServers: sampleServers, SectionGuilds: sampleGuilds,
		SectionCommands: sampleCommands, SectionPower: samplePower, SectionEvent: sampleEvent,
	}
	for name, raw := range valid {
		if err := ValidateSection(name, json.RawMessage(raw)); err != nil {
			t.Errorf("%s: unexpected error: %v", name, err)
		}
	}
}

func TestEmptyObjectSectionsPass(t *testing.T) {
	for _, name := range []string{SectionServers, SectionGuilds, SectionCommands, SectionPower, SectionEvent} {
		if err := ValidateSection(name, json.RawMessage(`{}`)); err != nil {
			t.Errorf("%s: empty object should be allowed: %v", name, err)
		}
	}
}

func TestSectionsMustBeObjects(t *testing.T) {
	for _, raw := range []string{`null`, `[]`, `"x"`, `3`} {
		if err := ValidateSection(SectionServers, json.RawMessage(raw)); err == nil {
			t.Errorf("servers=%s should be rejected", raw)
		}
	}
}

func TestServersValidation(t *testing.T) {
	cases := map[string]string{
		"non numeric id":      `{"abc": {"alias": "x"}}`,
		"bad alias":           `{"9": {"alias": "Cuervitos MC"}}`,
		"duplicate alias":     `{"9": {"alias": "same"}, "10": {"alias": "same"}}`,
		"announce not bool":   `{"9": {"announce": "yes"}}`,
		"empty logPath":       `{"9": {"logPath": "  "}}`,
		"autoStop hours":      `{"9": {"autoStop": {"hours": 0}}}`,
		"autoStop too long":   `{"9": {"autoStop": {"hours": 999}}}`,
		"warn out of range":   `{"9": {"autoStop": {"warnMinutes": 500}}}`,
		"entry not an object": `{"9": "nope"}`,
	}
	for name, raw := range cases {
		if err := ValidateSection(SectionServers, json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	// Unknown keys inside an entry are preserved, not rejected.
	if err := ValidateSection(SectionServers, json.RawMessage(sampleServers)); err != nil {
		t.Fatalf("sample servers must be accepted: %v", err)
	}
}

func TestGuildsValidation(t *testing.T) {
	cases := map[string]string{
		"unknown top-level key": `{"guild": {}}`,
		"non numeric guild id":  `{"guilds": {"abc": {}}}`,
		"channel id number":     `{"guilds": {"1": {"feedChannelId": 123}}}`,
		"servers as numbers":    `{"guilds": {"1": {"servers": [9]}}}`,
		"locale bad shape":      `{"guilds": {"1": {"locale": "es_MX!"}}}`,
		"role list bad":         `{"guilds": {"1": {"operatorRoleIds": ["abc"]}}}`,
		"commandRoles bad":      `{"guilds": {"1": {"commandRoles": {"start": ["x"]}}}}`,
		"adminBypass not bool":  `{"guilds": {"1": {"adminBypass": "no"}}}`,
		"feeds bad channel":     `{"guilds": {"1": {"feeds": {"9": "x"}}}}`,
		"defaults not object":   `{"defaults": []}`,
	}
	for name, raw := range cases {
		if err := ValidateSection(SectionGuilds, json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestCommandsValidation(t *testing.T) {
	cases := map[string]string{
		"builtin collision":  `{"guilds": {"1": {"start": {"description": "x", "template": "start"}}}}`,
		"name shape":         `{"guilds": {"1": {"Bad Name": {"description": "x", "template": "y"}}}}`,
		"no description":     `{"guilds": {"1": {"cmd": {"template": "y"}}}}`,
		"both templates":     `{"guilds": {"1": {"cmd": {"description": "d", "template": "a", "templates": ["b"]}}}}`,
		"no template":        `{"guilds": {"1": {"cmd": {"description": "d"}}}}`,
		"semicolon":          `{"guilds": {"1": {"cmd": {"description": "d", "template": "a; b"}}}}`,
		"newline":            `{"guilds": {"1": {"cmd": {"description": "d", "template": "a\nb"}}}}`,
		"bad option type":    `{"guilds": {"1": {"cmd": {"description": "d", "template": "a {p}", "options": [{"name": "p", "type": "number", "description": "d"}]}}}}`,
		"unused option":      `{"guilds": {"1": {"cmd": {"description": "d", "template": "a", "options": [{"name": "p", "type": "string", "description": "d"}]}}}}`,
		"missing option":     `{"guilds": {"1": {"cmd": {"description": "d", "template": "a {p}"}}}}`,
		"players on integer": `{"guilds": {"1": {"cmd": {"description": "d", "template": "a {p}", "options": [{"name": "p", "type": "integer", "description": "d", "source": "players"}]}}}}`,
		"bad pattern":        `{"guilds": {"1": {"cmd": {"description": "d", "template": "a {p}", "options": [{"name": "p", "type": "string", "description": "d", "pattern": "(["}]}}}}`,
		"empty subcommands":  `{"guilds": {"1": {"cmd": {"description": "d", "subcommands": {}}}}}`,
	}
	for name, raw := range cases {
		if err := ValidateSection(SectionCommands, json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	if err := ValidateSection(SectionCommands, json.RawMessage(sampleCommands)); err != nil {
		t.Fatalf("sample commands must be accepted: %v", err)
	}
}

func TestPowerValidation(t *testing.T) {
	cases := map[string]string{
		"enabled not bool":  `{"enabled": "yes"}`,
		"port out of range": `{"nut": {"port": 70000}}`,
		"empty ups":         `{"enabled": true, "nut": {"ups": " "}}`,
		"poll too small":    `{"pollMs": 10}`,
		"servers numbers":   `{"servers": [9]}`,
		"channel bad":       `{"channels": {"1": "abc"}}`,
		"delay too large":   `{"stopDelayMs": 999999}`,
	}
	for name, raw := range cases {
		if err := ValidateSection(SectionPower, json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	// Disabled power watch: an empty UPS name is fine (the page sends a draft
	// with enabled=false and no UPS while the operator fills the form).
	if err := ValidateSection(SectionPower, json.RawMessage(`{"enabled": false, "nut": {"host": "127.0.0.1", "ups": ""}}`)); err != nil {
		t.Errorf("disabled power draft should be accepted: %v", err)
	}
}

func TestEventValidation(t *testing.T) {
	cases := map[string]string{
		"bad date":        `{"events": [{"at": "mañana", "channels": ["1"], "content": "x"}]}`,
		"no channels":     `{"events": [{"at": "2026-12-31T20:00:00-08:00", "channels": [], "content": "x"}]}`,
		"empty content":   `{"events": [{"at": "2026-12-31T20:00:00-08:00", "channels": "1", "content": " "}]}`,
		"content too big": `{"events": [{"at": "2026-12-31T20:00:00-08:00", "channels": "1", "content": "` + strings.Repeat("a", 2001) + `"}]}`,
		"not an array":    `{"events": {"at": "x"}}`,
	}
	for name, raw := range cases {
		if err := ValidateSection(SectionEvent, json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestCommandsRejectEmptyTemplatesArray(t *testing.T) {
	raw := `{"guilds":{"1":{"cmd":{"description":"d","templates":[]}}}}`
	if err := ValidateSection(SectionCommands, json.RawMessage(raw)); err == nil {
		t.Fatal("an empty templates array must be rejected (the bot requires at least one line)")
	}
}

func TestDiscordMetaValidation(t *testing.T) {
	valid := `{"guilds":{"111":{"name":"Cuervitos","channels":[{"id":"222","name":"minecraft-log"}],` +
		`"roles":[{"id":"333","name":"mod"}]}}}`
	if err := ValidateDiscordMeta(json.RawMessage(valid)); err != nil {
		t.Fatalf("valid metadata rejected: %v", err)
	}
	if err := ValidateDiscordMeta(json.RawMessage(`{"guilds":{}}`)); err != nil {
		t.Fatalf("empty metadata rejected: %v", err)
	}
	cases := map[string]string{
		"not an object":          `[]`,
		"guilds not object":      `{"guilds":[]}`,
		"bad guild id":           `{"guilds":{"abc":{}}}`,
		"channel id not numeric": `{"guilds":{"1":{"channels":[{"id":"x","name":"a"}]}}}`,
		"channel without name":   `{"guilds":{"1":{"channels":[{"id":"2"}]}}}`,
		"role without name":      `{"guilds":{"1":{"roles":[{"id":"3"}]}}}`,
		"name too long":          `{"guilds":{"1":{"name":"` + strings.Repeat("a", 101) + `"}}}`,
		"channels not array":     `{"guilds":{"1":{"channels":{}}}}`,
	}
	for name, raw := range cases {
		if err := ValidateDiscordMeta(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestApplySectionBumpsRevisionOnlyOnChange(t *testing.T) {
	b := NewBundle()
	if err := b.ApplySection(SectionServers, json.RawMessage(sampleServers)); err != nil {
		t.Fatal(err)
	}
	if b.Revision != 1 {
		t.Fatalf("expected revision 1, got %d", b.Revision)
	}
	if err := b.ApplySection(SectionServers, json.RawMessage(sampleServers)); err != nil {
		t.Fatal(err)
	}
	if b.Revision != 1 {
		t.Fatalf("identical content must not bump the revision, got %d", b.Revision)
	}
	if err := b.ApplySection(SectionServers, json.RawMessage(`{"9":{"alias":"other"}}`)); err != nil {
		t.Fatal(err)
	}
	if b.Revision != 2 {
		t.Fatalf("expected revision 2, got %d", b.Revision)
	}
}

func TestApplySectionRejectsInvalid(t *testing.T) {
	b := NewBundle()
	if err := b.ApplySection(SectionGuilds, json.RawMessage(`{"guilds":{"x":{}}}`)); err == nil {
		t.Fatal("expected an error")
	}
	if b.Revision != 0 {
		t.Fatalf("a rejected section must not bump the revision, got %d", b.Revision)
	}
}

func TestOverrides(t *testing.T) {
	b := NewBundle()
	steps := []struct {
		kind, key, value string
	}{
		{OverrideFeeds, "1:9", `{"on":true,"channelId":"155"}`},
		{OverrideFeeds, "1:11", `false`},
		{OverrideAutostop, "9", `{"hours":2,"warnMinutes":15}`},
		{OverrideLocales, "1", `"es-MX"`},
	}
	for i, step := range steps {
		if err := b.ApplyOverride(step.kind, step.key, json.RawMessage(step.value)); err != nil {
			t.Fatalf("step %d: %v", i, err)
		}
	}
	if b.Revision != 4 {
		t.Fatalf("expected revision 4, got %d", b.Revision)
	}
	if string(b.Overrides[OverrideFeeds]["1:11"]) != "false" {
		t.Fatalf("unexpected feeds override: %s", b.Overrides[OverrideFeeds]["1:11"])
	}
	// null deletes and bumps; deleting a missing key does nothing.
	if err := b.ApplyOverride(OverrideAutostop, "9", json.RawMessage(`null`)); err != nil {
		t.Fatal(err)
	}
	if _, ok := b.Overrides[OverrideAutostop]["9"]; ok {
		t.Fatal("override should have been deleted")
	}
	if b.Revision != 5 {
		t.Fatalf("delete should bump the revision, got %d", b.Revision)
	}
	if err := b.ApplyOverride(OverrideAutostop, "9", json.RawMessage(`null`)); err != nil {
		t.Fatal(err)
	}
	if b.Revision != 5 {
		t.Fatalf("deleting a missing key must not bump the revision, got %d", b.Revision)
	}
}

func TestOverridesValidation(t *testing.T) {
	b := NewBundle()
	cases := []struct{ kind, key, value string }{
		{OverrideFeeds, "9", `true`},
		{OverrideFeeds, "1:9", `{"on":"yes"}`},
		{OverrideFeeds, "1:9", `{"channelId":123}`},
		{OverrideAutostop, "9", `{"hours":0}`},
		{OverrideAutostop, "9", `{"hours":999}`},
		{OverrideAutostop, "x", `{"hours":2}`},
		{OverrideLocales, "1", `"es_MX!"`},
		{OverrideLocales, "1", `5`},
		{"other", "1", `true`},
	}
	for i, tc := range cases {
		if err := b.ApplyOverride(tc.kind, tc.key, json.RawMessage(tc.value)); err == nil {
			t.Errorf("case %d (%s %s=%s): expected an error", i, tc.kind, tc.key, tc.value)
		}
	}
}

func TestSeed(t *testing.T) {
	b := NewBundle()
	// Missing required sections.
	if err := b.Seed(map[string]json.RawMessage{SectionServers: json.RawMessage(`{}`)}, nil); err == nil {
		t.Fatal("seed without guilds should fail")
	}

	sections := map[string]json.RawMessage{
		SectionServers: json.RawMessage(sampleServers),
		SectionGuilds:  json.RawMessage(sampleGuilds),
		SectionPower:   json.RawMessage(samplePower),
	}
	overrides := map[string]map[string]json.RawMessage{
		OverrideLocales: {"1": json.RawMessage(`"es-MX"`)},
	}
	if err := b.Seed(sections, overrides); err != nil {
		t.Fatal(err)
	}
	if !b.Seeded || b.Revision != 1 {
		t.Fatalf("unexpected state after seed: seeded=%v revision=%d", b.Seeded, b.Revision)
	}
	if string(b.Sections[SectionCommands]) != `{}` || string(b.Sections[SectionEvent]) != `{}` {
		t.Fatalf("missing sections must default to {}: %s %s", b.Sections[SectionCommands], b.Sections[SectionEvent])
	}
	if string(b.Overrides[OverrideLocales]["1"]) != `"es-MX"` {
		t.Fatalf("locale override not stored: %s", b.Overrides[OverrideLocales]["1"])
	}
	if _, ok := b.Overrides[OverrideFeeds]; !ok {
		t.Fatal("feeds override map must exist after seed")
	}
}

func TestSeedRejectsBadOverride(t *testing.T) {
	b := NewBundle()
	err := b.Seed(
		map[string]json.RawMessage{SectionServers: json.RawMessage(`{}`), SectionGuilds: json.RawMessage(`{}`)},
		map[string]map[string]json.RawMessage{OverrideAutostop: {"9": json.RawMessage(`{"hours":-1}`)}},
	)
	if err == nil {
		t.Fatal("expected an error for a negative hours override")
	}
	if b.Seeded {
		t.Fatal("a rejected seed must leave the bundle unseeded")
	}
}

func TestNormalizeFillsMaps(t *testing.T) {
	var b Bundle
	b.Normalize()
	if len(b.Sections) != len(sectionNames) || len(b.Overrides) != len(overrideNames) {
		t.Fatalf("normalize did not fill the maps: %+v", b)
	}
	for _, name := range sectionNames {
		if string(b.Sections[name]) != `{}` {
			t.Errorf("section %s = %s, want {}", name, b.Sections[name])
		}
	}
}
