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
    autoCenter: Phaser.Scale.CENTER_BOTH,
    fullscreenTarget: "game-shell"
  },
  dom: {
    createContainer: true
  },
  scene: [BootScene, StartScene, LobbyScene, FarmScene, ResultsScene]
});

function installGameplayTouchGuard() {
  const isLocked = () =>
    document.body.classList.contains("gameplay-touch-lock");

  const preventGesture = (event) => {
    if (!isLocked()) return;
    event.preventDefault();
  };

  const preventGameplayTouchMove = (event) => {
    if (!isLocked()) return;
    // Cancelling the native touch stream stops Safari from interpreting a
    // joystick finger plus an action-button finger as pinch, pan or zoom.
    event.preventDefault();
  };

  const preventSecondTouchGesture = (event) => {
    if (!isLocked() || event.touches.length < 2) return;
    // Pointer events have already reached the joystick/action controls. This
    // only cancels Safari's competing page gesture for the same touches.
    event.preventDefault();
  };

  const restoreLockedViewport = () => {
    if (!isLocked()) return;
    const viewportMeta = document.querySelector('meta[name="viewport"]');
    if (viewportMeta) {
      viewportMeta.setAttribute(
        "content",
        "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-visual"
      );
    }
    window.scrollTo(0, 0);
  };

  for (const eventName of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(eventName, preventGesture, {
      passive: false,
      capture: true
    });
  }

  document.addEventListener("touchstart", preventSecondTouchGesture, {
    passive: false,
    capture: true
  });
  document.addEventListener("touchmove", preventGameplayTouchMove, {
    passive: false,
    capture: true
  });
  document.addEventListener("dblclick", preventGesture, {
    passive: false,
    capture: true
  });
  document.addEventListener("contextmenu", preventGesture, {
    passive: false,
    capture: true
  });
  document.addEventListener("touchend", restoreLockedViewport, {
    passive: true,
    capture: true
  });
  window.visualViewport?.addEventListener("resize", restoreLockedViewport, {
    passive: true
  });
}

installGameplayTouchGuard();

startViewportSync(() => {
  game.scale?.refresh();
});
