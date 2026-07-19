# squadjs-discord-admin-request-plugin

A [SquadJS](https://github.com/Team-Silver-Sphere/SquadJS) plugin that pings admins in a Discord
channel when a player requests an admin via `!admin` in in-game chat. It also keeps a per-round,
in-game-queryable log of every request so admins can review who asked for what.

This is an extended drop-in replacement for the bundled `discord-admin-request.js`.

## Features

- Posts a Discord embed for every `!admin` request (player, SteamID, EosID, team & squad, message,
  number of admins online).
- Optional Discord pings (`@here` and/or specific role IDs) with a configurable cooldown.
- Optionally warns in-game admins directly via RCON when a request comes in.
- Tells the requesting player how many admins are online (configurable).
- **Round-scoped report log** queryable in admin chat (see [Usage](#usage)); resets each new game.
- Multiple/aliased trigger commands (e.g. `!admin`, `!help`).
- Team shown as a **faction short name plus the team side** — e.g. `USA (T1)` — instead of a bare
  numeric team ID (see [Team labels](#team-labels)).

## Installation

1. Copy `discord-admin-request.js` into your SquadJS `squad-server/plugins/` directory (overwriting
   the bundled one), keeping the `discord-base-plugin.js` import path intact.
2. Ensure you have a `discord` connector configured in `config.json` (a bot token).
3. Add the plugin block below to the `plugins` array in `config.json`.

```json
{
  "plugin": "DiscordAdminRequest",
  "enabled": true,
  "discordClient": "discord",
  "channelID": "667741905228136459",
  "ignoreChats": [],
  "ignorePhrases": [],
  "commands": ["admin"],
  "pingGroups": [],
  "pingHere": false,
  "pingDelay": 60000,
  "color": 16761867,
  "warnInGameAdmins": false,
  "showInGameAdmins": true
}
```

The `"plugin"` value must match the exported class name (`DiscordAdminRequest`) exactly.

## Options

| Option | Required | Default | Description |
|---|---|---|---|
| `discordClient` | yes | `discord` | Name of the Discord connector to use. |
| `channelID` | yes | — | ID of the channel to post admin requests to. |
| `ignoreChats` | no | `[]` | Chat types to ignore, e.g. `["ChatSquad"]`. |
| `ignorePhrases` | no | `[]` | Requests whose message contains any of these phrases are ignored. |
| `commands` | no | `["admin"]` | Chat command word(s) that trigger a request. Accepts a list of aliases. |
| `pingGroups` | no | `[]` | Discord role IDs to ping on a request. |
| `pingHere` | no | `false` | Ping `@here`. Best used in an admin-only channel to ping only online admins. |
| `pingDelay` | no | `60000` | Cooldown between pings, in milliseconds. |
| `color` | no | `16761867` | Embed color (decimal). |
| `warnInGameAdmins` | no | `false` | Send an in-game RCON warn to each online admin when a request comes in. |
| `showInGameAdmins` | no | `true` | Tell the requesting player how many admins are online. |

## Usage

### Players

```
!admin <message>
```

Posts the request to Discord and notifies admins. Sending `!admin` with no message prompts the
player to describe their issue. Any command word listed in `commands` works.

### Admins (in admin chat)

The report log covers the **current round only** and is queryable from admin chat:

| Command | Result |
|---|---|
| `!admin` | Shows the list of report sub-commands. |
| `!admin list` | All requests this round. |
| `!admin <number>` | The last N requests. |
| `!admin <name>` | Requests from players whose name matches `<name>`. |

Results are sent back privately via RCON warn.

## Team labels

SquadJS exposes **no** faction field — `teamID` is only `1`/`2`, and which faction maps to which
side flips every round. This plugin infers a faction short name from the requesting player's kit
`role` classname prefix (`USA_Rifleman_01` → `USA`) and combines it with the numeric side, e.g.
`USA (T1)` (or `USA-T1` in the compact round list).

Caveats of this inference (a naming convention, not a guaranteed API):

- The numeric side (`T1`/`T2`) is kept so the two teams stay distinguishable on **same-faction
  layers** (seeding/training), where both sides would otherwise read `USA`.
- A reporter who has not spawned / is spectating has no `role`, so the label falls back to the side
  alone (`T1`), then to `-` if no team is known yet.

## License

See [LICENSE](LICENSE).
