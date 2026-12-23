package main

import (
	"encoding/json"
	"strings"
	"testing"
)

const sampleServers = `{
  "9": {"alias": "cuervitos", "label": "Cuervitos MC", "emoji": "🐦", "announce": true,
        "logPath": "/gameap/cuervitos-mc/logs/latest.log"},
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

const sampleEvent = `{"enabled": true, "graceHours": 12, "events": [
  {"at": "2026-12-31T20:00:00-08:00", "channels": ["1554590063541620897"], "content": "Feliz año"}]}`

func TestValidSectionsPass(t *testing.T) {
	valid := map[string]string{
		SectionServers: sampleServers, SectionGuilds: sampleGuilds,
		SectionCommands: sampleCommands, SectionEvent: sampleEvent,
		SectionNotices: `{"sources":{"autostop":{"enabled":true},"power-ups":{"enabled":false}}}`,
	}
	for name, raw := range valid {
		if err := ValidateSection(name, json.RawMessage(raw)); err != nil {
			t.Errorf("%s: unexpected error: %v", name, err)
		}
	}
}

func TestEmptyObjectSectionsPass(t *testing.T) {
	for _, name := range []string{SectionServers, SectionGuilds, SectionCommands, SectionEvent, SectionNotices} {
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

func TestRemovedLegacySectionsRejected(t *testing.T) {
	if err := ValidateSection("power", json.RawMessage(`{}`)); err == nil {
		t.Fatal("the power section must be rejected since 1.0")
	}
	b := NewBundle()
	if err := b.ApplySection("power", json.RawMessage(`{"enabled":true}`)); err == nil {
		t.Fatal("applying the power section must fail")
	}
	if b.Revision != 0 {
		t.Fatalf("rejected legacy writes must not bump the revision, got %d", b.Revision)
	}
}

func TestStripLegacyOverrides(t *testing.T) {
	const withOverrides = `{"schemaVersion":1,"revision":77,"seeded":true,
	  "sections":{"servers":{},"guilds":{}},
	  "overrides":{"feeds":{"111:9":{"on":true}},"locales":{"111":"es-MX"}}}`
	cleaned, had, err := stripLegacyOverrides([]byte(withOverrides))
	if err != nil || !had {
		t.Fatalf("strip must report the overrides member: had=%v err=%v", had, err)
	}
	if strings.Contains(string(cleaned), "overrides") {
		t.Fatalf("cleaned document still has overrides: %s", cleaned)
	}
	var b Bundle
	if err := json.Unmarshal(cleaned, &b); err != nil {
		t.Fatal(err)
	}
	if b.Revision != 77 || !b.Seeded || len(b.Sections) != 2 {
		t.Fatalf("cleaned document lost data: %+v", b)
	}
	if _, had2, err := stripLegacyOverrides(cleaned); err != nil || had2 {
		t.Fatalf("second strip must be a no-op: had=%v err=%v", had2, err)
	}
	if _, _, err := stripLegacyOverrides([]byte("{not json")); err == nil {
		t.Fatal("invalid JSON must be an error")
	}
}

func TestMigrateLegacyStripsRemovedFeatures(t *testing.T) {
	const legacy = `{
  "revision": 5,
  "seeded": true,
  "sections": {
    "servers": {
      "9": {"alias": "cuervitos", "announce": true, "autoStop": {"hours": 2, "warnMinutes": 15}},
      "11": {"alias": "sotf"}
    },
    "guilds": {"defaults": {}, "guilds": {}},
    "commands": {},
    "power": {"enabled": true, "nut": {"ups": "cyberpower"}},
    "event": {}
  }
}`
	var b Bundle
	if err := json.Unmarshal([]byte(legacy), &b); err != nil {
		t.Fatal(err)
	}
	if !b.MigrateLegacy() {
		t.Fatal("legacy features should be reported as migrated")
	}
	if b.Revision != 6 {
		t.Fatalf("migration must bump the revision once, got %d", b.Revision)
	}
	if _, ok := b.Sections["power"]; ok {
		t.Fatal("sections.power must be removed")
	}
	if strings.Contains(string(b.Sections[SectionServers]), "autoStop") {
		t.Fatalf("servers must lose the autoStop key: %s", b.Sections[SectionServers])
	}
	var servers map[string]map[string]any
	if err := json.Unmarshal(b.Sections[SectionServers], &servers); err != nil {
		t.Fatal(err)
	}
	if servers["9"]["alias"] != "cuervitos" || servers["9"]["announce"] != true {
		t.Fatalf("other server fields must survive: %v", servers["9"])
	}
	if servers["11"]["alias"] != "sotf" {
		t.Fatalf("untouched server entries must survive: %v", servers["11"])
	}
	if b.SchemaVersion != SchemaVersion {
		t.Fatalf("schemaVersion must be normalized to %d, got %d", SchemaVersion, b.SchemaVersion)
	}
	// Idempotent: a second pass changes nothing and does not bump the revision.
	if b.MigrateLegacy() {
		t.Fatal("second migration pass must be a no-op")
	}
	if b.Revision != 6 {
		t.Fatalf("second pass must not bump the revision, got %d", b.Revision)
	}
}

func TestSchemaVersionInNewBundle(t *testing.T) {
	b := NewBundle()
	if b.SchemaVersion != SchemaVersion {
		t.Fatalf("new bundle schemaVersion = %d, want %d", b.SchemaVersion, SchemaVersion)
	}
	if MinBotVersion == "" {
		t.Fatal("MinBotVersion must be set")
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

func TestSeed(t *testing.T) {
	b := NewBundle()
	// Missing required sections.
	if err := b.Seed(map[string]json.RawMessage{SectionServers: json.RawMessage(`{}`)}); err == nil {
		t.Fatal("seed without guilds should fail")
	}

	sections := map[string]json.RawMessage{
		SectionServers: json.RawMessage(sampleServers),
		SectionGuilds:  json.RawMessage(sampleGuilds),
	}
	if err := b.Seed(sections); err != nil {
		t.Fatal(err)
	}
	if !b.Seeded || b.Revision != 1 {
		t.Fatalf("unexpected state after seed: seeded=%v revision=%d", b.Seeded, b.Revision)
	}
	if string(b.Sections[SectionCommands]) != `{}` || string(b.Sections[SectionEvent]) != `{}` {
		t.Fatalf("missing sections must default to {}: %s %s", b.Sections[SectionCommands], b.Sections[SectionEvent])
	}
	if strings.Contains(string(mustJSON(b)), "overrides") {
		t.Fatalf("the bundle must not carry overrides anymore: %s", mustJSON(b))
	}
}

func mustJSON(v any) []byte {
	out, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return out
}

func TestNoticesSectionValidation(t *testing.T) {
	valid := []string{
		`{}`,
		`{"sources":{}}`,
		`{"sources":{"autostop":{"enabled":true},"power-ups":{"enabled":false},"nodash":{}}}`,
		`{"lifecycle":{"start":true,"stop":false,"restart":true}}`,
		`{"sources":{},"lifecycle":{}}`,
	}
	for _, raw := range valid {
		if err := ValidateSection(SectionNotices, json.RawMessage(raw)); err != nil {
			t.Errorf("%s should be accepted: %v", raw, err)
		}
	}
	cases := map[string]string{
		"unknown top-level key":   `{"other":{}}`,
		"sources not an object":   `{"sources":[]}`,
		"bad plugin id":           `{"sources":{"Bad Id!":{"enabled":true}}}`,
		"entry not an object":     `{"sources":{"autostop":true}}`,
		"enabled not bool":        `{"sources":{"autostop":{"enabled":"yes"}}}`,
		"unknown source key":      `{"sources":{"autostop":{"enabled":true,"extra":1}}}`,
		"lifecycle not an object": `{"lifecycle":[]}`,
		"lifecycle flag not bool": `{"lifecycle":{"start":"yes"}}`,
		"unknown lifecycle key":   `{"lifecycle":{"pause":true}}`,
	}
	for name, raw := range cases {
		if err := ValidateSection(SectionNotices, json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func noticesMap(t *testing.T, raw json.RawMessage) (sources map[string]map[string]any, lifecycle map[string]any) {
	t.Helper()
	var doc struct {
		Sources   map[string]map[string]any `json:"sources"`
		Lifecycle map[string]any            `json:"lifecycle"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("notices is not valid JSON (%s): %v", raw, err)
	}
	return doc.Sources, doc.Lifecycle
}

