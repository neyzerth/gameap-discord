//go:build wasip1

package main

import (
	"context"
	_ "embed"

	pluginproto "github.com/gameap/gameap/pkg/plugin/proto"
)

// Built by `make frontend` (vite) before the wasm: the panel serves this bundle
// inside /plugins.js and the page talks to the plugin's own HTTP routes.
//
//go:embed frontend/dist/plugin.js
var frontendBundle []byte

//go:embed frontend/dist/gameap-plugin-discord-config-frontend.css
var frontendStyles []byte

func (p *DiscordBotPlugin) GetFrontendBundle(
	_ context.Context,
	_ *pluginproto.GetFrontendBundleRequest,
) (*pluginproto.GetFrontendBundleResponse, error) {
	return &pluginproto.GetFrontendBundleResponse{
		HasBundle: true,
		Bundle:    frontendBundle,
		HasStyles: true,
		Styles:    frontendStyles,
	}, nil
}
