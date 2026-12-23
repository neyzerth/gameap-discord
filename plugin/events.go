//go:build wasip1

package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"sync"
	"time"

	pluginproto "github.com/gameap/gameap/pkg/plugin/proto"
)

// lifecycleMu serializes the read-modify-write of the lifecycle queue: the
// event dispatcher delivers events asynchronously and two servers may change
// state at the same time.
var lifecycleMu sync.Mutex

// GetSubscribedEvents subscribes to the server lifecycle post-events (panel
// actions: start/stop/restart). Delivery is gated by the panel on this
// plugin's listen_events grant.
func (p *DiscordBotPlugin) GetSubscribedEvents(
	_ context.Context,
	_ *pluginproto.GetSubscribedEventsRequest,
) (*pluginproto.GetSubscribedEventsResponse, error) {
	return &pluginproto.GetSubscribedEventsResponse{
		Events: []pluginproto.EventType{
			pluginproto.EventType_EVENT_TYPE_SERVER_POST_START,
			pluginproto.EventType_EVENT_TYPE_SERVER_POST_STOP,
			pluginproto.EventType_EVENT_TYPE_SERVER_POST_RESTART,
		},
	}, nil
}

// HandleEvent records a lifecycle notice for user-initiated start/stop/restart
// events (panel UI and PAT API calls) when the action is enabled in the
// current notices.lifecycle configuration.
func (p *DiscordBotPlugin) HandleEvent(
	ctx context.Context,
	event *pluginproto.Event,
) (*pluginproto.EventResult, error) {
	notice, ok := lifecycleNoticeFromEvent(event)
	if !ok {
		return &pluginproto.EventResult{Handled: false}, nil
	}
	bundle, err := loadBundle(ctx)
	if err != nil {
		logger.Warn("lifecycle event: cannot read the configuration", slog.String("error", err.Error()))
		return &pluginproto.EventResult{Handled: false}, nil
	}
	if !noticesLifecycleEnabled(bundle.Sections[SectionNotices], notice.Action) {
		return &pluginproto.EventResult{Handled: false}, nil
	}
	if err := enqueueLifecycleNotice(ctx, notice); err != nil {
		logger.Warn("lifecycle event: cannot queue the notice",
			slog.String("action", notice.Action),
			slog.String("server_id", notice.ServerID),
			slog.String("error", err.Error()))
		return &pluginproto.EventResult{Handled: false}, nil
	}
	return &pluginproto.EventResult{Handled: true}, nil
}

func loadLifecycleQueue(ctx context.Context) (lifecycleQueue, error) {
	raw, found, err := storageGet(ctx, lifecycleKey)
	if err != nil {
		return lifecycleQueue{}, err
	}
	if !found || len(raw) == 0 {
		return lifecycleQueue{Items: []lifecycleNotice{}}, nil
	}
	var q lifecycleQueue
	if err := json.Unmarshal(raw, &q); err != nil {
		return lifecycleQueue{}, err
	}
	if q.Items == nil {
		q.Items = []lifecycleNotice{}
	}
	return q, nil
}

func saveLifecycleQueue(ctx context.Context, q lifecycleQueue) error {
	payload, err := json.Marshal(q)
	if err != nil {
		return err
	}
	return storageSet(ctx, lifecycleKey, payload)
}

func enqueueLifecycleNotice(ctx context.Context, notice lifecycleNotice) error {
	lifecycleMu.Lock()
	defer lifecycleMu.Unlock()
	q, err := loadLifecycleQueue(ctx)
	if err != nil {
		return err
	}
	appendLifecycleItem(&q, notice, time.Now())
	return saveLifecycleQueue(ctx, q)
}
