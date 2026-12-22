//go:build wasip1

package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	pluginproto "github.com/gameap/gameap/pkg/plugin/proto"
	"github.com/gameap/gameap/pkg/plugin/sdk/storage"
)

const (
	bundleKey      = "bundle"
	bridgeTokenKey = "bridge/token"
	discordMetaKey = "discord/meta"
	botTokenHeader = "X-Bot-Token"
)

// GetHTTPRoutes publishes the plugin's API. The bot reads /config and writes its
// runtime overrides to /bot/*; those two accept a PAT (RequiresAuth without
// AdminOnly) and the /bot/* routes additionally require the bridge token. The
// admin routes (editing the configuration, rotating the token) are AdminOnly and
// used by the plugin page with a panel session.
func (p *DiscordBotPlugin) GetHTTPRoutes(
	_ context.Context,
	_ *pluginproto.GetHTTPRoutesRequest,
) (*pluginproto.GetHTTPRoutesResponse, error) {
	return &pluginproto.GetHTTPRoutesResponse{
		Routes: []*pluginproto.HTTPRoute{
			{
				Path:         "/config",
				Methods:      []string{http.MethodGet},
				RequiresAuth: true,
				AdminOnly:    false,
				Description:  "The bot configuration bundle (sections + overrides + revision)",
			},
			{
				Path:         "/admin/config",
				Methods:      []string{http.MethodPut},
				RequiresAuth: true,
				AdminOnly:    true,
				Description:  "Replace one configuration section",
			},
			{
				Path:         "/admin/import",
				Methods:      []string{http.MethodPost},
				RequiresAuth: true,
				AdminOnly:    true,
				Description:  "Replace the whole configuration with an imported bundle",
			},
			{
				Path:         "/admin/overrides",
				Methods:      []string{http.MethodPut},
				RequiresAuth: true,
				AdminOnly:    true,
				Description:  "Set or clear one runtime override",
			},
			{
				Path:         "/admin/bridge",
				Methods:      []string{http.MethodGet, http.MethodPost},
				RequiresAuth: true,
				AdminOnly:    true,
				Description:  "Read or rotate the bot bridge token",
			},
			{
				Path:         "/bot/overrides",
				Methods:      []string{http.MethodPost},
				RequiresAuth: true,
				AdminOnly:    false,
				Description:  "Set or clear one runtime override (bot, bridge token required)",
			},
			{
				Path:         "/bot/import",
				Methods:      []string{http.MethodPost},
				RequiresAuth: true,
				AdminOnly:    false,
				Description:  "First-time seed of the configuration from the bot (bridge token required)",
			},
			{
				Path:         "/bot/meta",
				Methods:      []string{http.MethodPost},
				RequiresAuth: true,
				AdminOnly:    false,
				Description:  "Discord guild/channel/role names reported by the bot (bridge token required)",
			},
		},
	}, nil
}

func (p *DiscordBotPlugin) HandleHTTPRequest(
	ctx context.Context,
	req *pluginproto.HTTPRequest,
) (*pluginproto.HTTPResponse, error) {
	switch req.Path {
	case "/config":
		if req.Method != http.MethodGet {
			return jsonError(http.StatusMethodNotAllowed, "method not allowed"), nil
		}
		return p.handleGetConfig(ctx)
	case "/admin/config":
		if req.Method != http.MethodPut {
			return jsonError(http.StatusMethodNotAllowed, "method not allowed"), nil
		}
		return p.handlePutSection(ctx, req.Body)
	case "/admin/import":
		if req.Method != http.MethodPost {
			return jsonError(http.StatusMethodNotAllowed, "method not allowed"), nil
		}
		return p.handleImport(ctx, req.Body, false)
	case "/admin/overrides":
		if req.Method != http.MethodPut {
			return jsonError(http.StatusMethodNotAllowed, "method not allowed"), nil
		}
		return p.handlePutOverride(ctx, req.Body)
	case "/admin/bridge":
		switch req.Method {
		case http.MethodGet:
			return p.handleGetBridge(ctx)
		case http.MethodPost:
			return p.handleRotateBridge(ctx)
		default:
			return jsonError(http.StatusMethodNotAllowed, "method not allowed"), nil
		}
	case "/bot/overrides":
		if req.Method != http.MethodPost {
			return jsonError(http.StatusMethodNotAllowed, "method not allowed"), nil
		}
		if resp, ok := checkBotToken(ctx, req); !ok {
			return resp, nil
		}
		return p.handlePutOverride(ctx, req.Body)
	case "/bot/import":
		if req.Method != http.MethodPost {
			return jsonError(http.StatusMethodNotAllowed, "method not allowed"), nil
		}
		if resp, ok := checkBotToken(ctx, req); !ok {
			return resp, nil
		}
		return p.handleImport(ctx, req.Body, true)
	case "/bot/meta":
		if req.Method != http.MethodPost {
			return jsonError(http.StatusMethodNotAllowed, "method not allowed"), nil
		}
		if resp, ok := checkBotToken(ctx, req); !ok {
			return resp, nil
		}
		return p.handlePutDiscordMeta(ctx, req.Body)
	default:
		return jsonError(http.StatusNotFound, "not found"), nil
	}
}

