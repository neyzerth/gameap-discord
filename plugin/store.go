// Pure configuration model: the document the discord bot reads, its validation
// and the mutations the HTTP handlers perform. No host calls, no wasm imports —
// everything here is testable with `go test ./...` on the host.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"
)

const (
	SectionServers  = "servers"
	SectionGuilds   = "guilds"
	SectionCommands = "commands"
	SectionPower    = "power"
	SectionEvent    = "event"
)

const (
	OverrideFeeds    = "feeds"
	OverrideAutostop = "autostop"
	OverrideLocales  = "locales"
)

// Discord metadata reported by the bot (names only; the page never talks to
// Discord itself). Stored apart from the bundle so it does not bump its
// revision: it changes nothing about the configuration.
type discordMetaChannel struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type discordMetaRole struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type discordMetaGuild struct {
	Name     string               `json:"name"`
	Channels []discordMetaChannel `json:"channels"`
	Roles    []discordMetaRole    `json:"roles"`
}

type discordMeta struct {
	Guilds map[string]discordMetaGuild `json:"guilds"`
}

var emptyDiscordMeta = json.RawMessage(`{"guilds":{}}`)

const (
	maxMetaGuilds       = 200
	maxMetaChannels     = 500
	maxMetaRoles        = 500
	maxDiscordMetaBytes = 512 * 1024
)

// ValidateDiscordMeta checks the shape and size of the bot-provided names.
func ValidateDiscordMeta(raw json.RawMessage) error {
	if len(raw) > maxDiscordMetaBytes {
		return fmt.Errorf("discord metadata is too large (max %d bytes)", maxDiscordMetaBytes)
	}
	root, err := objectOf(raw, "discord metadata")
	if err != nil {
		return err
	}
	rawGuilds, ok := root["guilds"]
	if !ok || isJSONNull(rawGuilds) {
		return nil
	}
	guilds, err := objectOf(rawGuilds, "guilds")
	if err != nil {
		return err
	}
	if len(guilds) > maxMetaGuilds {
		return fmt.Errorf("too many guilds in discord metadata (max %d)", maxMetaGuilds)
	}
	for gid, guildRaw := range guilds {
		if !reDigits.MatchString(gid) {
			return fmt.Errorf("discord metadata: %q is not a numeric guild id", gid)
		}
		guild, err := objectOf(guildRaw, "guild "+gid)
		if err != nil {
			return err
		}
		if v, ok := guild["name"]; ok {
			name, err := stringOf(v, "guild "+gid+" name")
			if err != nil {
				return err
			}
			if len(name) > 100 {
				return fmt.Errorf("guild %s name is longer than 100 characters", gid)
			}
		}
		for _, field := range []string{"channels", "roles"} {
			v, ok := guild[field]
			if !ok || isJSONNull(v) {
				continue
			}
			var items []json.RawMessage
			if json.Unmarshal(v, &items) != nil {
				return fmt.Errorf("guild %s %s must be an array", gid, field)
			}
			limit := maxMetaChannels
			if field == "roles" {
				limit = maxMetaRoles
			}
			if len(items) > limit {
				return fmt.Errorf("guild %s has too many %s (max %d)", gid, field, limit)
			}
			for i, item := range items {
				entry, err := objectOf(item, fmt.Sprintf("guild %s %s[%d]", gid, field, i))
				if err != nil {
					return err
				}
				id, err := stringOf(entry["id"], "id")
				if err != nil {
					return err
				}
				if !reDigits.MatchString(id) {
					return fmt.Errorf("guild %s %s[%d].id (%q) must be a numeric id", gid, field, i, id)
				}
				name, err := stringOf(entry["name"], "name")
				if err != nil {
					return err
				}
				if len(name) > 100 {
					return fmt.Errorf("guild %s %s[%d].name is longer than 100 characters", gid, field, i)
				}
			}
		}
	}
	return nil
}

var (
	sectionNames       = []string{SectionServers, SectionGuilds, SectionCommands, SectionPower, SectionEvent}
	overrideNames      = []string{OverrideFeeds, OverrideAutostop, OverrideLocales}
	reDigits           = regexp.MustCompile(`^[0-9]+$`)
	reName             = regexp.MustCompile(`^[a-z0-9_-]{1,32}$`)
	reAlias            = regexp.MustCompile(`^[a-z0-9_-]{1,32}$`)
	rePlaceholder      = regexp.MustCompile(`\{(\w+)\}`)
	reLocaleTag        = regexp.MustCompile(`^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})?$`)
	reUnsafeRCON       = regexp.MustCompile(`[\r\n;]`)
	builtinCommandName = map[string]bool{
		"feed": true, "servers": true, "status": true, "start": true, "stop": true,
		"restart": true, "players": true, "rcon": true, "autostop": true, "language": true, "help": true,
	}
)

