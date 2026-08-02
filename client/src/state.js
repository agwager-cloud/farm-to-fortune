export const session = {
  playerId: "",
  playerName: "",
  roomCode: "",
  isHost: false,
  latestRoom: null,
  latestSnapshot: null,
  startNotice: "",

  setJoined(message) {
    this.playerId = message.playerId;
    this.playerName = message.playerName;
    this.roomCode = message.roomCode;
    this.isHost = message.isHost;
    this.latestRoom = message.room;
  },

  reset() {
    this.playerId = "";
    this.playerName = "";
    this.roomCode = "";
    this.isHost = false;
    this.latestRoom = null;
    this.latestSnapshot = null;
  }
};
