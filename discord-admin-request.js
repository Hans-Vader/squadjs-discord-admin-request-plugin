import DiscordBasePlugin from './discord-base-plugin.js';

export default class DiscordAdminRequest extends DiscordBasePlugin {
  static get description() {
    return (
      'The <code>DiscordAdminRequest</code> plugin will ping admins in a Discord channel when a player requests ' +
      'an admin via the <code>!admin</code> command in in-game chat.'
    );
  }

  static get defaultEnabled() {
    return true;
  }

  static get optionsSpecification() {
    return {
      ...DiscordBasePlugin.optionsSpecification,
      channelID: {
        required: true,
        description: 'The ID of the channel to log admin broadcasts to.',
        default: '',
        example: '667741905228136459'
      },
      ignoreChats: {
        required: false,
        description: 'A list of chat names to ignore.',
        default: [],
        example: ['ChatSquad']
      },
      ignorePhrases: {
        required: false,
        description: 'A list of phrases to ignore.',
        default: [],
        example: ['switch']
      },
      commands: {
        required: false,
        description: 'The command that calls an admin.',
        default: ['admin'],
        example: ['admin', 'help']
      },
      pingGroups: {
        required: false,
        description: 'A list of Discord role IDs to ping.',
        default: [],
        example: ['500455137626554379']
      },
      pingHere: {
        required: false,
        description:
          'Ping @here. Great if Admin Requests are posted to a Squad Admin ONLY channel, allows pinging only Online Admins.',
        default: false
      },
      pingDelay: {
        required: false,
        description: 'Cooldown for pings in milliseconds.',
        default: 60 * 1000
      },
      color: {
        required: false,
        description: 'The color of the embed.',
        default: 16761867
      },
      warnInGameAdmins: {
        required: false,
        description:
          'Should in-game admins be warned after a players uses the command and should we tell how much admins are active in-game right now.',
        default: false
      },
      showInGameAdmins: {
        required: false,
        description: 'Should players know how much in-game admins there are active/online?',
        default: true
      }
    };
  }

  constructor(server, options, connectors) {
    super(server, options, connectors);

    this.lastPing = Date.now() - this.options.pingDelay;
    this.reports = [];

    this.onChatCommand = this.onChatCommand.bind(this);
    this.onNewGame = this.onNewGame.bind(this);
    this.commands = Array.isArray(this.options.commands)
      ? this.options.commands
      : [this.options.commands];
  }

  async mount() {
    for (const cmd of this.commands) {
      this.server.on(`CHAT_COMMAND:${cmd}`, this.onChatCommand);
    }
    this.server.on('NEW_GAME', this.onNewGame);
  }

  async unmount() {
    for (const cmd of this.commands) {
      this.server.removeListener(`CHAT_COMMAND:${cmd}`, this.onChatCommand);
    }
    this.server.removeListener('NEW_GAME', this.onNewGame);
  }

  onNewGame() {
    this.reports = [];
  }

  // Faction short name from the kit `role` classname prefix (USA_Rifleman_01 → USA). A naming
  // convention, not an API field — null when the player has no role (spectator / not-yet-spawned)
  // or the classname has no underscore (e.g. an 'Unarmed' default kit).
  static faction(player) {
    const parts = player.role?.split('_');
    return parts && parts.length > 1 ? parts[0] : null;
  }

  // Team label = faction short name plus the numeric side, so same-faction layers (both USA) stay
  // distinguishable. compact → "USA-T1" (inline lists); otherwise "USA (T1)". Falls back to the
  // side alone ("T1") when the faction is unknown, or "-" when neither is available.
  static teamLabel(player, compact = false) {
    const faction = DiscordAdminRequest.faction(player);
    const side = player.teamID != null ? `T${player.teamID}` : null;
    if (faction && side) return compact ? `${faction}-${side}` : `${faction} (${side})`;
    return faction || side || '-';
  }