// Bundle is the single document stored in gameap-storage under bundleKey.
// Sections are raw JSON objects so unknown keys written by newer bot versions
// survive a round trip through the panel untouched.
type Bundle struct {
	Revision  int64                                 `json:"revision"`
	Seeded    bool                                  `json:"seeded"`
	Sections  map[string]json.RawMessage            `json:"sections"`
	Overrides map[string]map[string]json.RawMessage `json:"overrides"`
}

// NewBundle returns an empty, seeded=false document with all keys present.
func NewBundle() Bundle {
	b := Bundle{
		Sections:  map[string]json.RawMessage{},
		Overrides: map[string]map[string]json.RawMessage{},
	}
	for _, name := range sectionNames {
		b.Sections[name] = json.RawMessage(`{}`)
	}
	for _, kind := range overrideNames {
		b.Overrides[kind] = map[string]json.RawMessage{}
	}
	return b
}

// Normalize fills nil maps so the JSON the bot reads always has the same shape.
func (b *Bundle) Normalize() {
	if b.Sections == nil {
		b.Sections = map[string]json.RawMessage{}
	}
	for _, name := range sectionNames {
		if len(bytes.TrimSpace(b.Sections[name])) == 0 {
			b.Sections[name] = json.RawMessage(`{}`)
		}
	}
	if b.Overrides == nil {
		b.Overrides = map[string]map[string]json.RawMessage{}
	}
	for _, kind := range overrideNames {
		if b.Overrides[kind] == nil {
			b.Overrides[kind] = map[string]json.RawMessage{}
		}
	}
}

func compactJSON(raw json.RawMessage) json.RawMessage {
	var buf bytes.Buffer
	if err := json.Compact(&buf, raw); err != nil {
		return raw
	}
	return buf.Bytes()
}

// ApplySection validates and stores one section, bumping the revision. It is a
// no-op (no revision bump) when the stored bytes would be identical.
func (b *Bundle) ApplySection(name string, raw json.RawMessage) error {
	b.Normalize()
	if err := ValidateSection(name, raw); err != nil {
		return err
	}
	next := compactJSON(bytes.TrimSpace(raw))
	if bytes.Equal(bytes.TrimSpace(b.Sections[name]), next) {
		return nil
	}
	b.Sections[name] = next
	b.Revision++
	return nil
}

// ApplyOverride sets (or, for a JSON null, deletes) one runtime override.
func (b *Bundle) ApplyOverride(kind, key string, raw json.RawMessage) error {
	b.Normalize()
	if err := ValidateOverrideKey(kind, key); err != nil {
		return err
	}
	store := b.Overrides[kind]
	if isJSONNull(raw) {
		if _, ok := store[key]; !ok {
			return nil
		}
		delete(store, key)
		b.Revision++
		return nil
	}
	if err := ValidateOverride(kind, raw); err != nil {
		return err
	}
	next := compactJSON(bytes.TrimSpace(raw))
	if prev, ok := store[key]; ok && bytes.Equal(bytes.TrimSpace(prev), next) {
		return nil
	}
	store[key] = next
	b.Revision++
	return nil
}

// Seed replaces the whole document with an imported configuration. Servers and
// guilds are required; the remaining sections default to {} when absent.
func (b *Bundle) Seed(sections map[string]json.RawMessage, overrides map[string]map[string]json.RawMessage) error {
	for _, required := range []string{SectionServers, SectionGuilds} {
		if _, ok := sections[required]; !ok {
			return fmt.Errorf("section %q is required", required)
		}
	}
	for name, raw := range sections {
		if err := ValidateSection(name, raw); err != nil {
			return err
		}
	}
	for kind, entries := range overrides {
		if !knownOverrideKind(kind) {
			return fmt.Errorf("unknown override kind %q", kind)
		}
		for key, raw := range entries {
			if err := ValidateOverrideKey(kind, key); err != nil {
				return err
			}
			if err := ValidateOverride(kind, raw); err != nil {
				return err
			}
		}
	}

	b.Normalize()
	for _, name := range sectionNames {
		if raw, ok := sections[name]; ok {
			b.Sections[name] = compactJSON(bytes.TrimSpace(raw))
		} else {
			b.Sections[name] = json.RawMessage(`{}`)
		}
	}
	for _, kind := range overrideNames {
		next := map[string]json.RawMessage{}
		for key, raw := range overrides[kind] {
			next[key] = compactJSON(bytes.TrimSpace(raw))
		}
		b.Overrides[kind] = next
	}
	b.Seeded = true
	b.Revision++
	return nil
}