type sectionRequest struct {
	Section string          `json:"section"`
	Value   json.RawMessage `json:"value"`
}

type overrideRequest struct {
	Kind  string          `json:"kind"`
	Key   string          `json:"key"`
	Value json.RawMessage `json:"value"`
}

type importRequest struct {
	Sections  map[string]json.RawMessage            `json:"sections"`
	Overrides map[string]map[string]json.RawMessage `json:"overrides"`
}

// handleGetConfig returns the whole document. `seeded: false` tells the bot the
// plugin has never been configured and that it should keep using its local
// files as the source of truth. `discord` carries the names the bot reported
// (guilds, channels, roles) for the page; it is not part of the bundle.
func (p *DiscordBotPlugin) handleGetConfig(ctx context.Context) (*pluginproto.HTTPResponse, error) {
	bundle, err := loadBundle(ctx)
	if err != nil {
		return jsonError(http.StatusInternalServerError, "cannot read the configuration"), nil
	}
	meta, err := loadDiscordMeta(ctx)
	if err != nil {
		meta = emptyDiscordMeta
	}
	return jsonResponse(http.StatusOK, configResponse{Bundle: bundle, Discord: meta, MinBotVersion: MinBotVersion}), nil
}

type configResponse struct {
	Bundle
	Discord       json.RawMessage `json:"discord"`
	MinBotVersion string          `json:"minBotVersion"`
}

func (p *DiscordBotPlugin) handlePutDiscordMeta(ctx context.Context, body []byte) (*pluginproto.HTTPResponse, error) {
	raw := json.RawMessage(body)
	if err := ValidateDiscordMeta(raw); err != nil {
		return jsonError(http.StatusUnprocessableEntity, err.Error()), nil
	}
	if err := storageSet(ctx, discordMetaKey, compactJSON(raw)); err != nil {
		return jsonError(http.StatusInternalServerError, "cannot save the discord metadata"), nil
	}
	return jsonResponse(http.StatusOK, map[string]bool{"ok": true}), nil
}

func loadDiscordMeta(ctx context.Context) (json.RawMessage, error) {
	raw, found, err := storageGet(ctx, discordMetaKey)
	if err != nil {
		return emptyDiscordMeta, err
	}
	if !found || len(raw) == 0 {
		return emptyDiscordMeta, nil
	}
	return json.RawMessage(raw), nil
}

func (p *DiscordBotPlugin) handlePutSection(ctx context.Context, body []byte) (*pluginproto.HTTPResponse, error) {
	var input sectionRequest
	if err := json.Unmarshal(body, &input); err != nil {
		return jsonError(http.StatusBadRequest, "invalid JSON body"), nil
	}
	if input.Section == "" {
		return jsonError(http.StatusBadRequest, "section is required"), nil
	}
	if input.Value == nil {
		return jsonError(http.StatusBadRequest, "value is required"), nil
	}
	if err := ValidateSection(input.Section, input.Value); err != nil {
		return jsonError(http.StatusUnprocessableEntity, err.Error()), nil
	}

	bundle, err := loadBundle(ctx)
	if err != nil {
		return jsonError(http.StatusInternalServerError, "cannot read the configuration"), nil
	}
	if err := bundle.ApplySection(input.Section, input.Value); err != nil {
		return jsonError(http.StatusUnprocessableEntity, err.Error()), nil
	}
	if err := saveBundle(ctx, bundle); err != nil {
		return jsonError(http.StatusInternalServerError, "cannot save the configuration"), nil
	}
	return jsonResponse(http.StatusOK, map[string]any{"revision": bundle.Revision}), nil
}

