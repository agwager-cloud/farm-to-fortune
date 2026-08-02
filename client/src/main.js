import Phaser from "phaser";
import "./styles.css";
import { GAME_HEIGHT, GAME_WIDTH } from "./config.js";
import { BootScene } from "./scenes/BootScene.js";
import { StartScene } from "./scenes/StartScene.js";
import { LobbyScene } from "./scenes/LobbyScene.js";
import { FarmScene } from "./scenes/FarmScene.js";
import { ResultsScene } from "./scenes/ResultsScene.js";
import { startViewportSync } from "./viewport.js";

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game-container",
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: "#173326",
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  dom: {
    createContainer: true
  },
  scene: [BootScene, StartScene, LobbyScene, FarmScene, ResultsScene]
});


startViewportSync(() => {
  game.scale?.refresh();
});