func knownOverrideKind(kind string) bool {
	for _, name := range overrideNames {
		if name == kind {
			return true
		}
	}
	return false
}

// --- JSON helpers ---------------------------------------------------------------

func isJSONNull(raw json.RawMessage) bool {
	return bytes.Equal(bytes.TrimSpace(raw), []byte("null"))
}

func objectOf(raw json.RawMessage, what string) (map[string]json.RawMessage, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return nil, fmt.Errorf("%s must be a JSON object", what)
	}
	var out map[string]json.RawMessage
	if err := json.Unmarshal(trimmed, &out); err != nil {
		return nil, fmt.Errorf("%s is not a valid JSON object: %v", what, err)
	}
	return out, nil
}

func stringOf(raw json.RawMessage, what string) (string, error) {
	var s string
	if isJSONNull(raw) || json.Unmarshal(raw, &s) != nil {
		return "", fmt.Errorf("%s must be a string", what)
	}
	return s, nil
}

func boolOf(raw json.RawMessage, what string) (bool, error) {
	var v bool
	if isJSONNull(raw) || json.Unmarshal(raw, &v) != nil {
		return false, fmt.Errorf("%s must be true or false", what)
	}
	return v, nil
}

func numberOf(raw json.RawMessage, what string) (float64, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || trimmed[0] == '"' || trimmed[0] == 'n' || trimmed[0] == 't' || trimmed[0] == 'f' {
		return 0, fmt.Errorf("%s must be a number", what)
	}
	var n float64
	if err := json.Unmarshal(trimmed, &n); err != nil {
		return 0, fmt.Errorf("%s must be a number", what)
	}
	return n, nil
}

func numberInRange(raw json.RawMessage, what string, min, max float64) error {
	n, err := numberOf(raw, what)
	if err != nil {
		return err
	}
	if n < min || n > max {
		return fmt.Errorf("%s must be between %g and %g", what, min, max)
	}
	return nil
}

func idListOf(raw json.RawMessage, what string) error {
	if isJSONNull(raw) {
		return fmt.Errorf("%s must be an array of numeric ids", what)
	}
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		return fmt.Errorf("%s must be an array of numeric ids", what)
	}
	for i, item := range items {
		s, err := stringOf(item, fmt.Sprintf("%s[%d]", what, i))
		if err != nil {
			return err
		}
		if !reDigits.MatchString(s) {
			return fmt.Errorf("%s[%d] (%q) must be a numeric id written as a string", what, i, s)
		}
	}
	return nil
}

// --- Section validation ----------------------------------------------------------

// ValidateSection checks a section's structure and the ranges the bot depends
// on. Unknown keys inside entries are allowed and preserved.
func ValidateSection(name string, raw json.RawMessage) error {
	switch name {
	case SectionServers:
		return validateServers(raw)
	case SectionGuilds:
		return validateGuilds(raw)
	case SectionCommands:
		return validateCommands(raw)
	case SectionPower:
		return validatePower(raw)
	case SectionEvent:
		return validateEvent(raw)
	default:
		return fmt.Errorf("unknown section %q", name)
	}
}