func TestMigrationAddsNoticesDefault(t *testing.T) {
	const withNotices = `{
	  "revision": 2, "seeded": true,
	  "sections": {"servers": {"9": {"alias": "cuervitos", "pluginNotices": true}},
	    "guilds": {"defaults": {}, "guilds": {}}, "commands": {}, "event": {}},
	  "overrides": {"feeds": {}, "locales": {}}
	}`
	var b Bundle
	if err := json.Unmarshal([]byte(withNotices), &b); err != nil {
		t.Fatal(err)
	}
	if !b.MigrateLegacy() {
		t.Fatal("a bundle without notices must be migrated")
	}
	sources, lifecycle := noticesMap(t, b.Sections[SectionNotices])
	if sources["autostop"]["enabled"] != true || sources["discordconfig"]["enabled"] != true {
		t.Fatalf("notices sources default with pluginNotices server = %s", b.Sections[SectionNotices])
	}
	for _, action := range []string{"start", "stop", "restart"} {
		if lifecycle[action] != true {
			t.Fatalf("lifecycle.%s should default to true: %s", action, b.Sections[SectionNotices])
		}
	}
	if b.Revision != 3 {
		t.Fatalf("revision should bump once, got %d", b.Revision)
	}

	const withoutNotices = `{
	  "revision": 2, "seeded": true,
	  "sections": {"servers": {"9": {"alias": "cuervitos"}},
	    "guilds": {"defaults": {}, "guilds": {}}, "commands": {}, "event": {}},
	  "overrides": {"feeds": {}, "locales": {}}
	}`
	var b2 Bundle
	if err := json.Unmarshal([]byte(withoutNotices), &b2); err != nil {
		t.Fatal(err)
	}
	if !b2.MigrateLegacy() {
		t.Fatal("a bundle without notices must be migrated")
	}
	sources2, _ := noticesMap(t, b2.Sections[SectionNotices])
	if _, ok := sources2["autostop"]; ok {
		t.Fatalf("autostop must stay off without pluginNotices servers = %s", b2.Sections[SectionNotices])
	}
	if sources2["discordconfig"]["enabled"] != true {
		t.Fatalf("discordconfig source must be present = %s", b2.Sections[SectionNotices])
	}
	if b2.Revision != 3 {
		t.Fatalf("revision should bump once, got %d", b2.Revision)
	}

	// Stored 1.3-era notices section gets lifecycle + the self source, once.
	const legacy = `{
	  "revision": 5, "seeded": true,
	  "sections": {"servers": {}, "guilds": {}, "commands": {}, "event": {},
	    "notices": {"sources": {"autostop": {"enabled": true}}}}
	}`
	var b3 Bundle
	if err := json.Unmarshal([]byte(legacy), &b3); err != nil {
		t.Fatal(err)
	}
	if !b3.MigrateLegacy() {
		t.Fatal("a notices section without lifecycle must be migrated")
	}
	sources3, lifecycle3 := noticesMap(t, b3.Sections[SectionNotices])
	if sources3["autostop"]["enabled"] != true || sources3["discordconfig"]["enabled"] != true {
		t.Fatalf("legacy notices sources not preserved/extended: %s", b3.Sections[SectionNotices])
	}
	if lifecycle3["start"] != true || lifecycle3["stop"] != true || lifecycle3["restart"] != true {
		t.Fatalf("legacy notices lifecycle defaults = %s", b3.Sections[SectionNotices])
	}
	if b3.Revision != 6 {
		t.Fatalf("revision should bump once, got %d", b3.Revision)
	}
	if b3.MigrateLegacy() {
		t.Fatal("migration must be idempotent")
	}
}

func TestNormalizeFillsMaps(t *testing.T) {
	var b Bundle
	b.Normalize()
	if len(b.Sections) != len(sectionNames) {
		t.Fatalf("normalize did not fill the maps: %+v", b)
	}
	for _, name := range sectionNames {
		if string(b.Sections[name]) != `{}` {
			t.Errorf("section %s = %s, want {}", name, b.Sections[name])
		}
	}
	if b.SchemaVersion != SchemaVersion {
		t.Errorf("normalize must set schemaVersion=%d, got %d", SchemaVersion, b.SchemaVersion)
	}
}
