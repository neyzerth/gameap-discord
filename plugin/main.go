//go:build wasip1

package main

import (
	"context"
	"log/slog"

	pluginproto "github.com/gameap/gameap/pkg/plugin/proto"
	"github.com/gameap/gameap/pkg/plugin/sdk"
	"github.com/gameap/gameap/pkg/plugin/sdk/log"
	"github.com/gameap/gameap/pkg/plugin/sdk/storage"
)

func main() {}

// strPtr is the SDK convention for optional string fields.
func strPtr(s string) *string { return &s }

// version is set at build time from the repo VERSION file
// (plugin/Makefile -> -ldflags "-X main.version=$(VERSION)").
var version = "dev"

var (
	logger     *slog.Logger
	storageSvc storage.StorageService
)

func init() {
	logger = log.NewLogger()
	storageSvc = storage.NewStorageService()

	pluginproto.RegisterPluginService(&DiscordBotPlugin{})
}

// DiscordBotPlugin is the control plane of the GameAP Discord bot: it owns the
// configuration (servers, guilds, custom commands, events, notice sources), the
// onboarding wizard, the bot presence and the panel -> bot action inbox, and
// serves the config to the bot over an authenticated read route. It records
// server start/stop/restart events (listen_events) as notices for the bot. Its
// only host module is gameap-storage: importing any other host interface would
// drag in permissions it does not need (e.g. gameap-servers links
// delete_server -> manage_servers).
type DiscordBotPlugin struct {
	sdk.EmptyPluginService
}

func (p *DiscordBotPlugin) GetInfo(
	_ context.Context,
	_ *pluginproto.GetInfoRequest,
) (*pluginproto.PluginInfo, error) {
	return &pluginproto.PluginInfo{
		Id:          "discordconfig",
		Name:        "Discord Bot Config",
		Version:     version,
		Description: "Control plane of the GameAP Discord bot: configuration (servers, guilds, commands, events, notice sources), onboarding, presence, action inbox, lifecycle notices (start/stop/restart) and message sending. Edit everything from the panel; the bot polls the config with its PAT and reports presence and acknowledgements through the bridge token.",
		Author:      "neyzerth",
		ApiVersion:  "1",
		// Event subscriptions are gated on listen_events; gameap-storage needs no
		// grant, and the plugin never touches servers, files or node commands.
		RequiredPermissions: []string{"listen_events"},
	}, nil
}

func (p *DiscordBotPlugin) Initialize(
	ctx context.Context,
	_ *pluginproto.InitializeRequest,
) (*pluginproto.InitializeResponse, error) {
	// Make sure a bridge token exists as soon as the plugin loads, so the admin
	// page can show it without a second request and the bot can start reporting
	// presence right away.
	if _, err := ensureBridgeToken(ctx); err != nil {
		logger.Warn("cannot create the bridge token yet", slog.String("error", err.Error()))
	}
	logger.Info("discord bot config ready")
	return &pluginproto.InitializeResponse{Result: &pluginproto.Result{Success: true}}, nil
}

func (p *DiscordBotPlugin) Shutdown(
	_ context.Context,
	_ *pluginproto.ShutdownRequest,
) (*pluginproto.ShutdownResponse, error) {
	return &pluginproto.ShutdownResponse{Result: &pluginproto.Result{Success: true}}, nil
}