func validateServers(raw json.RawMessage) error {
	servers, err := objectOf(raw, "servers")
	if err != nil {
		return err
	}
	aliases := map[string]string{}
	for id, entryRaw := range servers {
		if !reDigits.MatchString(id) {
			return fmt.Errorf("servers: %q is not a numeric server id", id)
		}
		prefix := "servers[" + id + "]"
		entry, err := objectOf(entryRaw, prefix)
		if err != nil {
			return err
		}
		if v, ok := entry["alias"]; ok {
			alias, err := stringOf(v, prefix+".alias")
			if err != nil {
				return err
			}
			if !reAlias.MatchString(alias) {
				return fmt.Errorf("%s.alias (%q) must match ^[a-z0-9_-]{1,32}$", prefix, alias)
			}
			if other, dup := aliases[alias]; dup {
				return fmt.Errorf("%s.alias %q is already used by server %s", prefix, alias, other)
			}
			aliases[alias] = id
		}
		for _, key := range []string{"label", "emoji"} {
			if v, ok := entry[key]; ok {
				if _, err := stringOf(v, prefix+"."+key); err != nil {
					return err
				}
			}
		}
		for _, key := range []string{"announce", "pluginNotices"} {
			if v, ok := entry[key]; ok {
				if _, err := boolOf(v, prefix+"."+key); err != nil {
					return err
				}
			}
		}
		if v, ok := entry["logPath"]; ok {
			path, err := stringOf(v, prefix+".logPath")
			if err != nil {
				return err
			}
			if strings.TrimSpace(path) == "" {
				return fmt.Errorf("%s.logPath cannot be empty (remove the key instead)", prefix)
			}
		}
		if v, ok := entry["autoStop"]; ok && !isJSONNull(v) {
			autoStop, err := objectOf(v, prefix+".autoStop")
			if err != nil {
				return err
			}
			if hv, ok := autoStop["hours"]; ok {
				n, err := numberOf(hv, prefix+".autoStop.hours")
				if err != nil {
					return err
				}
				if n <= 0 || n > 168 {
					return fmt.Errorf("%s.autoStop.hours must be over 0 and at most 168", prefix)
				}
			}
			if wv, ok := autoStop["warnMinutes"]; ok {
				if err := numberInRange(wv, prefix+".autoStop.warnMinutes", 0, 120); err != nil {
					return err
				}
			}
			if gv, ok := autoStop["graceMinutes"]; ok {
				if err := numberInRange(gv, prefix+".autoStop.graceMinutes", 0, 120); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

func validateGuilds(raw json.RawMessage) error {
	root, err := objectOf(raw, "guilds")
	if err != nil {
		return err
	}
	for key := range root {
		if key != "defaults" && key != "guilds" {
			return fmt.Errorf("guilds: unknown key %q (expected defaults and guilds)", key)
		}
	}
	if v, ok := root["defaults"]; ok && !isJSONNull(v) {
		if err := validateGuildEntry(v, "guilds.defaults"); err != nil {
			return err
		}
	}
	if v, ok := root["guilds"]; ok && !isJSONNull(v) {
		guilds, err := objectOf(v, "guilds.guilds")
		if err != nil {
			return err
		}
		for gid, entry := range guilds {
			if !reDigits.MatchString(gid) {
				return fmt.Errorf("guilds.guilds: %q is not a numeric guild id", gid)
			}
			if err := validateGuildEntry(entry, "guilds.guilds["+gid+"]"); err != nil {
				return err
			}
		}
	}
	return nil
}

func validateGuildEntry(raw json.RawMessage, prefix string) error {
	entry, err := objectOf(raw, prefix)
	if err != nil {
		return err
	}
	if v, ok := entry["feedChannelId"]; ok && !isJSONNull(v) {
		channel, err := stringOf(v, prefix+".feedChannelId")
		if err != nil {
			return err
		}
		if !reDigits.MatchString(channel) {
			return fmt.Errorf("%s.feedChannelId (%q) must be a numeric channel id", prefix, channel)
		}
	}
	if v, ok := entry["operatorRoleIds"]; ok && !isJSONNull(v) {
		if err := idListOf(v, prefix+".operatorRoleIds"); err != nil {
			return err
		}
	}
	if v, ok := entry["servers"]; ok && !isJSONNull(v) {
		if err := idListOf(v, prefix+".servers"); err != nil {
			return err
		}
	}
	if v, ok := entry["commandRoles"]; ok && !isJSONNull(v) {
		roles, err := objectOf(v, prefix+".commandRoles")
		if err != nil {
			return err
		}
		for name, list := range roles {
			if err := idListOf(list, prefix+".commandRoles."+name); err != nil {
				return err
			}
		}
	}
	if v, ok := entry["adminBypass"]; ok && !isJSONNull(v) {
		if _, err := boolOf(v, prefix+".adminBypass"); err != nil {
			return err
		}
	}
	if v, ok := entry["locale"]; ok && !isJSONNull(v) {
		tag, err := stringOf(v, prefix+".locale")
		if err != nil {
			return err
		}
		if !reLocaleTag.MatchString(tag) {
			return fmt.Errorf("%s.locale (%q) is not a language tag like es-MX or en", prefix, tag)
		}
	}
	if v, ok := entry["feeds"]; ok && !isJSONNull(v) {
		feeds, err := objectOf(v, prefix+".feeds")
		if err != nil {
			return err
		}
		for sid, chRaw := range feeds {
			if !reDigits.MatchString(sid) {
				return fmt.Errorf("%s.feeds: %q is not a numeric server id", prefix, sid)
			}
			channel, err := stringOf(chRaw, prefix+".feeds."+sid)
			if err != nil {
				return err
			}
			if !reDigits.MatchString(channel) {
				return fmt.Errorf("%s.feeds.%s (%q) must be a numeric channel id", prefix, sid, channel)
			}
		}
	}
	return nil
}

func validateCommands(raw json.RawMessage) error {
	root, err := objectOf(raw, "commands")
	if err != nil {
		return err
	}
	if v, ok := root["guilds"]; ok && !isJSONNull(v) {
		guilds, err := objectOf(v, "commands.guilds")
		if err != nil {
			return err
		}
		for gid, defsRaw := range guilds {
			if !reDigits.MatchString(gid) {
				return fmt.Errorf("commands.guilds: %q is not a numeric guild id", gid)
			}
			defs, err := objectOf(defsRaw, "commands.guilds["+gid+"]")
			if err != nil {
				return err
			}
			for name, defRaw := range defs {
				where := "commands." + gid + "." + name
				if problems := validateCommandDef(name, defRaw, where); len(problems) > 0 {
					return fmt.Errorf("%s", strings.Join(problems, "; "))
				}
			}
		}
	}
	return nil
}

func validateCommandDef(name string, raw json.RawMessage, where string) []string {
	var problems []string
	if !reName.MatchString(name) {
		problems = append(problems, where+": name must match ^[a-z0-9_-]{1,32}$")
	} else if builtinCommandName[name] {
		problems = append(problems, where+": name collides with a built-in command")
	}
	def, err := objectOf(raw, where)
	if err != nil {
		return append(problems, err.Error())
	}
	if v, ok := def["description"]; ok {
		description, err := stringOf(v, where+".description")
		switch {
		case err != nil:
			problems = append(problems, err.Error())
		case strings.TrimSpace(description) == "":
			problems = append(problems, where+": description is required")
		case len([]rune(description)) > 100:
			problems = append(problems, where+": description is longer than 100 characters")
		}
	} else {
		problems = append(problems, where+": description is required")
	}
	if v, ok := def["server"]; ok && !isJSONNull(v) {
		switch {
		case len(bytes.TrimSpace(v)) > 0 && bytes.TrimSpace(v)[0] == '"':
			s, err := stringOf(v, where+".server")
			if err != nil || !reDigits.MatchString(s) {
				problems = append(problems, where+".server must be a numeric server id")
			}
		default:
			if _, err := numberOf(v, where+".server"); err != nil {
				problems = append(problems, where+".server must be a numeric server id")
			}
		}
	}
	for _, key := range []string{"ephemeral", "hidden"} {
		if v, ok := def[key]; ok {
			if _, err := boolOf(v, where+"."+key); err != nil {
				problems = append(problems, err.Error())
			}
		}
	}

	if subRaw, hasSubs := def["subcommands"]; hasSubs && !isJSONNull(subRaw) {
		subs, err := objectOf(subRaw, where+".subcommands")
		if err != nil {
			return append(problems, err.Error())
		}
		if len(subs) == 0 {
			problems = append(problems, where+": subcommands is empty")
		}
		for subName, subDef := range subs {
			if !reName.MatchString(subName) {
				problems = append(problems, fmt.Sprintf("%s.subcommands: %q must match ^[a-z0-9_-]{1,32}$", where, subName))
			}
			problems = append(problems, validateCommandTarget(subDef, where+".subcommands."+subName)...)
		}
		return problems
	}
	return append(problems, validateCommandTarget(raw, where)...)
}

func validateCommandTarget(raw json.RawMessage, where string) []string {
	var problems []string
	target, err := objectOf(raw, where)
	if err != nil {
		return append(problems, err.Error())
	}

	templateRaw, hasTemplate := target["template"]
	templatesRaw, hasTemplates := target["templates"]
	var templates []string
	switch {
	case hasTemplate && hasTemplates:
		problems = append(problems, where+": use template or templates, not both")
	case hasTemplates:
		var items []json.RawMessage
		if json.Unmarshal(templatesRaw, &items) != nil || isJSONNull(templatesRaw) {
			problems = append(problems, where+": templates must be an array")
			break
		}
		for i, item := range items {
			s, err := stringOf(item, fmt.Sprintf("%s.templates[%d]", where, i))
			if err != nil {
				problems = append(problems, err.Error())
				continue
			}
			templates = append(templates, s)
		}
		if len(items) == 0 {
			problems = append(problems, where+": template (or templates) is required")
		}
	case hasTemplate:
		s, err := stringOf(templateRaw, where+".template")
		if err != nil {
			problems = append(problems, err.Error())
		} else {
			templates = append(templates, s)
		}
	default:
		problems = append(problems, where+": template (or templates) is required")
	}
	for _, template := range templates {
		if strings.TrimSpace(template) == "" {
			problems = append(problems, where+": every template must be a non-empty string")
		} else if reUnsafeRCON.MatchString(template) {
			problems = append(problems, where+": template must not contain line breaks or \";\"")
		}
	}

	usedSet := map[string]bool{}
	var used []string
	for _, template := range templates {
		for _, m := range rePlaceholder.FindAllStringSubmatch(template, -1) {
			if !usedSet[m[1]] {
				usedSet[m[1]] = true
				used = append(used, m[1])
			}
		}
	}

	optionsRaw, hasOptions := target["options"]
	if !hasOptions {
		if len(used) > 0 {
			problems = append(problems, fmt.Sprintf("%s: template uses placeholders but there are no options", where))
		}
		return problems
	}
	if isJSONNull(optionsRaw) {
		return append(problems, where+": options must be an array")
	}
	var options []json.RawMessage
	if json.Unmarshal(optionsRaw, &options) != nil {
		return append(problems, where+": options must be an array")
	}
	optionNames := map[string]bool{}
	sawOptional := false
	for i, optionRaw := range options {
		optWhere := fmt.Sprintf("%s.options[%d]", where, i)
		opt, err := objectOf(optionRaw, optWhere)
		if err != nil {
			problems = append(problems, err.Error())
			continue
		}
		name, _ := stringOf(opt["name"], "")
		if !reName.MatchString(name) {
			problems = append(problems, fmt.Sprintf("%s: name (%q) must match ^[a-z0-9_-]{1,32}$", optWhere, name))
		}
		optionNames[name] = true
		optType, typeErr := stringOf(opt["type"], optWhere+".type")
		if typeErr != nil || (optType != "string" && optType != "integer" && optType != "boolean") {
			problems = append(problems, fmt.Sprintf("%s: type must be one of string, integer, boolean", optWhere))
		}
		description, descErr := stringOf(opt["description"], optWhere+".description")
		if descErr != nil || strings.TrimSpace(description) == "" {
			problems = append(problems, optWhere+": needs a description")
		}
		if srcRaw, ok := opt["source"]; ok && !isJSONNull(srcRaw) {
			src, err := stringOf(srcRaw, optWhere+".source")
			if err != nil || src != "players" {
				problems = append(problems, optWhere+`: source must be "players"`)
			} else if optType != "string" {
				problems = append(problems, optWhere+`: source "players" only works with type string`)
			}
		}
		if patternRaw, ok := opt["pattern"]; ok && !isJSONNull(patternRaw) {
			pattern, err := stringOf(patternRaw, optWhere+".pattern")
			if err != nil {
				problems = append(problems, err.Error())
			} else if _, err := regexp.Compile(pattern); err != nil {
				problems = append(problems, fmt.Sprintf("%s: pattern is not a valid regular expression", optWhere))
			}
		}
		required := false
		if reqRaw, ok := opt["required"]; ok && !isJSONNull(reqRaw) {
			value, err := boolOf(reqRaw, optWhere+".required")
			if err != nil {
				problems = append(problems, err.Error())
			}
			required = value
		}
		if required {
			if sawOptional {
				problems = append(problems, optWhere+": is required but comes after an optional option")
			}
		} else {
			sawOptional = true
		}
		if name != "" && !usedSet[name] {
			problems = append(problems, fmt.Sprintf("%s: is never used by the template", optWhere))
		}
	}
	for _, key := range used {
		if !optionNames[key] {
			problems = append(problems, fmt.Sprintf("%s: template uses {%s} but no option is named that way", where, key))
		}
	}
	return problems
}

func validatePower(raw json.RawMessage) error {
	root, err := objectOf(raw, "power")
	if err != nil {
		return err
	}
	enabled := false
	if v, ok := root["enabled"]; ok {
		value, err := boolOf(v, "power.enabled")
		if err != nil {
			return err
		}
		enabled = value
	}
	if v, ok := root["dryRun"]; ok {
		if _, err := boolOf(v, "power.dryRun"); err != nil {
			return err
		}
	}
	if v, ok := root["nut"]; ok && !isJSONNull(v) {
		nut, err := objectOf(v, "power.nut")
		if err != nil {
			return err
		}
		if hv, ok := nut["host"]; ok {
			host, err := stringOf(hv, "power.nut.host")
			if err != nil {
				return err
			}
			if strings.TrimSpace(host) == "" {
				return fmt.Errorf("power.nut.host cannot be empty")
			}
		}
		if pv, ok := nut["port"]; ok {
			if err := numberInRange(pv, "power.nut.port", 1, 65535); err != nil {
				return err
			}
		}
		if uv, ok := nut["ups"]; ok {
			ups, err := stringOf(uv, "power.nut.ups")
			if err != nil {
				return err
			}
			if enabled && strings.TrimSpace(ups) == "" {
				return fmt.Errorf("power.nut.ups is required when enabled is true")
			}
		}
		if tv, ok := nut["timeoutMs"]; ok {
			if err := numberInRange(tv, "power.nut.timeoutMs", 500, 15000); err != nil {
				return err
			}
		}
	}
	if v, ok := root["pollMs"]; ok {
		if err := numberInRange(v, "power.pollMs", 2000, 60000); err != nil {
			return err
		}
	}
	if v, ok := root["servers"]; ok && !isJSONNull(v) {
		if err := idListOf(v, "power.servers"); err != nil {
			return err
		}
	}
	if v, ok := root["channels"]; ok && !isJSONNull(v) {
		channels, err := objectOf(v, "power.channels")
		if err != nil {
			return err
		}
		for gid, chRaw := range channels {
			if !reDigits.MatchString(gid) {
				return fmt.Errorf("power.channels: %q is not a numeric guild id", gid)
			}
			channel, err := stringOf(chRaw, "power.channels."+gid)
			if err != nil {
				return err
			}
			if !reDigits.MatchString(channel) {
				return fmt.Errorf("power.channels.%s (%q) must be a numeric channel id", gid, channel)
			}
		}
	}
	for _, key := range []string{"notifyEveryoneOnLowBattery", "stopServersOnLowBattery"} {
		if v, ok := root[key]; ok {
			if _, err := boolOf(v, "power."+key); err != nil {
				return err
			}
		}
	}
	if v, ok := root["lowBatteryMention"]; ok {
		if _, err := stringOf(v, "power.lowBatteryMention"); err != nil {
			return err
		}
	}
	if v, ok := root["stopDelayMs"]; ok {
		if err := numberInRange(v, "power.stopDelayMs", 0, 30000); err != nil {
			return err
		}
	}
	if v, ok := root["imminentOnBatteryMs"]; ok {
		if err := numberInRange(v, "power.imminentOnBatteryMs", 0, 3600000); err != nil {
			return err
		}
	}
	return nil
}

var eventTimeLayouts = []string{
	time.RFC3339,
	"2006-01-02T15:04:05Z0700",
	"2006-01-02T15:04Z07:00",
	"2006-01-02 15:04:05Z07:00",
	"2006-01-02 15:04:05",
	"2006-01-02T15:04",
}

func validateEvent(raw json.RawMessage) error {
	root, err := objectOf(raw, "event")
	if err != nil {
		return err
	}
	if v, ok := root["enabled"]; ok {
		if _, err := boolOf(v, "event.enabled"); err != nil {
			return err
		}
	}
	if v, ok := root["pollMs"]; ok {
		if err := numberInRange(v, "event.pollMs", 1000, 3600000); err != nil {
			return err
		}
	}
	if v, ok := root["graceHours"]; ok {
		if err := numberInRange(v, "event.graceHours", 0, 8760); err != nil {
			return err
		}
	}
	v, ok := root["events"]
	if !ok || isJSONNull(v) {
		return nil
	}
	var events []json.RawMessage
	if err := json.Unmarshal(v, &events); err != nil {
		return fmt.Errorf("event.events must be an array")
	}
	for i, itemRaw := range events {
		prefix := fmt.Sprintf("event.events[%d]", i)
		item, err := objectOf(itemRaw, prefix)
		if err != nil {
			return err
		}
		at, err := stringOf(item["at"], prefix+".at")
		if err != nil {
			return err
		}
		if !parseEventAt(at) {
			return fmt.Errorf("%s.at (%q) is not a valid date; use an ISO timestamp with offset like 2026-12-31T20:00:00-08:00", prefix, at)
		}
		chRaw, ok := item["channels"]
		if !ok || isJSONNull(chRaw) {
			return fmt.Errorf("%s.channels needs at least one channel id", prefix)
		}
		if len(bytes.TrimSpace(chRaw)) > 0 && bytes.TrimSpace(chRaw)[0] == '[' {
			if err := idListOf(chRaw, prefix+".channels"); err != nil {
				return err
			}
			var channels []json.RawMessage
			_ = json.Unmarshal(chRaw, &channels)
			if len(channels) == 0 {
				return fmt.Errorf("%s.channels needs at least one channel id", prefix)
			}
		} else {
			channel, err := stringOf(chRaw, prefix+".channels")
			if err != nil {
				return err
			}
			if !reDigits.MatchString(channel) {
				return fmt.Errorf("%s.channels (%q) must be a numeric channel id", prefix, channel)
			}
		}
		content, err := stringOf(item["content"], prefix+".content")
		if err != nil {
			return err
		}
		if strings.TrimSpace(content) == "" {
			return fmt.Errorf("%s.content cannot be empty", prefix)
		}
		if len([]rune(content)) > 2000 {
			return fmt.Errorf("%s.content is longer than Discord's 2000 characters", prefix)
		}
	}
	return nil
}

func parseEventAt(value string) bool {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return false
	}
	for _, layout := range eventTimeLayouts {
		if _, err := time.Parse(layout, trimmed); err == nil {
			return true
		}
	}
	return false
}

// --- Overrides validation --------------------------------------------------------

// ValidateOverrideKey checks the key shape for an override kind.
func ValidateOverrideKey(kind, key string) error {
	switch kind {
	case OverrideFeeds:
		parts := strings.Split(key, ":")
		if len(parts) != 2 || !reDigits.MatchString(parts[0]) || !reDigits.MatchString(parts[1]) {
			return fmt.Errorf("feeds override key (%q) must be <guildId>:<serverId>", key)
		}
	case OverrideAutostop, OverrideLocales:
		if !reDigits.MatchString(key) {
			return fmt.Errorf("%s override key (%q) must be a numeric id", kind, key)
		}
	default:
		return fmt.Errorf("unknown override kind %q", kind)
	}
	return nil
}

// ValidateOverride checks the value shape for an override kind. A JSON null is
// handled by the caller as a delete and never reaches here.
func ValidateOverride(kind string, raw json.RawMessage) error {
	switch kind {
	case OverrideFeeds:
		trimmed := bytes.TrimSpace(raw)
		if bytes.Equal(trimmed, []byte("true")) || bytes.Equal(trimmed, []byte("false")) {
			return nil
		}
		entry, err := objectOf(raw, "feeds override")
		if err != nil {
			return fmt.Errorf("feeds override must be true, false or an object {on, channelId}")
		}
		if v, ok := entry["on"]; ok {
			if _, err := boolOf(v, "feeds override.on"); err != nil {
				return err
			}
		}
		if v, ok := entry["channelId"]; ok && !isJSONNull(v) {
			channel, err := stringOf(v, "feeds override.channelId")
			if err != nil {
				return err
			}
			if !reDigits.MatchString(channel) {
				return fmt.Errorf("feeds override.channelId (%q) must be a numeric channel id", channel)
			}
		}
		return nil
	case OverrideAutostop:
		entry, err := objectOf(raw, "autostop override")
		if err != nil {
			return err
		}
		hv, ok := entry["hours"]
		if !ok {
			return fmt.Errorf("autostop override needs hours")
		}
		n, err := numberOf(hv, "autostop override.hours")
		if err != nil {
			return err
		}
		if n <= 0 || n > 168 {
			return fmt.Errorf("autostop override.hours must be over 0 and at most 168")
		}
		if wv, ok := entry["warnMinutes"]; ok {
			if err := numberInRange(wv, "autostop override.warnMinutes", 0, 120); err != nil {
				return err
			}
		}
		if gv, ok := entry["graceMinutes"]; ok {
			if err := numberInRange(gv, "autostop override.graceMinutes", 0, 120); err != nil {
				return err
			}
		}
		return nil
	case OverrideLocales:
		tag, err := stringOf(raw, "locales override")
		if err != nil {
			return fmt.Errorf("locales override must be a language tag string")
		}
		if !reLocaleTag.MatchString(tag) {
			return fmt.Errorf("locales override (%q) is not a language tag like es-MX or en", tag)
		}
		return nil
	default:
		return fmt.Errorf("unknown override kind %q", kind)
	}
}