  async onChatCommand(info) {
    if (this.options.ignoreChats.includes(info.chat)) return;

    for (const ignorePhrase of this.options.ignorePhrases) {
      if (info.message.includes(ignorePhrase)) return;
    }

    const admins = this.server.getAdminsWithPermission('canseeadminchat', 'eosID');

    // Handle admin subcommands (only in admin chat)
    if (info.chat === 'ChatAdmin') {
      const msg = info.message.trim();
      const msgLower = msg.toLowerCase();

      if (msg.length === 0) {
        await this.server.rcon.warn(
          info.player.eosID,
          `Report Commands:\nlist - All reports\n<number> - Last N reports\n<name> - Reports by player`
        );
        return;
      }

      if (msgLower === 'list') {
        await this.showReports(info.player.eosID, this.reports);
        return;
      }

      const num = parseInt(msg, 10);
      if (!isNaN(num) && num > 0 && msg === String(num)) {
        const lastN = this.reports.slice(-num);
        await this.showReports(info.player.eosID, lastN);
        return;
      }

      // Search by player name
      const playerReports = this.reports.filter(
        (r) => r.playerName.toLowerCase().includes(msgLower)
      );
      if (playerReports.length > 0) {
        await this.showReports(info.player.eosID, playerReports);
      } else {
        await this.server.rcon.warn(info.player.eosID, `No reports found for "${msg}".`);
      }
      return;
    }

    // Normal admin request flow
    if (info.message.length === 0) {
      await this.server.rcon.warn(
        info.player.eosID,
        `Please specify what you would like help with when requesting an admin.`
      );
      return;
    }

    const teamLabel = DiscordAdminRequest.teamLabel(info.player);

    // Store the report
    this.reports.push({
      playerName: info.player.name,
      steamID: info.player.steamID,
      eosID: info.player.eosID,
      team: DiscordAdminRequest.teamLabel(info.player, true), // compact "USA-T1" for the inline list
      squadID: info.player.squadID,
      message: info.message,
      time: info.time
    });

    let amountAdmins = 0;
    for (const player of this.server.players) {
      if (!admins.includes(player.eosID)) continue;
      amountAdmins++;
      if (this.options.warnInGameAdmins)
        await this.server.rcon.warn(player.eosID, `[${info.player.name}] - ${info.message} | Team: ${teamLabel}`);
    }

    const message = {
      embed: {
        title: `${info.player.name} has requested admin support!`,
        color: this.options.color,
        fields: [
          {
            name: 'Player',
            value: info.player.name,
            inline: true
          },
          {
            name: 'SteamID',
            value: `[${info.player.steamID}](https://steamcommunity.com/profiles/${info.player.steamID})`,
            inline: true
          },
          {
            name: "Player's EosID",
            value: info.player.eosID,
            inline: true
          },
          {
            name: 'Team & Squad',
            value: `Team: ${teamLabel}, Squad: ${info.player.squadID || 'Unassigned'}`
          },
          {
            name: 'Message',
            value: info.message
          },
          {
            name: 'Admins Online',
            value: amountAdmins
          }
        ],
        timestamp: info.time.toISOString()
      }
    };

    if ((this.options.pingGroups.length > 0 || this.options.pingHere) && Date.now() - this.options.pingDelay > this.lastPing) {
      if (this.options.pingHere === true && this.options.pingGroups.length === 0) {
        message.content = `@here - Admin Requested in ${this.server.serverName}`;
      } else if (this.options.pingHere === true && this.options.pingGroups.length > 0) {
        message.content = `@here - Admin Requested in ${
          this.server.serverName
        } - ${this.options.pingGroups.map((groupID) => `<@&${groupID}>`).join(' ')}`;
      } else if (this.options.pingHere === false && this.options.pingGroups.length === 0) {
        message.content = `Admin Requested in ${this.server.serverName}`;
      } else if (this.options.pingHere === false && this.options.pingGroups.length > 0) {
        message.content = `Admin Requested in ${this.server.serverName} - ${this.options.pingGroups
          .map((groupID) => `<@&${groupID}>`)
          .join(' ')}`;
      }
      this.lastPing = Date.now();
    }

    await this.sendDiscordMessage(message);

    if (amountAdmins === 0 && this.options.showInGameAdmins)
      await this.server.rcon.warn(
        info.player.eosID,
        `There are no in-game admins, however, an admin has been notified via Discord. Please wait for us to get back to you.`
      );
    else if (this.options.showInGameAdmins)
      await this.server.rcon.warn(
        info.player.eosID,
        `There ${amountAdmins > 1 ? 'are' : 'is'} ${amountAdmins} in-game admin${
          amountAdmins > 1 ? 's' : ''
        }. Please wait for us to get back to you.`
      );
    else
      await this.server.rcon.warn(
        info.player.eosID,
        `An admin has been notified. Please wait for us to get back to you.`
      );
  }

  async showReports(eosID, reports) {
    if (reports.length === 0) {
      await this.server.rcon.warn(eosID, 'No reports this round.');
      return;
    }

    const lines = reports.map((r) => {
      const index = this.reports.indexOf(r) + 1;
      const time = r.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `#${index} [${time}] ${r.playerName} (${r.team}/S${r.squadID || '-'}): ${r.message}`;
    });

    for (let i = 0; i < lines.length; i += 5) {
      const chunk = lines.slice(i, i + 5);
      await this.server.rcon.warn(eosID, chunk.join('\n'));
    }
  }
}
