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
	if err := b.ApplyOverride("autostop", "9", json.RawMessage(`{"hours":2}`)); err == nil {
		t.Fatal("the autostop override kind must be rejected since 1.0")
	}
	if b.Revision != 0 {
		t.Fatalf("rejected legacy writes must not bump the revision, got %d", b.Revision)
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
  },
  "overrides": {
    "feeds": {"111:9": {"on": true}},
    "autostop": {"9": {"hours": 2, "warnMinutes": 15}},
    "locales": {"111": "es-MX"}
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
	if _, ok := b.Overrides["autostop"]; ok {
		t.Fatal("overrides.autostop must be removed")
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
	if string(compactJSON(b.Overrides[OverrideFeeds]["111:9"])) != `{"on":true}` {
		t.Fatalf("feeds override must survive, got %s", b.Overrides[OverrideFeeds]["111:9"])
	}
	if string(b.Overrides[OverrideLocales]["111"]) != `"es-MX"` {
		t.Fatalf("locales override must survive, got %s", b.Overrides[OverrideLocales]["111"])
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

func TestOverrides(t *testing.T) {
	b := NewBundle()
	steps := []struct {
		kind, key, value string
	}{
		{OverrideFeeds, "1:9", `{"on":true,"channelId":"155"}`},
		{OverrideFeeds, "1:11", `false`},
		{OverrideLocales, "1", `"es-MX"`},
		{OverrideLocales, "2", `"en"`},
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
	if err := b.ApplyOverride(OverrideLocales, "2", json.RawMessage(`null`)); err != nil {
		t.Fatal(err)
	}
	if _, ok := b.Overrides[OverrideLocales]["2"]; ok {
		t.Fatal("override should have been deleted")
	}
	if b.Revision != 5 {
		t.Fatalf("delete should bump the revision, got %d", b.Revision)
	}
	if err := b.ApplyOverride(OverrideLocales, "2", json.RawMessage(`null`)); err != nil {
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
		{OverrideLocales, "x", `"es-MX"`},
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
		map[string]map[string]json.RawMessage{OverrideLocales: {"x": json.RawMessage(`"es-MX"`)}},
	)
	if err == nil {
		t.Fatal("expected an error for a non-numeric locale override key")
	}
	if b.Seeded {
		t.Fatal("a rejected seed must leave the bundle unseeded")
	}
}

func TestNoticesSectionValidation(t *testing.T) {
	valid := []string{
		`{}`,
		`{"sources":{}}`,
		`{"sources":{"autostop":{"enabled":true},"power-ups":{"enabled":false},"nodash":{}}}`,
	}
	for _, raw := range valid {
		if err := ValidateSection(SectionNotices, json.RawMessage(raw)); err != nil {
			t.Errorf("%s should be accepted: %v", raw, err)
		}
	}
	cases := map[string]string{
		"unknown top-level key": `{"other":{}}`,
		"sources not an object": `{"sources":[]}`,
		"bad plugin id":         `{"sources":{"Bad Id!":{"enabled":true}}}`,
		"entry not an object":   `{"sources":{"autostop":true}}`,
		"enabled not bool":      `{"sources":{"autostop":{"enabled":"yes"}}}`,
		"unknown source key":    `{"sources":{"autostop":{"enabled":true,"extra":1}}}`,
	}
	for name, raw := range cases {
		if err := ValidateSection(SectionNotices, json.RawMessage(raw)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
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
	if string(compactJSON(b.Sections[SectionNotices])) != `{"sources":{"autostop":{"enabled":true}}}` {
		t.Fatalf("notices default with pluginNotices server = %s", b.Sections[SectionNotices])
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
	if string(compactJSON(b2.Sections[SectionNotices])) != `{"sources":{}}` {
		t.Fatalf("notices default without pluginNotices servers = %s", b2.Sections[SectionNotices])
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
	if b.SchemaVersion != SchemaVersion {
		t.Errorf("normalize must set schemaVersion=%d, got %d", SchemaVersion, b.SchemaVersion)
	}
}
