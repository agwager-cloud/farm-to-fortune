class GameSocket {
  constructor() {
    this.socket = null;
    this.listeners = new Map();
    this.connectPromise = null;
    this.keepAliveTimer = null;
  }

  on(type, handler) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type).add(handler);
    return () => this.off(type, handler);
  }

  off(type, handler) {
    this.listeners.get(type)?.delete(handler);
  }

  emit(type, payload) {
    for (const handler of this.listeners.get(type) || []) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`Socket listener failed for ${type}`, error);
      }
    }
  }

  isOpen() {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  async connectWithRetry(url, maxWaitMs = 0) {
    if (this.isOpen()) return;
    if (this.connectPromise) return this.connectPromise;

    if (typeof url !== "string" || !/^wss?:\/\//i.test(url)) {
      throw new Error(
        "The online server address is not configured. Rebuild the itch.io client with the Render WebSocket URL."
      );
    }

    this.connectPromise = this.#connectLoop(url, maxWaitMs).finally(() => {
      this.connectPromise = null;
    });

    return this.connectPromise;
  }

  async #connectLoop(url, maxWaitMs) {
    const startedAt = Date.now();
    const hasDeadline = Number(maxWaitMs) > 0;
    const deadline = hasDeadline ? startedAt + Number(maxWaitMs) : Number.POSITIVE_INFINITY;
    let attempt = 0;

    while (Date.now() < deadline) {
      attempt += 1;
      const elapsedMs = Date.now() - startedAt;
      const elapsedSeconds = Math.floor(elapsedMs / 1000);
      let message;

      if (attempt === 1) {
        message =
          "Connecting to the free game server. It may take up to 60 seconds to wake...";
      } else if (elapsedSeconds < 60) {
        message = `Free server is waking (${elapsedSeconds}s). Retrying automatically...`;
      } else {
        message = `Still connecting (${elapsedSeconds}s). Please keep this page open; retries will continue automatically.`;
      }

      this.emit("connectionStatus", {
        state: "connecting",
        attempt,
        elapsedMs,
        message
      });

      try {
        await this.#connectOnce(url);
        this.emit("connectionStatus", {
          state: "connected",
          attempt,
          elapsedMs: Date.now() - startedAt,
          message: "Connected to the game server. Joining room..."
        });
        return;
      } catch (error) {
        if (Date.now() >= deadline) break;
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
    }

    const seconds = Math.max(1, Math.round(Number(maxWaitMs) / 1000));
    const error = new Error(
      `Could not connect to the local game server within ${seconds} seconds. Make sure the server terminal is running.`
    );
    this.emit("connectionStatus", {
      state: "failed",
      message: error.message
    });
    throw error;
  }

  #connectOnce(url) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      let settled = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          socket.close();
          reject(new Error("Connection attempt timed out."));
        }
      }, 9000);

      socket.addEventListener("open", () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        this.socket = socket;
        this.#attachSocket(socket);
        resolve();
      });

      socket.addEventListener("error", () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        reject(new Error("WebSocket connection failed."));
      });

      socket.addEventListener("close", () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        reject(new Error("WebSocket closed before connecting."));
      });
    });
  }

  #attachSocket(socket) {
    socket.addEventListener("message", (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message?.snapshot) {
          message.snapshot.receivedAt = Date.now();
        }
        if (message && typeof message.type === "string") {
          this.emit(message.type, message);
          this.emit("message", message);
        }
      } catch (error) {
        console.warn("Ignored invalid server message.", error);
      }
    });

    socket.addEventListener("close", () => {
      if (this.socket === socket) {
        this.socket = null;
      }
      window.clearInterval(this.keepAliveTimer);
      this.emit("disconnected", {
        message: "Connection to the server was lost."
      });
    });

    this.keepAliveTimer = window.setInterval(() => {
      if (this.isOpen()) {
        this.send({ type: "clientPing", at: Date.now() });
      }
    }, 25_000);
  }

  send(payload) {
    if (!this.isOpen()) {
      this.emit("clientError", {
        message: "The game is not connected to the server."
      });
      return false;
    }

    this.socket.send(JSON.stringify(payload));
    return true;
  }

  close() {
    window.clearInterval(this.keepAliveTimer);
    this.socket?.close();
    this.socket = null;
  }
}

export const gameSocket = new GameSocket();
