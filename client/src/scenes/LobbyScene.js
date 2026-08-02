import Phaser from "phaser";
import {
  DEFAULT_PLAYER_TYPE,
  MATCH_LENGTHS,
  PLAYER_TYPES
} from "../config.js";
import { escapeHtml, mountUi, removeUi } from "../game/dom.js";
import { attachSceneAudio, removeSceneAudioUi } from "../game/audio.js";
import { gameSocket } from "../net/GameSocket.js";
import { session } from "../state.js";

export class LobbyScene extends Phaser.Scene {
  constructor() {
    super("LobbyScene");
  }

  init(data) {
    this.room = data.room || session.latestRoom;
  }

  create() {
    this.soundToggle = attachSceneAudio(this);
    this.add.tileSprite(640, 360, 1280, 720, "grass").setTint(0x91b87f);
    this.add.image(150, 530, "tree").setScale(2);
    this.add.image(1120, 520, "kitchen").setScale(2);

    this.ui = mountUi("game-panel lobby-panel", "");
    this.renderRoom();

    this.unsubscribers = [
      gameSocket.on("roomState", (message) => {
        this.room = message.room;
        session.latestRoom = message.room;
        session.isHost = Boolean(
          message.room.players.find((player) => player.id === session.playerId)?.isHost
        );

        if (message.room.phase === "lobby") {
          this.renderRoom();
        }
      }),
      gameSocket.on("gameStarted", (message) => {
        session.latestSnapshot = message.snapshot;
        this.scene.start("FarmScene", {
          snapshot: message.snapshot
        });
      }),
      gameSocket.on("serverError", (message) => {
        const status = this.ui.querySelector("#lobby-status");
        if (status) {
          status.innerHTML = `<span class="error-text">${escapeHtml(
            message.message
          )}</span>`;
        }
      }),
      gameSocket.on("playerRemoved", (message) => {
        session.startNotice = message.message;
        this.scene.start("StartScene");
      }),
      gameSocket.on("disconnected", () => {
        this.scene.start("StartScene");
      })
    ];

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      removeUi(this.ui);
      removeSceneAudioUi();
      for (const unsubscribe of this.unsubscribers) unsubscribe();
    });
  }

  renderRoom() {
    const players = this.room?.players || [];
    const duration = this.room?.durationMinutes || 5;
    const localPlayer = players.find((player) => player.id === session.playerId);
    const selectedTypeId = PLAYER_TYPES[localPlayer?.playerType]
      ? localPlayer.playerType
      : DEFAULT_PLAYER_TYPE;
    const selectedType = PLAYER_TYPES[selectedTypeId];
    const basicMode = Number(duration) === 5;
    const matchModeSummary = basicMode
      ? "Basic Farm: carrot and tomato crops, four original recipes, Level I upgrades only and no apple harvesting."
      : "Full Farm: all crops, recipes, apple harvesting and all three upgrade tiers are available.";
    const getModeBonus = (typeId, type) =>
      basicMode && typeId === "forager"
        ? "Berry bushes regrow 20% faster. Apple-tree bonus is available in Full Farm."
        : type.bonus;

    this.ui.innerHTML = `
      <div class="lobby-heading-row">
        <div>
          <h1>Farm Lobby</h1>
          <p class="subtitle">Choose a profession, set the match time, then grow your best business.</p>
        </div>
        <div class="lobby-room-block">
          <span>Room code</span>
          <strong class="room-code">${escapeHtml(session.roomCode)}</strong>
          <small>${players.length}/40 players</small>
        </div>
      </div>

      <div class="lobby-landscape-grid">
        <section class="lobby-roster-panel">
          <h3>Connected Players & Professions</h3>
          <div class="player-grid lobby-player-grid">
            ${players
              .map((player, index) => {
                const typeId = PLAYER_TYPES[player.playerType]
                  ? player.playerType
                  : DEFAULT_PLAYER_TYPE;
                const type = PLAYER_TYPES[typeId];
                return `
                  <div class="lobby-player-card ${
                    player.id === session.playerId ? "is-you" : ""
                  }">
                    <div class="lobby-player-name" title="${escapeHtml(player.name)}">
                      <span>${index + 1}. ${escapeHtml(player.name)}</span>
                      ${player.isHost ? '<b class="host-crown" title="Host">👑</b>' : ""}
                    </div>
                    <div class="lobby-player-type">${type.icon} ${escapeHtml(type.label)}</div>
                    <small class="player-bonus-box">${escapeHtml(getModeBonus(typeId, type))}</small>
                    ${
                      session.isHost && !player.isHost
                        ? `<button class="lobby-remove-player-button" data-remove-player="${escapeHtml(player.id)}" type="button">Remove player</button>`
                        : ""
                    }
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>

        <section class="lobby-controls-panel">
          <h3>Your player type</h3>
          <div class="player-type-buttons" id="player-type-buttons">
            ${Object.entries(PLAYER_TYPES)
              .map(
                ([id, type]) => `
                  <button
                    class="pixel-button player-type-button ${
                      selectedTypeId === id ? "selected" : ""
                    }"
                    data-player-type="${id}"
                    title="${escapeHtml(getModeBonus(id, type))}"
                  >
                    <span>${type.icon}</span>
                    <strong>${escapeHtml(type.label)}</strong>
                  </button>
                `
              )
              .join("")}
          </div>
          <div class="selected-player-type-bonus">
            <strong>${selectedType.icon} ${escapeHtml(selectedType.label)}</strong>
            <span>${escapeHtml(getModeBonus(selectedTypeId, selectedType))}</span>
          </div>

          <h3 class="match-length-heading">Match length</h3>
          <div class="button-row lobby-duration-buttons" id="duration-buttons">
            ${MATCH_LENGTHS.map(
              (minutes) => `
                <button
                  class="pixel-button ${duration === minutes ? "selected" : ""}"
                  data-duration="${minutes}"
                  ${session.isHost ? "" : "disabled"}
                >
                  <span>${minutes} min</span>
                  <small>${minutes === 5 ? "Basic" : "Full"}</small>
                </button>
              `
            ).join("")}
          </div>
          <div class="selected-match-mode ${basicMode ? "basic-match-mode" : "full-match-mode"}">
            <strong>${basicMode ? "🌱 5-Minute Basic Farm" : "🚜 Full Farm"}</strong>
            <span>${escapeHtml(matchModeSummary)}</span>
          </div>

          <div class="button-row lobby-start-row">
            ${
              session.isHost
                ? '<button id="start-match" class="pixel-button">Start Match</button>'
                : '<button class="pixel-button" disabled>Waiting for host...</button>'
            }
          </div>

          <div id="lobby-status" class="status-box lobby-status-box">
            ${
              session.isHost
                ? "Every player can change profession. Choose Basic or Full Farm, then start."
                : "Choose your profession while the host prepares the match."
            }
          </div>
        </section>
      </div>
    `;

    for (const button of this.ui.querySelectorAll("[data-player-type]")) {
      button.addEventListener("click", () => {
        gameSocket.send({
          type: "setPlayerType",
          playerType: button.dataset.playerType
        });
      });
    }

    for (const button of this.ui.querySelectorAll("[data-duration]")) {
      button.addEventListener("click", () => {
        gameSocket.send({
          type: "setDuration",
          durationMinutes: Number(button.dataset.duration)
        });
      });
    }

    for (const button of this.ui.querySelectorAll("[data-remove-player]")) {
      button.addEventListener("click", () => {
        button.disabled = true;
        gameSocket.send({
          type: "removePlayer",
          playerId: button.dataset.removePlayer
        });
      });
    }

    this.ui.querySelector("#start-match")?.addEventListener("click", () => {
      gameSocket.send({ type: "startGame" });
    });
  }
}