// handleImport replaces the whole document. `fromBot` is the first-time seed
// the bot sends when the plugin is still empty; once seeded, only the admin
// route can replace it (the bot never overwrites panel edits by accident).
func (p *DiscordBotPlugin) handleImport(ctx context.Context, body []byte, fromBot bool) (*pluginproto.HTTPResponse, error) {
	var input importRequest
	if err := json.Unmarshal(body, &input); err != nil {
		return jsonError(http.StatusBadRequest, "invalid JSON body"), nil
	}

	bundle, err := loadBundle(ctx)
	if err != nil {
		return jsonError(http.StatusInternalServerError, "cannot read the configuration"), nil
	}
	if fromBot && bundle.Seeded {
		return jsonError(http.StatusConflict, "the plugin configuration is already seeded"), nil
	}
	if err := bundle.Seed(input.Sections, input.Overrides); err != nil {
		return jsonError(http.StatusUnprocessableEntity, err.Error()), nil
	}
	if err := saveBundle(ctx, bundle); err != nil {
		return jsonError(http.StatusInternalServerError, "cannot save the configuration"), nil
	}
	logger.Info("discord bot configuration imported", "from_bot", fromBot, "revision", bundle.Revision)
	return jsonResponse(http.StatusOK, map[string]any{"revision": bundle.Revision, "seeded": true}), nil
}

func (p *DiscordBotPlugin) handlePutOverride(ctx context.Context, body []byte) (*pluginproto.HTTPResponse, error) {
	var input overrideRequest
	if err := json.Unmarshal(body, &input); err != nil {
		return jsonError(http.StatusBadRequest, "invalid JSON body"), nil
	}
	if input.Kind == "" || input.Key == "" {
		return jsonError(http.StatusBadRequest, "kind and key are required"), nil
	}
	if input.Value == nil {
		return jsonError(http.StatusBadRequest, "value is required (use null to clear)"), nil
	}
	// Validate before loading so a null (delete) still checks its key shape.
	if err := ValidateOverrideKey(input.Kind, input.Key); err != nil {
		return jsonError(http.StatusUnprocessableEntity, err.Error()), nil
	}
	if !isJSONNull(input.Value) {
		if err := ValidateOverride(input.Kind, input.Value); err != nil {
			return jsonError(http.StatusUnprocessableEntity, err.Error()), nil
		}
	}

	bundle, err := loadBundle(ctx)
	if err != nil {
		return jsonError(http.StatusInternalServerError, "cannot read the configuration"), nil
	}
	if err := bundle.ApplyOverride(input.Kind, input.Key, input.Value); err != nil {
		return jsonError(http.StatusUnprocessableEntity, err.Error()), nil
	}
	if err := saveBundle(ctx, bundle); err != nil {
		return jsonError(http.StatusInternalServerError, "cannot save the override"), nil
	}
	return jsonResponse(http.StatusOK, map[string]any{"revision": bundle.Revision}), nil
}

func (p *DiscordBotPlugin) handleGetBridge(ctx context.Context) (*pluginproto.HTTPResponse, error) {
	token, err := ensureBridgeToken(ctx)
	if err != nil {
		return jsonError(http.StatusInternalServerError, "cannot read the bridge token"), nil
	}
	bundle, err := loadBundle(ctx)
	if err != nil {
		return jsonError(http.StatusInternalServerError, "cannot read the configuration"), nil
	}
	return jsonResponse(http.StatusOK, map[string]any{
		"token":    token,
		"seeded":   bundle.Seeded,
		"revision": bundle.Revision,
	}), nil
}

func (p *DiscordBotPlugin) handleRotateBridge(ctx context.Context) (*pluginproto.HTTPResponse, error) {
	token, err := rotateBridgeToken(ctx)
	if err != nil {
		return jsonError(http.StatusInternalServerError, "cannot create a new bridge token"), nil
	}
	return jsonResponse(http.StatusOK, map[string]any{"token": token}), nil
}

// --- bridge token -----------------------------------------------------------------

