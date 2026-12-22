import './styles.css'
import SettingsPage from './SettingsPage.vue'
import ServerDiscordTab from './ServerDiscordTab.vue'

declare const __APP_VERSION__: string

export const discordBotConfigPlugin = {
    id: 'discordconfig',
    name: 'Discord Bot Config',
    version: __APP_VERSION__,
    apiVersion: '1.0',
    description: 'Source of truth for the GameAP Discord bot configuration: servers, guilds, custom commands, event features and the bot runtime overrides. The bot polls this configuration with its PAT.',
    author: 'neyzerth',

    translations: {
        en: {
            title: 'Discord Bot Config',
            menu_item: 'Discord Bot',
            tab_label: 'Discord',
        },
        'es-MX': {
            title: 'Configuración del bot de Discord',
            menu_item: 'Bot de Discord',
            tab_label: 'Discord',
        },
    },

    slots: {
        'server-tabs': [
            {
                component: ServerDiscordTab,
                label: '@:tab_label',
                icon: 'discord',
                name: 'discordconfig',
                order: 70,
                checkPermission: {
                    type: 'hasServerPermissions',
                    permissions: ['game-server-settings'],
                },
            },
        ],
    },

    routes: [
        {
            path: '/',
            name: 'index',
            component: SettingsPage,
            meta: { title: 'Discord Bot Config' },
        },
    ],

    menuItems: [
        {
            section: 'admin',
            icon: 'fas fa-robot',
            text: '@:menu_item',
            route: { name: 'index' },
            order: 310,
        },
    ],
}
