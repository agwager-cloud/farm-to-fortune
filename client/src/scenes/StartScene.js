import Phaser from "phaser";
import {
  CONNECTION_WAIT_MS,
  IS_LOCAL_DEVELOPMENT,
  SERVER_URL,
  SERVER_URL_CONFIGURED
} from "../config.js";
import { escapeHtml, mountUi, removeUi } from "../game/dom.js";
import { gameSocket } from "../net/GameSocket.js";
import { session } from "../state.js";
import { attachSceneAudio, removeSceneAudioUi } from "../game/audio.js";
import { forceKeyboardLayoutReset } from "../viewport.js";

export class StartScene extends Phaser.Scene {
  constructor() {
    super("StartScene");
  }

  create() {
    const startNotice = String(session.startNotice || "");
    session.reset();
    session.startNotice = "";
    document.body.classList.add("start-scene-active");
    forceKeyboardLayoutReset();
    this.add.image(640, 360, "start-background").setDisplaySize(1280, 720);
    this.soundToggle = attachSceneAudio(this);

    this.ui = mountUi(
      "game-panel start-panel",
      `
        <div class="start-header">
          <h2>Plant. Gather. Cook. Sell.</h2>
          <p class="subtitle">Host a classroom match or join using a five-digit room code.</p>
        </div>

        <div class="start-landscape-grid">
          <section class="start-side-card start-tutorial-panel">
            <div class="start-panel-label">New player?</div>
            <p class="start-side-copy">Learn the five-minute Basic Farm in a guided offline practice: carrots, tomatoes, four recipes and Level I upgrades.</p>
            <button id="tutorial-button" class="pixel-button tutorial-button">Play 5-Minute Tutorial</button>
            <p class="late-join-note">Late joining is allowed. Enter the room code shown at the top of the host's farm screen.</p>
            <div id="connection-status" class="status-box status-box-compact">
              ${
                startNotice
                  ? `<span class="error-text">${escapeHtml(startNotice)}</span>`
                  : IS_LOCAL_DEVELOPMENT
                    ? `Local server: ${SERVER_URL}`
                    : SERVER_URL_CONFIGURED
                      ? "Online multiplayer uses a free Render server. The first connection may take up to 60 seconds while it wakes."
                      : "Online server not configured. Build the itch.io client with your Render WebSocket URL."
              }
            </div>
          </section>

          <section class="start-side-card start-form-panel">
            <div class="field compact-field">
              <label for="player-name">Player name</label>
              <input id="player-name" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="next" placeholder="Enter your name" />
            </div>

            <div class="field compact-field">
              <label for="room-code">Room code</label>
              <input id="room-code" maxlength="5" inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder="12345" />
            </div>

            <div class="button-row compact-start-row start-action-row">
              <button id="host-button" class="pixel-button">Host Game</button>
              <button id="join-button" class="pixel-button secondary">Join Game</button>
            </div>
          </section>
        </div>
      `
    );

    const nameInput = this.ui.querySelector("#player-name");
    const codeInput = this.ui.querySelector("#room-code");
    const hostButton = this.ui.querySelector("#host-button");
    const joinButton = this.ui.querySelector("#join-button");
    const tutorialButton = this.ui.querySelector("#tutorial-button");
    const status = this.ui.querySelector("#connection-status");

    nameInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      codeInput.focus();
    });

    codeInput.addEventListener("input", () => {
      codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 5);
    });

    codeInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      codeInput.blur();
    });

    const dismissKeyboard = () => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      forceKeyboardLayoutReset();
    };

    const restoreAfterInputBlur = () => {
      window.setTimeout(() => {
        if (!this.ui?.contains(document.activeElement)) {
          forceKeyboardLayoutReset();
        }
      }, 40);
    };

    nameInput.addEventListener("blur", restoreAfterInputBlur);
    codeInput.addEventListener("blur", restoreAfterInputBlur);

    this.ui.addEventListener("pointerdown", (event) => {
      if (!event.target.closest("input")) dismissKeyboard();
    });
    this.input.on("pointerdown", dismissKeyboard);

    let previousVisualHeight = Math.round(
      window.visualViewport?.height || window.innerHeight
    );
    const handleVisualViewportResize = () => {
      const nextHeight = Math.round(
        window.visualViewport?.height || window.innerHeight
      );
      // Some iOS versions leave the input focused after the keyboard is
      // dismissed. A large viewport-height recovery means the keyboard has
      // closed, so blur the stale focus and restore the full login layout.
      if (
        nextHeight > previousVisualHeight + 80 &&
        (document.activeElement === nameInput || document.activeElement === codeInput)
      ) {
        document.activeElement.blur();
        forceKeyboardLayoutReset();
      }
      previousVisualHeight = nextHeight;
    };
    window.visualViewport?.addEventListener("resize", handleVisualViewportResize, {
      passive: true
    });

    const setBusy = (busy, action = "") => {
      hostButton.disabled = busy || !SERVER_URL_CONFIGURED;
      joinButton.disabled = busy || !SERVER_URL_CONFIGURED;
      tutorialButton.disabled = busy;
      nameInput.disabled = busy;
      codeInput.disabled = busy;
      this.ui.classList.toggle("server-connecting", busy);
      this.ui.setAttribute("aria-busy", String(busy));
      hostButton.textContent = busy && action === "host" ? "Connecting…" : "Host Game";
      joinButton.textContent = busy && action === "join" ? "Connecting…" : "Join Game";
    };

    setBusy(false);

    const validateName = () => {
      const name = nameInput.value.trim();
      if (name.length < 1) {
        status.innerHTML = '<span class="error-text">Enter a player name.</span>';
        return null;
      }
      return name;
    };

    const connectAndSend = async (payload, action) => {
      if (!SERVER_URL_CONFIGURED) {
        status.innerHTML =
          '<span class="error-text">Online server is not configured. Run the itch build script with your Render URL.</span>';
        return;
      }

      setBusy(true, action);
      try {
        await gameSocket.connectWithRetry(SERVER_URL, CONNECTION_WAIT_MS);
        gameSocket.send(payload);
      } catch (error) {
        status.innerHTML = `<span class="error-text">${error.message}</span>`;
        setBusy(false);
      }
    };

    tutorialButton.addEventListener("click", () => {
      dismissKeyboard();
      this.scene.start("FarmScene", { tutorial: true });
    });

    hostButton.addEventListener("click", () => {
      const name = validateName();
      if (!name) return;
      dismissKeyboard();
      connectAndSend({ type: "createRoom", name }, "host");
    });

    joinButton.addEventListener("click", () => {
      const name = validateName();
      const roomCode = codeInput.value.trim();
      if (!name) return;
      if (!/^\d{5}$/.test(roomCode)) {
        status.innerHTML = '<span class="error-text">Enter the five-digit room code.</span>';
        return;
      }
      dismissKeyboard();
      connectAndSend({ type: "joinRoom", name, roomCode }, "join");
    });

    this.unsubscribers = [
      gameSocket.on("connectionStatus", (message) => {
        status.textContent = message.message;
      }),
      gameSocket.on("roomJoined", (message) => {
        session.setJoined(message);

        if (message.room?.phase === "game" && message.snapshot) {
          session.latestSnapshot = message.snapshot;
          this.scene.start("FarmScene", { snapshot: message.snapshot });
          return;
        }

        this.scene.start("LobbyScene", { room: message.room });
      }),
      gameSocket.on("serverError", (message) => {
        status.innerHTML = `<span class="error-text">${message.message}</span>`;
        setBusy(false);
      }),
      gameSocket.on("disconnected", (message) => {
        status.innerHTML = `<span class="error-text">${message.message}</span>`;
        setBusy(false);
      })
    ];

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.visualViewport?.removeEventListener(
        "resize",
        handleVisualViewportResize
      );
      document.body.classList.remove("start-scene-active");
      forceKeyboardLayoutReset();
      removeUi(this.ui);
      removeSceneAudioUi();
      for (const unsubscribe of this.unsubscribers) unsubscribe();
    });
  }
}