// checkBotToken authorizes a /bot/* request: it must carry the bridge token the
// admin page shows, compared in constant time.
func checkBotToken(ctx context.Context, req *pluginproto.HTTPRequest) (*pluginproto.HTTPResponse, bool) {
	provided := ""
	for key, value := range req.GetHeaders() {
		if strings.EqualFold(key, botTokenHeader) {
			provided = strings.TrimSpace(value)
			break
		}
	}
	if provided == "" {
		return jsonError(http.StatusUnauthorized, "missing "+botTokenHeader+" header"), false
	}
	expected, err := loadBridgeToken(ctx)
	if err != nil {
		return jsonError(http.StatusInternalServerError, "cannot read the bridge token"), false
	}
	if expected == "" {
		return jsonError(http.StatusForbidden, "the bridge token is not configured"), false
	}
	if subtle.ConstantTimeCompare([]byte(provided), []byte(expected)) != 1 {
		return jsonError(http.StatusForbidden, "invalid bot token"), false
	}
	return nil, true
}

func loadBridgeToken(ctx context.Context) (string, error) {
	raw, found, err := storageGet(ctx, bridgeTokenKey)
	if err != nil {
		return "", err
	}
	if !found {
		return "", nil
	}
	var doc struct {
		Token string `json:"token"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return "", nil
	}
	return doc.Token, nil
}

func ensureBridgeToken(ctx context.Context) (string, error) {
	token, err := loadBridgeToken(ctx)
	if err != nil {
		return "", err
	}
	if token != "" {
		return token, nil
	}
	return rotateBridgeToken(ctx)
}

func rotateBridgeToken(ctx context.Context) (string, error) {
	buf := make([]byte, 24)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	token := hex.EncodeToString(buf)
	payload, err := json.Marshal(map[string]string{"token": token})
	if err != nil {
		return "", err
	}
	if err := storageSet(ctx, bridgeTokenKey, payload); err != nil {
		return "", err
	}
	return token, nil
}

// --- storage ------------------------------------------------------------------------

func loadBundle(ctx context.Context) (Bundle, error) {
	raw, found, err := storageGet(ctx, bundleKey)
	if err != nil {
		return NewBundle(), err
	}
	if !found {
		return NewBundle(), nil
	}
	var bundle Bundle
	if err := json.Unmarshal(raw, &bundle); err != nil {
		return NewBundle(), errors.New("stored configuration is not valid JSON")
	}
	if bundle.MigrateLegacy() {
		// Persist the cleaned document (and its bumped revision) once so the
		// bot sees the migration. A failed save still serves the cleaned data.
		if err := saveBundle(ctx, bundle); err != nil {
			logger.Warn("cannot persist the migrated configuration", slog.String("error", err.Error()))
		} else {
			logger.Info("legacy configuration migrated (power/autostop removed)", slog.Int64("revision", bundle.Revision))
		}
	}
	return bundle, nil
}

func saveBundle(ctx context.Context, bundle Bundle) error {
	payload, err := json.Marshal(bundle)
	if err != nil {
		return err
	}
	return storageSet(ctx, bundleKey, payload)
}

func storageGet(ctx context.Context, key string) ([]byte, bool, error) {
	resp, err := storageSvc.Get(ctx, &storage.StorageGetRequest{Key: key})
	if err != nil {
		return nil, false, err
	}
	if resp.GetError() != "" {
		return nil, false, errors.New(resp.GetError())
	}
	if !resp.GetFound() {
		return nil, false, nil
	}
	return resp.GetPayload(), true, nil
}

func storageSet(ctx context.Context, key string, payload []byte) error {
	resp, err := storageSvc.Set(ctx, &storage.StorageSetRequest{Key: key, Payload: payload})
	if err != nil {
		return err
	}
	if !resp.GetSuccess() {
		return errors.New(resp.GetError())
	}
	return nil
}

func jsonResponse(status int, body any) *pluginproto.HTTPResponse {
	payload, err := json.Marshal(body)
	if err != nil {
		payload = []byte(`{"error":"internal error"}`)
		status = http.StatusInternalServerError
	}
	return &pluginproto.HTTPResponse{
		StatusCode: int32(status),
		Headers:    map[string]string{"Content-Type": "application/json"},
		Body:       payload,
	}
}

func jsonError(status int, message string) *pluginproto.HTTPResponse {
	return jsonResponse(status, map[string]string{"error": message})
}
