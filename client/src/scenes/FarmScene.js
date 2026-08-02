import Phaser from "phaser";
import {
  CUSTOMER_TYPES,
  DEFAULT_PLAYER_TYPE,
  PLAYER_TYPES,
  REPUTATION_LEVELS,
  UPGRADE_CATALOG
} from "../config.js";
import {
  APPLE_TREES,
  BUILD_PADS,
  BUSHES,
  distanceTo,
  FISHING_SPOTS,
  isInsideLake,
  LAKE,
  PLOTS,
  STATIONS,
  WORLD
} from "../game/world.js";
import {
  escapeHtml,
  formatMoney,
  formatTime,
  mountUi,
  removeUi
} from "../game/dom.js";
import { gameSocket } from "../net/GameSocket.js";
import { session } from "../state.js";
import { TutorialModel, TUTORIAL_STEPS } from "../game/tutorial.js";
import {
  attachSceneAudio,
  playEffect,
  playPriorityEffect,
  removeSceneAudioUi,
  startLoopEffect,
  stopAllEffects,
  stopEffect
} from "../game/audio.js";

const CROP_GROWTH = {
  carrot: 12_000,
  tomato: 18_000,
  wheat: 10_000,
  potato: 16_000,
  strawberry: 22_000
};

const CROPS = {
  carrot: { label: "Carrot", icon: "🥕", seedCost: 10, seedPack: 3 },
  tomato: { label: "Tomato", icon: "🍅", seedCost: 10, seedPack: 3 },
  wheat: { label: "Wheat", icon: "🌾", seedCost: 9, seedPack: 4 },
  potato: { label: "Potato", icon: "🥔", seedCost: 12, seedPack: 3 },
  strawberry: { label: "Strawberry", icon: "🍓", seedCost: 14, seedPack: 3 }
};

const RECIPES = {
  veggieSoup: {
    label: "Veggie Soup",
    shortLabel: "Soup",
    icon: "🥣",
    ingredients: { carrot: 2, tomato: 1 },
    durationMs: 8_000,
    tutorialDurationMs: 5_000
  },
  berryJam: {
    label: "Berry Jam",
    shortLabel: "Jam",
    icon: "🫙",
    ingredients: { berry: 3 },
    durationMs: 10_000,
    tutorialDurationMs: 5_000
  },
  grilledFish: {
    label: "Grilled Fish",
    shortLabel: "Grill Fish",
    icon: "🍽️",
    ingredients: { fish: 2, tomato: 1 },
    durationMs: 12_000,
    tutorialDurationMs: 6_000
  },
  seafoodStew: {
    label: "Seafood Stew",
    shortLabel: "Sea Stew",
    icon: "🥘",
    ingredients: { fish: 1, shrimp: 1, carrot: 1 },
    durationMs: 14_000,
    tutorialDurationMs: 7_000
  },
  bread: {
    label: "Bread",
    shortLabel: "Bread",
    icon: "🍞",
    ingredients: { wheat: 2 },
    durationMs: 6_000,
    tutorialDurationMs: 4_000
  },
  chips: {
    label: "Chips",
    shortLabel: "Chips",
    icon: "🍟",
    ingredients: { potato: 2 },
    durationMs: 7_000,
    tutorialDurationMs: 4_500
  },
  applePie: {
    label: "Apple Pie",
    shortLabel: "Apple Pie",
    icon: "🥧",
    ingredients: { apple: 2, wheat: 2 },
    durationMs: 13_000,
    tutorialDurationMs: 7_000
  },
  fishPie: {
    label: "Fish Pie",
    shortLabel: "Fish Pie",
    icon: "🥧",
    ingredients: { fish: 1, potato: 1, wheat: 1 },
    durationMs: 12_000,
    tutorialDurationMs: 6_500
  },
  strawberryJam: {
    label: "Strawberry Jam",
    shortLabel: "Straw Jam",
    icon: "🍓",
    ingredients: { strawberry: 2, berry: 1 },
    durationMs: 11_000,
    tutorialDurationMs: 6_000
  }
};

const BASIC_CROP_IDS = new Set(["carrot", "tomato"]);
const BASIC_RECIPE_IDS = new Set([
  "veggieSoup",
  "berryJam",
  "grilledFish",
  "seafoodStew"
]);

const INGREDIENT_META = {
  carrot: { label: "Carrot", icon: "🥕" },
  tomato: { label: "Tomato", icon: "🍅" },
  wheat: { label: "Wheat", icon: "🌾" },
  potato: { label: "Potato", icon: "🥔" },
  strawberry: { label: "Strawberry", icon: "🍓" },
  berry: { label: "Berry", icon: "🫐" },
  apple: { label: "Apple", icon: "🍎" },
  fish: { label: "Fish", icon: "🐟" },
  shrimp: { label: "Shrimp", icon: "🦐" }
};

export class FarmScene extends Phaser.Scene {
  constructor() {
    super("FarmScene");
  }

  init(data) {
    this.previousSnapshot = null;
    this.isTutorial = Boolean(data.tutorial);
    this.tutorialModel = this.isTutorial ? new TutorialModel("Tutorial Player") : null;
    this.snapshot = this.isTutorial
      ? this.tutorialModel.snapshot()
      : data.snapshot || session.latestSnapshot;
    this.selectedCrop = "carrot";
    this.selectedRecipe = "veggieSoup";
    this.batchCount = 1;
    this.tapTarget = null;
    this.touchVector = { x: 0, y: 0 };
    this.joystickPointerId = null;
    this.joystickElement = null;
    this.joystickKnob = null;
    this.hudMessage = this.isTutorial
      ? "Follow the guided steps. No server connection is required."
      : "";
    this.guideOpen = false;
    this.fishingGame = null;
    this.catchAnimationTimer = null;
    this.deliveryAnimationTimer = null;
    this.recipeTooltipId = null;
    this.recipeTooltipPinned = false;
    this.recipeTooltipTouchMode = false;
    this.recipeTooltipHideTimer = null;
    this.localFishingPenaltyUntil = 0;
    this.managePlayersOpen = false;
    this.hudRefreshPending = false;
  }

  isBasicMode() {
    return (
      this.isTutorial ||
      Boolean(this.snapshot?.basicMode) ||
      Number(this.snapshot?.durationMinutes || 0) === 5
    );
  }

  getAvailableCropEntries() {
    return Object.entries(CROPS).filter(
      ([id]) => !this.isBasicMode() || BASIC_CROP_IDS.has(id)
    );
  }

  getAvailableRecipeEntries() {
    return Object.entries(RECIPES).filter(
      ([id]) => !this.isBasicMode() || BASIC_RECIPE_IDS.has(id)
    );
  }

  create() {
    // Lock Safari's page-level touch gestures only while the farm is active.
    // The virtual joystick and action button still receive independent pointer
    // events, but two simultaneous touches cannot become a browser pinch/pan.
    document.documentElement.classList.add("gameplay-touch-lock");
    document.body.classList.add("gameplay-touch-lock");

    this.soundToggle = attachSceneAudio(this);
    this.drawWorld();

    this.playerShadow = this.add.ellipse(505, 355, 38, 14, 0x17271a, 0.42).setDepth(9);
    this.player = this.add
      .sprite(505, 326, "player-walk", 0)
      .setDepth(10)
      .setScale(1.12);
    this.player.setData("speed", 185);

    this.cursors = this.input.keyboard.createCursorKeys();
    this.keys = this.input.keyboard.addKeys("W,A,S,D,E,SPACE");

    this.input.on("pointerdown", (pointer) => {
      document.activeElement?.blur?.();
      if (this.recipeTooltipPinned) {
        this.hideRecipeTooltip();
      }
      if (pointer.x < WORLD.left + WORLD.width && pointer.y > WORLD.top) {
        this.tapTarget = { x: pointer.x, y: pointer.y };
      }
    });

    const basicMode = this.isBasicMode();
    const guideStepsHtml = basicMode
      ? `
          <li><strong>Plant:</strong> choose Carrot or Tomato, move beside empty soil, then press the matching <strong>PLANT</strong> button.</li>
          <li><strong>Gather:</strong> harvest crops, forage berries or <strong>FISH</strong> at the dock. Apple trees are decorative in Basic Farm mode.</li>
          <li><strong>Cook:</strong> hover or tap any recipe to inspect ingredients and cooking time, then make Soup, Jam, Grilled Fish or Seafood Stew in 1×, 2× or 3× batches.</li>
          <li><strong>Sell:</strong> complete Tourist, Local Family, Food Critic and School Canteen orders at the market.</li>
          <li><strong>Reputation:</strong> complete 3, 5 and 8 total orders to unlock permanent payout bonuses. Expired orders never reduce reputation.</li>
          <li><strong>Reinvest:</strong> buy carrot or tomato seeds and one Level I upgrade in each category.</li>
          <li><strong>Farm events:</strong> production events and global selling deals still affect every player.</li>
        `
      : `
          <li><strong>Plant:</strong> select one of the five crops, move beside empty soil, then press the matching <strong>PLANT</strong> button.</li>
          <li><strong>Gather:</strong> harvest ripe crops, forage berries beside bushes, collect apples from fruiting orchard trees, or <strong>FISH</strong> at the dock.</li>
          <li><strong>Cook:</strong> hover or tap a recipe to inspect what you have and still need. Kitchen Level II unlocks a second simultaneous cooking job.</li>
          <li><strong>Sell:</strong> Tourist, Local Family, Food Critic and School Canteen orders have different quantities, timers and payouts.</li>
          <li><strong>Reputation:</strong> complete 3, 5 and 8 total orders to unlock permanent payout bonuses. Expired orders never reduce reputation.</li>
          <li><strong>Reinvest:</strong> buy seeds and three tiers of upgrades. Expenses reduce final profit.</li>
          <li><strong>Farm events:</strong> watch the production-event banner. Most events help every farm.</li>
        `;
    const guideUpgradeHtml = basicMode
      ? `
          <strong>Basic 5-minute rules:</strong> Carrot and Tomato only; four original recipes; Level I upgrades only; no apple harvesting.<br />
          <strong>Player type:</strong> your lobby profession and reputation bonuses still apply.
        `
      : `
          <strong>Sprinkler tiers:</strong> +1, +2, then +3 crops per harvest.<br />
          <strong>Kitchen tiers:</strong> faster cooking and longer orders; Level II unlocks the second stove; Level III adds a bonus dish on 3× batches.<br />
          <strong>Rod tiers:</strong> wider targets, a saved miss, then a slower marker.<br />
          <strong>Player type:</strong> your lobby profession adds one small specialist bonus.
        `;

    this.hud = mountUi("farm-hud", "");
    this.controls = mountUi(
      "farm-controls",
      `
        <button id="guide-button" class="pixel-button guide-button">HOW TO PLAY</button>
        ${
          this.isTutorial
            ? ""
            : '<button id="manage-players-button" class="pixel-button manage-players-button" type="button" hidden>MANAGE PLAYERS</button>'
        }

        <section id="guide-overlay" class="hud-panel guide-overlay" hidden>
          <button id="close-guide-button" class="guide-close-button" aria-label="Close instructions">×</button>
          <div class="panel-heading">How to play</div>
          <ol>${guideStepsHtml}</ol>
          <div class="guide-upgrades">${guideUpgradeHtml}</div>
        </section>

        ${
          this.isTutorial
            ? ""
            : `
              <section id="manage-players-overlay" class="hud-panel manage-players-overlay" hidden>
                <button id="close-manage-players-button" class="guide-close-button" type="button" aria-label="Close player management">×</button>
                <div class="panel-heading">Manage Players</div>
                <p class="manage-players-note">Remove inappropriate or disconnected names. Removed players must choose a different name before rejoining this room.</p>
                <div id="manage-players-list" class="manage-players-list"></div>
              </section>
            `
        }

        ${
          this.isTutorial
            ? `
              <section id="tutorial-overlay" class="hud-panel tutorial-overlay" aria-live="polite">
                <div class="tutorial-kicker">5-MINUTE TUTORIAL</div>
                <div id="tutorial-step-title" class="panel-heading"></div>
                <div id="tutorial-step-text" class="tutorial-step-text"></div>
                <div class="tutorial-progress"><span id="tutorial-progress-fill"></span></div>
                <button id="tutorial-exit-button" class="pixel-button secondary tutorial-exit-button">Return to Main Menu</button>
              </section>
            `
            : ""
        }

        <section id="fishing-overlay" class="fishing-overlay" hidden aria-live="polite">
          <div class="fishing-card">
            <div class="fishing-water-rays" aria-hidden="true"></div>
            <div class="fishing-kicker">FISH ON THE LINE!</div>
            <div id="fishing-catch-title" class="fishing-title">Quick Catch</div>
            <div id="fishing-catch-preview" class="fishing-catch-preview"></div>
            <p class="fishing-instructions">Press <strong>REEL!</strong> while the moving marker is inside the golden zone. Each accurate reel fills one hook circle. A miss loses the catch unless a Strong Line upgrade saves it.</p>
            ${
              this.isTutorial
                ? `
                  <section class="tutorial-fishing-help">
                    <div class="tutorial-fishing-help-title">HOW TO FISH</div>
                    <div class="tutorial-fishing-help-grid">
                      <span><strong>1.</strong> Watch the moving marker.</span>
                      <span><strong>2.</strong> Tap REEL inside gold.</span>
                      <span><strong>3.</strong> Fill every hook circle.</span>
                      <span><strong>4.</strong> A miss locks fishing until the timer ends; bigger catches are harder.</span>
                    </div>
                  </section>
                `
                : ""
            }
            <div class="fishing-meter" aria-label="Fishing timing meter">
              <div id="fishing-target-zone" class="fishing-target-zone"></div>
              <div id="fishing-marker" class="fishing-marker"><span>🎣</span></div>
            </div>
            <div class="fishing-feedback-row">
              <div id="fishing-hit-dots" class="fishing-hit-dots"></div>
              <div id="fishing-timer-text" class="fishing-timer-text">8.0s</div>
            </div>
            <div class="fishing-time-track"><span id="fishing-time-fill"></span></div>
            <button id="reel-button" class="pixel-button reel-button">REEL!</button>
            <div id="fishing-feedback" class="fishing-feedback">Watch the marker...</div>
          </div>
        </section>

        <section id="catch-celebration" class="catch-celebration" hidden aria-live="assertive">
          <div class="catch-sunburst" aria-hidden="true"></div>
          <div class="catch-bubbles" aria-hidden="true">
            <span>●</span><span>●</span><span>●</span><span>●</span><span>●</span><span>●</span>
          </div>
          <div class="catch-card">
            <div class="catch-kicker">AMAZING CATCH!</div>
            <div id="catch-icons" class="catch-icons"></div>
            <div id="catch-title" class="catch-title"></div>
            <div id="catch-details" class="catch-details"></div>
          </div>
        </section>

        <section id="delivery-celebration" class="delivery-celebration" hidden aria-live="assertive">
          <div class="delivery-card">
            <div class="delivery-kicker">MARKET DELIVERY!</div>
            <div id="delivery-title" class="delivery-title"></div>
            <div id="delivery-list" class="delivery-list"></div>
            <div id="delivery-total" class="delivery-total"></div>
          </div>
        </section>

        <div id="movement-joystick" class="movement-joystick" aria-label="Movement joystick">
          <div class="joystick-ring" aria-hidden="true"></div>
          <div id="joystick-knob" class="joystick-knob" aria-hidden="true"></div>
          <span class="joystick-label" aria-hidden="true">MOVE</span>
        </div>
        <div class="action-overlay">
          <button id="interact-button" class="pixel-button interact-button" disabled>MOVE CLOSER</button>
        </div>
      `
    );

    for (const selector of ["#fishing-overlay", "#catch-celebration", "#delivery-celebration"]) {
      const overlay = this.controls.querySelector(selector);
      if (!overlay) continue;
      overlay.hidden = true;
      overlay.classList.remove(
        "fishing-failed",
        "fishing-success",
        "fishing-hit",
        "catch-show",
        "delivery-show"
      );
    }

    this.attachHudEvents();
    this.attachControlEvents();
    this.syncHostManagementControls();

    this.unsubscribers = this.isTutorial
      ? []
      : [
          gameSocket.on("playerSnapshot", (message) => {
            const previousSnapshot = this.snapshot;
            this.snapshot = message.snapshot;
            session.latestSnapshot = message.snapshot;
            this.updateWorldFromSnapshot();
            this.playSnapshotDiffSounds(previousSnapshot, this.snapshot);
            if (this.fishingGame) this.hudRefreshPending = true;
            else this.renderHud();
          }),
          gameSocket.on("roomState", (message) => {
            session.latestRoom = message.room;
            session.isHost = Boolean(
              message.room.players.find((player) => player.id === session.playerId)?.isHost
            );
            this.syncHostManagementControls();
            if (this.managePlayersOpen) this.renderManagePlayersList();
          }),
          gameSocket.on("actionRejected", (message) => {
            this.hudMessage = message.message;
            this.renderHud();
          }),
          gameSocket.on("actionNotice", (message) => {
            this.hudMessage = message.message;
            this.renderHud();
          }),
          gameSocket.on("orderDelivery", (message) => {
            this.showDeliveryCelebration(message.deliveries || [], message.grandTotal || 0);
          }),
          gameSocket.on("fishingChallenge", (message) => {
            this.startFishingMinigame(message.challenge);
          }),
          gameSocket.on("fishingResult", (message) => {
            if (message.success) {
              this.localFishingPenaltyUntil = 0;
              this.hudMessage = "Amazing catch! The seafood has been added to your inventory.";
              this.showCatchAnimation(message);
            } else {
              this.localFishingPenaltyUntil = Math.max(
                this.localFishingPenaltyUntil,
                Number(message.penaltyUntil || 0)
              );
              this.hudMessage = "The fish got away. The penalty timer has finished; return to the dock for another cast.";
            }
            this.renderHud();
          }),
          gameSocket.on("playerRemoved", (message) => {
            session.startNotice = message.message;
            this.scene.start("StartScene");
          }),
          gameSocket.on("gameEnded", (message) => {
            this.scene.start("ResultsScene", { results: message });
          }),
          gameSocket.on("disconnected", () => {
            this.scene.start("StartScene");
          })
        ];

    this.updateWorldFromSnapshot();
    this.renderHud();
    this.renderTutorialOverlay();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.documentElement.classList.remove("gameplay-touch-lock");
      document.body.classList.remove("gameplay-touch-lock");
      this.clearRecipeTooltipAutoHide();
      this.stopTouchMovement();
      stopAllEffects();
      clearTimeout(this.catchAnimationTimer);
      window.removeEventListener("pointerup", this.stopTouchMovement);
      window.removeEventListener("pointercancel", this.stopTouchMovement);
      removeUi(this.hud);
      removeUi(this.controls);
      removeSceneAudioUi();
      for (const unsubscribe of this.unsubscribers) unsubscribe();
    });
  }

  drawWorld() {
    const worldCentreX = WORLD.left + WORLD.width / 2;
    const worldCentreY = WORLD.top + WORLD.height / 2;

    this.add
      .rectangle(worldCentreX + 7, worldCentreY + 9, WORLD.width, WORLD.height, 0x07180f, 0.32)
      .setDepth(-3);

    this.add
      .tileSprite(worldCentreX, worldCentreY, WORLD.width, WORLD.height, "grass")
      .setTint(0x95c96f)
      .setDepth(-2);

    // Soft alternating grass patches make the map feel less flat while keeping
    // the scene light enough for older phones and school iPads.
    const grassPatches = [
      [70, 115, 125, 82, 0x5f9b4b, 0.12],
      [470, 160, 180, 105, 0xd0e89a, 0.08],
      [840, 355, 130, 165, 0x4d8c43, 0.1],
      [470, 620, 220, 90, 0x4f8f46, 0.1],
      [170, 620, 210, 80, 0xc6e890, 0.07]
    ];
    for (const [x, y, width, height, colour, alpha] of grassPatches) {
      this.add.ellipse(x, y, width, height, colour, alpha).setDepth(-1);
    }

    // Central farm road with a darker edge and small cobblestone shoulders.
    this.add.rectangle(550, 335, 190, 522, 0x6c5a2e, 0.32).setDepth(0);
    this.add
      .tileSprite(550, 330, 170, 510, "path")
      .setAlpha(0.98)
      .setTint(0xeacb83)
      .setDepth(1);
    for (const y of [105, 180, 255, 405, 480, 555, 630]) {
      this.add.image(457, y, "cobble").setScale(0.72).setAlpha(0.82).setDepth(2);
      this.add.image(643, y + 17, "cobble").setScale(0.72).setAlpha(0.82).setDepth(2);
    }

    // Tilled crop garden frame.
    const gardenFrame = this.add.graphics().setDepth(1);
    gardenFrame.fillStyle(0x315d31, 0.55);
    gardenFrame.fillRoundedRect(105, 425, 292, 170, 18);
    gardenFrame.lineStyle(4, 0xd2ad61, 0.9);
    gardenFrame.strokeRoundedRect(105, 425, 292, 170, 18);

    for (const x of [128, 178, 228, 278, 328, 378]) {
      this.add.image(x, 423, "fence").setScale(0.82).setDepth(3);
    }
    for (const y of [455, 505, 555]) {
      this.add.image(102, y, "fence").setScale(0.82).setAngle(90).setDepth(3);
    }
    this.add.image(390, 435, "farm-sign").setScale(0.73).setDepth(4);

    // Cobblestone work areas make the kitchen and market feel like real stations.
    for (const [x, y, width, height] of [
      [730, 178, 176, 145],
      [740, 482, 182, 154]
    ]) {
      this.add
        .tileSprite(x, y, width, height, "cobble")
        .setAlpha(0.72)
        .setTint(0xd5c79a)
        .setDepth(1);
      this.add
        .rectangle(x, y, width, height, 0x4a3d24, 0)
        .setStrokeStyle(4, 0x7c6538, 0.72)
        .setDepth(2);
    }

    this.add
      .rectangle(worldCentreX, worldCentreY, WORLD.width, WORLD.height, 0xffffff, 0)
      .setStrokeStyle(7, 0x203f2d)
      .setDepth(30);

    const titleBoard = this.add.graphics().setDepth(5);
    titleBoard.fillStyle(0x173b2a, 0.94);
    titleBoard.fillRoundedRect(124, 82, 342, 58, 15);
    titleBoard.lineStyle(4, 0xf2d27a, 0.98);
    titleBoard.strokeRoundedRect(124, 82, 342, 58, 15);
    titleBoard.lineStyle(2, 0x86b36c, 0.7);
    titleBoard.strokeRoundedRect(130, 88, 330, 46, 11);
    this.add
      .text(295, 111, "YOUR PRIVATE FARM", {
        fontFamily: "Arial Black",
        fontSize: "27px",
        color: "#fff2ae",
        stroke: "#2a4a31",
        strokeThickness: 6
      })
      .setOrigin(0.5)
      .setDepth(6);

    this.drawLake();

    // The two edge trees are now a usable apple orchard. Their original edge
    // positions keep the central routes, lake, crop plots and touch controls clear.
    this.appleTreeSprites = new Map();
    for (const [index, tree] of APPLE_TREES.entries()) {
      const scale = index === 0 ? 1.6 : 1.38;
      this.add
        .ellipse(tree.x, tree.y + 36, 72, 22, 0x253c25, 0.32)
        .setDepth(2);
      const sprite = this.add
        .image(tree.x, tree.y, this.isBasicMode() ? "tree" : "apple-tree")
        .setScale(scale)
        .setDepth(3);
      this.appleTreeSprites.set(tree.id, sprite);
    }

    for (const [x, y, scale] of [
      [52, 405, 0.9],
      [410, 620, 0.85],
      [780, 630, 0.9],
      [680, 365, 0.78],
      [60, 170, 0.72]
    ]) {
      this.add.image(x, y, "flower-patch").setScale(scale).setDepth(2);
    }
    for (const [x, y, scale] of [
      [430, 380, 0.8],
      [895, 455, 0.82],
      [665, 630, 0.72]
    ]) {
      this.add.image(x, y, "rock").setScale(scale).setDepth(2);
    }
    this.add.image(420, 570, "hay-bale").setScale(0.9).setDepth(3);
    this.add.image(810, 548, "crate").setScale(1.0).setDepth(4);
    this.add.image(660, 350, "lamp").setScale(1.0).setDepth(4);
    this.add.image(895, 410, "lamp").setScale(1.0).setDepth(4);

    this.plotSprites = new Map();
    for (const plot of PLOTS) {
      this.add.ellipse(plot.x, plot.y + 19, 52, 18, 0x1e2f20, 0.28).setDepth(2);
      const soil = this.add.image(plot.x, plot.y, "soil").setScale(1.45).setDepth(3);
      const crop = this.add
        .sprite(plot.x, plot.y - 8, "carrot-crop", 0)
        .setScale(1.35)
        .setVisible(false)
        .setDepth(5);
      this.plotSprites.set(plot.id, { soil, crop });
    }

    this.bushSprites = new Map();
    for (const bush of BUSHES) {
      this.add.ellipse(bush.x, bush.y + 20, 54, 17, 0x263b24, 0.28).setDepth(2);
      const sprite = this.add.image(bush.x, bush.y, "bush").setScale(1.35).setDepth(3);
      this.bushSprites.set(bush.id, sprite);
    }

    this.add.ellipse(STATIONS.kitchen.x, STATIONS.kitchen.y + 38, 120, 35, 0x253222, 0.3).setDepth(3);
    this.add.image(STATIONS.kitchen.x, STATIONS.kitchen.y, "kitchen").setScale(2.0).setDepth(5);
    this.createKitchenJobDisplays();
    this.addStationLabel(STATIONS.kitchen.x, STATIONS.kitchen.y + 73, "KITCHEN");

    this.add.ellipse(STATIONS.market.x, STATIONS.market.y + 39, 125, 36, 0x253222, 0.3).setDepth(3);
    this.add.image(STATIONS.market.x, STATIONS.market.y, "market").setScale(2.0).setDepth(5);
    this.addStationLabel(STATIONS.market.x, STATIONS.market.y + 78, "MARKET");

    this.addKitchenSmoke();

    this.buildingSprites = new Map();
    for (const pad of BUILD_PADS) {
      this.add.ellipse(pad.x, pad.y + 17, 56, 18, 0x223322, 0.3).setDepth(2);
      this.add.image(pad.x, pad.y, "build-pad").setScale(1.25).setDepth(3);
      const tierSprites = [1, 2, 3].map((level) =>
        this.add
          .image(pad.x, pad.y - 8, `${pad.assetPrefix}-${level}`)
          .setScale(1.25)
          .setVisible(false)
          .setDepth(5)
      );
      this.buildingSprites.set(pad.id, tierSprites);
    }
  }

  createKitchenJobDisplays() {
    const positions = [
      { x: STATIONS.kitchen.x - 22, y: STATIONS.kitchen.y + 29 },
      { x: STATIONS.kitchen.x + 24, y: STATIONS.kitchen.y + 29 }
    ];
    this.kitchenJobDisplays = positions.map((position, index) => {
      const frame = this.add.graphics().setDepth(8);
      const icon = this.add
        .text(position.x, position.y - 5, index === 1 ? "🔒" : "", {
          fontFamily: '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", Arial, sans-serif',
          fontSize: "18px",
          color: "#fff4bf",
          stroke: "#3a2418",
          strokeThickness: 1
        })
        .setOrigin(0.5)
        .setResolution(3)
        .setDepth(9);
      const timer = this.add
        .text(position.x, position.y + 10, "", {
          fontFamily: '"Arial Black", Arial, sans-serif',
          fontSize: "9px",
          color: "#fff7ce",
          stroke: "#21150f",
          strokeThickness: 1
        })
        .setOrigin(0.5)
        .setResolution(3)
        .setDepth(10);
      return { ...position, frame, icon, timer, index };
    });
  }

  getCookingJobs(state = this.snapshot?.state) {
    return [state?.cooking || null, state?.cooking2 || null];
  }

  updateKitchenJobDisplays() {
    if (!this.kitchenJobDisplays?.length) return;
    const state = this.snapshot?.state;
    const jobs = this.getCookingJobs(state);
    const kitchenLevel = Math.max(0, Number(state?.buildings?.kitchen || 0));
    const secondStoveUnlocked = kitchenLevel >= 2 && !this.isBasicMode();
    const now = this.getServerNow();

    for (const display of this.kitchenJobDisplays) {
      const job = jobs[display.index];
      const unlocked = display.index === 0 || secondStoveUnlocked;
      display.frame.clear();

      // Darken the window slightly so the dish icon and timer stay crisp over
      // every kitchen graphic tier and on high-density phone/iPad screens.
      display.frame.fillStyle(unlocked ? 0x332116 : 0x251b16, unlocked ? 0.86 : 0.78);
      display.frame.fillRoundedRect(display.x - 20, display.y - 18, 40, 36, 3);
      display.frame.lineStyle(2, unlocked ? 0x8a5b31 : 0x493222, 0.95);
      display.frame.strokeRoundedRect(display.x - 20, display.y - 18, 40, 36, 3);

      if (!unlocked) {
        display.icon
          .setText("🔒")
          .setFontSize("16px")
          .setPosition(display.x, display.y - 5)
          .setAlpha(0.8);
        display.timer
          .setText("LV2")
          .setFontSize("8px")
          .setPosition(display.x, display.y + 10)
          .setAlpha(0.82);
        continue;
      }

      if (!job) {
        display.icon.setText("").setAlpha(1);
        display.timer
          .setText(display.index === 0 ? "READY" : "STOVE 2")
          .setFontSize(display.index === 0 ? "8px" : "7px")
          .setPosition(display.x, display.y + 5)
          .setAlpha(0.92);
        display.frame.lineStyle(1, 0xf6d88a, 0.62);
        display.frame.strokeRoundedRect(display.x - 18, display.y - 16, 36, 32, 2);
        continue;
      }

      const recipe = RECIPES[job.recipe];
      const remaining = Math.max(0, Number(job.readyAt || now) - now);
      const duration = Math.max(
        1,
        Number(job.durationMs || 0) ||
          Number(job.readyAt || now) - Number(job.startedAt || now)
      );
      const progress = Phaser.Math.Clamp(1 - remaining / duration, 0, 1);

      // A larger dish badge makes the active job recognisable at a glance.
      display.frame.fillStyle(0xffe6a5, 0.18);
      display.frame.fillCircle(display.x, display.y - 6, 10);
      display.icon
        .setText(recipe?.icon || "🍲")
        .setFontSize("18px")
        .setPosition(display.x, display.y - 6)
        .setAlpha(1);

      // The timer sits on a dedicated dark plate instead of directly over the
      // window texture, which removes the blurry/low-contrast appearance.
      display.frame.fillStyle(0x20150f, 0.94);
      display.frame.fillRoundedRect(display.x - 17, display.y + 4, 34, 11, 3);
      display.timer
        .setText(formatTime(remaining))
        .setFontSize("9px")
        .setPosition(display.x, display.y + 9.5)
        .setAlpha(1);

      display.frame.lineStyle(3, 0xffe68f, 1);
      display.frame.strokeRoundedRect(display.x - 21, display.y - 19, 42, 38, 4);
      display.frame.lineStyle(1, 0xfff2b2, 0.72);
      display.frame.strokeRoundedRect(display.x - 18, display.y - 16, 36, 32, 2);
      if (progress > 0) {
        display.frame.fillStyle(0xffd666, 1);
        display.frame.fillRoundedRect(
          display.x - 18,
          display.y + 14,
          Math.max(2, 36 * progress),
          3,
          1
        );
      }
    }
  }

  addStationLabel(x, y, label) {
    const width = label === "KITCHEN" ? 112 : 96;
    const board = this.add.graphics().setDepth(7);
    board.fillStyle(0x173b2a, 0.9);
    board.fillRoundedRect(x - width / 2, y - 15, width, 30, 8);
    board.lineStyle(2, 0xf0d47c, 0.9);
    board.strokeRoundedRect(x - width / 2, y - 15, width, 30, 8);
    this.add
      .text(x, y, label, {
        fontFamily: "Arial Black",
        fontSize: "16px",
        color: "#fff2ae",
        stroke: "#284f3a",
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setDepth(8);
  }

  addKitchenSmoke() {
    for (let index = 0; index < 3; index += 1) {
      const smoke = this.add
        .circle(STATIONS.kitchen.x - 25 + index * 6, STATIONS.kitchen.y - 58, 7 + index * 2, 0xf3f0df, 0.36)
        .setDepth(6);
      this.tweens.add({
        targets: smoke,
        y: smoke.y - 45 - index * 8,
        x: smoke.x + 9 + index * 4,
        alpha: 0,
        scale: 1.55,
        duration: 2200 + index * 420,
        delay: index * 650,
        repeat: -1
      });
    }
  }

  drawLake() {
    this.add
      .ellipse(LAKE.x + 7, LAKE.y + 13, LAKE.width + 34, LAKE.height + 31, 0x213a27, 0.38)
      .setDepth(1);
    this.add
      .ellipse(LAKE.x, LAKE.y + 4, LAKE.width + 24, LAKE.height + 23, 0x8c7541)
      .setDepth(1);
    this.add
      .ellipse(LAKE.x, LAKE.y, LAKE.width + 14, LAKE.height + 13, 0xf0d37a)
      .setDepth(1);
    this.add
      .ellipse(LAKE.x, LAKE.y, LAKE.width, LAKE.height, 0x3191b7)
      .setDepth(1);
    this.add
      .ellipse(LAKE.x - 20, LAKE.y - 13, LAKE.width - 36, LAKE.height - 30, 0x62c2d7, 0.82)
      .setDepth(1);
    this.add
      .ellipse(LAKE.x - 42, LAKE.y - 38, LAKE.width - 120, LAKE.height - 88, 0xa8e7e8, 0.24)
      .setDepth(2);

    for (const [x, y, scale] of [
      [173, 260, 0.7],
      [315, 318, 0.65],
      [235, 345, 0.6]
    ]) {
      this.add.image(x, y, "lily-pad").setScale(scale).setDepth(3);
    }
    for (const [x, y, scale] of [
      [101, 310, 0.9],
      [124, 218, 0.72],
      [364, 222, 0.78]
    ]) {
      this.add.image(x, y, "reeds").setScale(scale).setDepth(3);
    }

    for (const [x, y, width] of [
      [188, 292, 60],
      [292, 252, 46],
      [328, 338, 52]
    ]) {
      const ripple = this.add
        .ellipse(x, y, width, 10, 0xffffff, 0)
        .setStrokeStyle(3, 0xc8f4f0, 0.62)
        .setDepth(3);
      this.tweens.add({
        targets: ripple,
        scaleX: 1.35,
        scaleY: 1.35,
        alpha: { from: 0.72, to: 0 },
        duration: 1700 + width * 8,
        repeat: -1,
        delay: x * 3
      });
    }

    // Chunkier wooden dock with posts and highlights.
    this.add.rectangle(402, 286, 80, 42, 0x5f321b).setDepth(4);
    for (const x of [368, 386, 404, 422, 440]) {
      this.add.rectangle(x, 286, 15, 38, 0x9b5b2e).setDepth(4);
      this.add.rectangle(x - 5, 270, 10, 3, 0xd59a55).setDepth(5);
    }
    this.add.rectangle(365, 305, 8, 28, 0x4b2818).setDepth(3);
    this.add.rectangle(438, 305, 8, 28, 0x4b2818).setDepth(3);

    const lakeBoard = this.add.graphics().setDepth(6);
    lakeBoard.fillStyle(0x17485a, 0.92);
    lakeBoard.fillRoundedRect(LAKE.x - 83, LAKE.y - LAKE.height / 2 - 34, 166, 31, 8);
    lakeBoard.lineStyle(2, 0xd8f6ec, 0.9);
    lakeBoard.strokeRoundedRect(LAKE.x - 83, LAKE.y - LAKE.height / 2 - 34, 166, 31, 8);
    this.add
      .text(LAKE.x, LAKE.y - LAKE.height / 2 - 19, "FISHING LAKE", {
        fontFamily: "Arial Black",
        fontSize: "15px",
        color: "#e8fbff",
        stroke: "#245166",
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setDepth(7);
  }

  attachHudEvents() {
    const isTouchPointer = (event) =>
      event.pointerType === "touch" || event.pointerType === "pen";

    const showMouseTooltip = (recipeId) => {
      this.clearRecipeTooltipAutoHide();
      this.recipeTooltipTouchMode = false;
      this.recipeTooltipPinned = false;
      if (this.recipeTooltipId === recipeId) return;
      this.recipeTooltipId = recipeId;
      this.updateRecipeTooltipAnchor();
    };

    const hideMouseTooltip = () => {
      if (this.recipeTooltipPinned || !this.recipeTooltipId) return;
      this.recipeTooltipTouchMode = false;
      this.recipeTooltipId = null;
      this.updateRecipeTooltipAnchor();
    };

    this.hud.addEventListener("pointerover", (event) => {
      if (isTouchPointer(event)) return;
      const recipeButton = event.target.closest("button[data-recipe]");
      if (recipeButton) showMouseTooltip(recipeButton.dataset.recipe);
    });

    // Pointer movement is the reliable fallback after renderHud replaces the
    // hovered button element. It guarantees the tooltip closes as soon as the
    // mouse is no longer over a recipe, even after clicking/selecting it.
    this.hud.addEventListener("pointermove", (event) => {
      if (isTouchPointer(event) || this.recipeTooltipPinned) return;
      const recipeButton = event.target.closest("button[data-recipe]");
      if (recipeButton) {
        showMouseTooltip(recipeButton.dataset.recipe);
      } else {
        hideMouseTooltip();
      }
    });

    this.hud.addEventListener("pointerout", (event) => {
      if (isTouchPointer(event) || this.recipeTooltipPinned) return;
      const recipeButton = event.target.closest("button[data-recipe]");
      if (!recipeButton) return;
      if (event.relatedTarget && recipeButton.contains(event.relatedTarget)) return;
      const relatedRecipe = event.relatedTarget?.closest?.("button[data-recipe]");
      if (!relatedRecipe) hideMouseTooltip();
    });

    this.hud.addEventListener("pointerleave", (event) => {
      if (!isTouchPointer(event)) hideMouseTooltip();
    });

    this.hud.addEventListener("pointerdown", (event) => {
      const button = event.target.closest("button");
      if (!button) {
        this.hideRecipeTooltip();
        return;
      }
      if (button.disabled && !button.dataset.recipe) return;

      event.preventDefault();
      event.stopPropagation();
      button.blur();
      this.tapTarget = null;

      if (button.dataset.crop) {
        this.hideRecipeTooltip();
        this.selectedCrop = button.dataset.crop;
        this.renderHud();
        return;
      }

      if (button.dataset.recipe) {
        const touchInspection = isTouchPointer(event);
        this.selectedRecipe = button.dataset.recipe;
        this.recipeTooltipId = button.dataset.recipe;
        this.recipeTooltipPinned = touchInspection;
        this.recipeTooltipTouchMode = touchInspection;
        this.renderHud();
        if (touchInspection) this.scheduleRecipeTooltipAutoHide();
        return;
      }

      if (button.dataset.batch) {
        const touchInspection = isTouchPointer(event);
        this.batchCount = Number(button.dataset.batch);
        this.recipeTooltipId = this.selectedRecipe;
        this.recipeTooltipPinned = touchInspection;
        this.recipeTooltipTouchMode = touchInspection;
        this.renderHud();
        if (touchInspection) this.scheduleRecipeTooltipAutoHide();
        return;
      }

      this.hideRecipeTooltip();

      if (button.dataset.buySeeds) {
        this.sendGameAction({
          action: "buySeeds",
          crop: button.dataset.buySeeds
        });
        return;
      }

      if (button.dataset.building) {
        this.sendGameAction({
          action: "buyBuilding",
          building: button.dataset.building
        });
      }
    });
  }

  clearRecipeTooltipAutoHide() {
    if (!this.recipeTooltipHideTimer) return;
    window.clearTimeout(this.recipeTooltipHideTimer);
    this.recipeTooltipHideTimer = null;
  }

  scheduleRecipeTooltipAutoHide() {
    this.clearRecipeTooltipAutoHide();
    this.recipeTooltipHideTimer = window.setTimeout(() => {
      this.recipeTooltipHideTimer = null;
      this.recipeTooltipPinned = false;
      this.recipeTooltipTouchMode = false;
      this.recipeTooltipId = null;
      this.updateRecipeTooltipAnchor();
    }, 3_000);
  }

  hideRecipeTooltip() {
    this.clearRecipeTooltipAutoHide();
    this.recipeTooltipPinned = false;
    this.recipeTooltipTouchMode = false;
    this.recipeTooltipId = null;
    this.updateRecipeTooltipAnchor();
  }

  attachControlEvents() {
    this.stopTouchMovement = this.stopTouchMovement.bind(this);
    this.startJoystick = this.startJoystick.bind(this);
    this.moveJoystick = this.moveJoystick.bind(this);

    this.joystickElement = this.controls.querySelector("#movement-joystick");
    this.joystickKnob = this.controls.querySelector("#joystick-knob");

    if (this.joystickElement) {
      this.joystickElement.addEventListener("pointerdown", this.startJoystick);
      this.joystickElement.addEventListener("pointermove", this.moveJoystick);
      this.joystickElement.addEventListener("pointerup", this.stopTouchMovement);
      this.joystickElement.addEventListener("pointercancel", this.stopTouchMovement);
      this.joystickElement.addEventListener("lostpointercapture", this.stopTouchMovement);
    }

    this.controls.addEventListener("pointerdown", (event) => {
      const manageButton = event.target.closest("#manage-players-button");
      if (manageButton) {
        event.preventDefault();
        event.stopPropagation();
        manageButton.blur();
        this.setManagePlayersOpen(!this.managePlayersOpen);
        return;
      }

      const closeManageButton = event.target.closest("#close-manage-players-button");
      if (closeManageButton) {
        event.preventDefault();
        event.stopPropagation();
        this.setManagePlayersOpen(false);
        return;
      }

      const removePlayerButton = event.target.closest("[data-manage-remove-player]");
      if (removePlayerButton) {
        event.preventDefault();
        event.stopPropagation();
        removePlayerButton.disabled = true;
        gameSocket.send({
          type: "removePlayer",
          playerId: removePlayerButton.dataset.manageRemovePlayer
        });
        return;
      }

      const guideButton = event.target.closest("#guide-button");
      if (guideButton) {
        event.preventDefault();
        event.stopPropagation();
        guideButton.blur();
        this.setGuideOpen(!this.guideOpen);
        return;
      }

      const closeGuideButton = event.target.closest("#close-guide-button");
      if (closeGuideButton) {
        event.preventDefault();
        event.stopPropagation();
        this.setGuideOpen(false);
        return;
      }

      const tutorialExitButton = event.target.closest("#tutorial-exit-button");
      if (tutorialExitButton) {
        event.preventDefault();
        event.stopPropagation();
        this.scene.start("StartScene");
        return;
      }

      const reelButton = event.target.closest("#reel-button");
      if (reelButton) {
        event.preventDefault();
        event.stopPropagation();
        reelButton.blur();
        this.attemptFishingHit();
        return;
      }

      const interactButton = event.target.closest("#interact-button");
      if (interactButton) {
        event.preventDefault();
        event.stopPropagation();
        interactButton.blur();
        this.performInteraction();
      }
    });

    window.addEventListener("pointerup", this.stopTouchMovement);
    window.addEventListener("pointercancel", this.stopTouchMovement);
  }

  startJoystick(event) {
    if (this.fishingGame || !this.joystickElement) return;

    event.preventDefault();
    event.stopPropagation();
    document.activeElement?.blur?.();
    this.tapTarget = null;
    this.joystickPointerId = event.pointerId;

    try {
      this.joystickElement.setPointerCapture(event.pointerId);
    } catch {}

    this.updateJoystickFromPointer(event);
  }

  moveJoystick(event) {
    if (event.pointerId !== this.joystickPointerId) return;
    event.preventDefault();
    event.stopPropagation();
    this.updateJoystickFromPointer(event);
  }

  updateJoystickFromPointer(event) {
    if (!this.joystickElement || !this.joystickKnob) return;

    const rect = this.joystickElement.getBoundingClientRect();
    const centreX = rect.left + rect.width / 2;
    const centreY = rect.top + rect.height / 2;
    const rawX = event.clientX - centreX;
    const rawY = event.clientY - centreY;
    const distance = Math.hypot(rawX, rawY);
    const maxDistance = rect.width * 0.31;
    const deadZone = maxDistance * 0.12;

    if (distance <= deadZone) {
      this.touchVector = { x: 0, y: 0 };
      this.joystickKnob.style.left = "50%";
      this.joystickKnob.style.top = "50%";
      return;
    }

    const directionX = rawX / distance;
    const directionY = rawY / distance;
    const clampedDistance = Math.min(distance, maxDistance);
    const strength = Phaser.Math.Clamp(
      (clampedDistance - deadZone) / (maxDistance - deadZone),
      0,
      1
    );
    const knobX = directionX * maxDistance * strength;
    const knobY = directionY * maxDistance * strength;

    this.touchVector = {
      x: directionX * strength,
      y: directionY * strength
    };
    this.joystickKnob.style.left = `${50 + (knobX / rect.width) * 100}%`;
    this.joystickKnob.style.top = `${50 + (knobY / rect.height) * 100}%`;
  }

  stopTouchMovement(event) {
    if (
      event?.pointerId !== undefined &&
      this.joystickPointerId !== null &&
      event.pointerId !== this.joystickPointerId
    ) {
      return;
    }

    if (
      this.joystickElement &&
      this.joystickPointerId !== null &&
      this.joystickElement.hasPointerCapture?.(this.joystickPointerId)
    ) {
      try {
        this.joystickElement.releasePointerCapture(this.joystickPointerId);
      } catch {}
    }

    this.joystickPointerId = null;
    this.touchVector = { x: 0, y: 0 };
    if (this.joystickKnob) {
      this.joystickKnob.style.left = "50%";
      this.joystickKnob.style.top = "50%";
    }
  }

  syncHostManagementControls() {
    const button = this.controls?.querySelector("#manage-players-button");
    const canManage = !this.isTutorial && Boolean(session.isHost);
    if (button) button.hidden = !canManage;
    if (!canManage && this.managePlayersOpen) this.setManagePlayersOpen(false);
  }

  setManagePlayersOpen(open) {
    const canManage = !this.isTutorial && Boolean(session.isHost);
    this.managePlayersOpen = Boolean(open && canManage);
    const overlay = this.controls?.querySelector("#manage-players-overlay");
    if (overlay) overlay.hidden = !this.managePlayersOpen;
    if (this.managePlayersOpen) {
      this.setGuideOpen(false);
      this.stopTouchMovement();
      this.tapTarget = null;
      this.renderManagePlayersList();
    }
  }

  renderManagePlayersList() {
    const container = this.controls?.querySelector("#manage-players-list");
    if (!container) return;
    const players = session.latestRoom?.players || [];
    const removablePlayers = players.filter((player) => !player.isHost);

    container.innerHTML = players.length
      ? players
          .map(
            (player, index) => `
              <div class="manage-player-row ${player.id === session.playerId ? "is-you" : ""}">
                <span class="manage-player-number">${index + 1}</span>
                <span class="manage-player-name" title="${escapeHtml(player.name)}">${escapeHtml(player.name)}</span>
                ${
                  player.isHost
                    ? '<span class="manage-player-host">HOST</span>'
                    : `<button class="manage-remove-button" type="button" data-manage-remove-player="${escapeHtml(player.id)}">Remove</button>`
                }
              </div>
            `
          )
          .join("")
      : '<div class="manage-players-empty">No connected players.</div>';

    if (removablePlayers.length === 0) {
      container.insertAdjacentHTML(
        "beforeend",
        '<div class="manage-players-empty">There are no other players to remove.</div>'
      );
    }
  }

  setGuideOpen(open) {
    this.guideOpen = Boolean(open);
    if (this.guideOpen && this.managePlayersOpen) {
      this.managePlayersOpen = false;
      const manageOverlay = this.controls?.querySelector("#manage-players-overlay");
      if (manageOverlay) manageOverlay.hidden = true;
    }
    const overlay = this.controls?.querySelector("#guide-overlay");
    if (overlay) overlay.hidden = !this.guideOpen;
  }

  sendGameAction(message) {
    if (!this.isTutorial) {
      gameSocket.send({
        type: "gameAction",
        ...message
      });
      return;
    }

    const result = this.tutorialModel.act(message);
    const previousSnapshot = this.snapshot;
    this.hudMessage = result.message;
    this.snapshot = this.tutorialModel.snapshot();
    this.updateWorldFromSnapshot();
    if (!result.catch) {
      this.playTutorialActionSound(message.action, result, previousSnapshot, this.snapshot);
    }
    this.renderHud();
    this.renderTutorialOverlay();

    if (result.challenge) this.startFishingMinigame(result.challenge);
    if (result.catch) this.showCatchAnimation(result.catch);
    if (result.deliveries) {
      this.showDeliveryCelebration(result.deliveries, result.grandTotal || 0);
    }
  }

  playTutorialActionSound(action, result, previousSnapshot, nextSnapshot) {
    if (!result?.ok) return;

    switch (String(action || "")) {
      case "harvest":
      case "forage":
      case "forageApples":
        playEffect(this, "collect-sfx", 0.46);
        return;
      case "startCooking":
        playEffect(this, "kitchen-sfx", 0.46);
        return;
      case "fulfillBestOrder":
      case "buySeeds":
      case "buyBuilding":
        playEffect(this, "market-sfx", 0.48);
        return;
      case "startFishing":
      case "resolveFishing":
        return;
      default:
        this.playSnapshotDiffSounds(previousSnapshot, nextSnapshot);
    }
  }

  playSnapshotDiffSounds(previousSnapshot, nextSnapshot) {
    const prev = previousSnapshot?.state;
    const next = nextSnapshot?.state;
    if (!next) return;

    const prevInventory = prev?.inventory || {};
    const nextInventory = next.inventory || {};

    const gotFish =
      (nextInventory.fish || 0) > (prevInventory.fish || 0) ||
      (nextInventory.shrimp || 0) > (prevInventory.shrimp || 0);
    const gotCollectible = [
      "berry",
      "apple",
      "carrot",
      "tomato",
      "wheat",
      "potato",
      "strawberry"
    ].some(
      (key) => (nextInventory[key] || 0) > (prevInventory[key] || 0)
    );
    const previousJobs = [prev?.cooking, prev?.cooking2].filter(Boolean);
    const nextJobs = [next.cooking, next.cooking2].filter(Boolean);
    const previousJobIds = new Set(previousJobs.map((job) => job.id || `${job.recipe}-${job.readyAt}`));
    const nextJobIds = new Set(nextJobs.map((job) => job.id || `${job.recipe}-${job.readyAt}`));
    const startedCooking = nextJobs.some(
      (job) => !previousJobIds.has(job.id || `${job.recipe}-${job.readyAt}`)
    );
    const completedCooking = previousJobs.some(
      (job) => !nextJobIds.has(job.id || `${job.recipe}-${job.readyAt}`)
    );
    const marketChange = (next.revenue || 0) > (prev?.revenue || 0) || (next.expenses || 0) > (prev?.expenses || 0);

    // Recipe-ready feedback is the most important gameplay cue. Check it
    // before all other snapshot sounds and play it on a dedicated channel so
    // it can overlap any collect, market, fishing or kitchen sound already on.
    if (completedCooking) {
      playPriorityEffect(this, "recipe-complete-sfx", 0.62);
      return;
    }
    if (gotFish) {
      playEffect(this, "fish-sfx", 0.5);
      return;
    }
    if (gotCollectible) {
      playEffect(this, "collect-sfx", 0.46);
      return;
    }
    if (startedCooking) {
      playEffect(this, "kitchen-sfx", 0.46);
      return;
    }
    if (marketChange) {
      playEffect(this, "market-sfx", 0.48);
    }
  }

  describeCatch(catchData) {
    const parts = [];
    if (catchData.fish) parts.push(`${catchData.fish} fish`);
    if (catchData.shrimp) parts.push(`${catchData.shrimp} shrimp`);
    return parts.join(" + ") || "mystery catch";
  }

  chooseFishingTarget(width) {
    const padding = Math.max(5, width / 2 + 3);
    return Phaser.Math.Between(Math.ceil(padding), Math.floor(100 - padding));
  }

  startFishingMinigame(challenge) {
    if (!challenge || this.fishingGame) return;

    const overlay = this.controls?.querySelector("#fishing-overlay");
    if (!overlay) return;

    clearTimeout(this.catchAnimationTimer);
    const celebration = this.controls?.querySelector("#catch-celebration");
    if (celebration) {
      celebration.classList.remove("catch-show");
      celebration.hidden = true;
    }

    this.stopTouchMovement();
    this.tapTarget = null;
    this.setGuideOpen(false);
    this.setManagePlayersOpen(false);

    const elements = {
      overlay,
      title: overlay.querySelector("#fishing-catch-title"),
      preview: overlay.querySelector("#fishing-catch-preview"),
      feedback: overlay.querySelector("#fishing-feedback"),
      button: overlay.querySelector("#reel-button"),
      meter: overlay.querySelector(".fishing-meter"),
      marker: overlay.querySelector("#fishing-marker"),
      timerText: overlay.querySelector("#fishing-timer-text"),
      timeFill: overlay.querySelector("#fishing-time-fill"),
      targetZone: overlay.querySelector("#fishing-target-zone"),
      hitDots: overlay.querySelector("#fishing-hit-dots")
    };

    const targetWidth = Phaser.Math.Clamp(Number(challenge.targetWidth) || 24, 12, 44);
    const durationMs = Number(challenge.durationMs) || 8_000;
    const now = performance.now();
    overlay.hidden = false;
    const meterWidth = Math.max(1, elements.meter?.getBoundingClientRect().width || 1);

    this.fishingGame = {
      challenge,
      marker: 4,
      direction: 1,
      hits: 0,
      missesRemaining: Math.max(0, Number(challenge.allowedMisses || 0)),
      targetWidth,
      targetCenter: this.chooseFishingTarget(targetWidth),
      startedAt: now,
      readyAt: now + 900,
      lockedUntil: now + 900,
      landing: false,
      failed: false,
      ended: false,
      elements,
      meterWidth,
      lastSecondaryUiUpdateAt: 0,
      lastMeterMeasureAt: now,
      lastReadyState: null
    };

    if (elements.title) elements.title.textContent = challenge.label || "Fishing Challenge";
    if (elements.preview) {
      elements.preview.innerHTML = `Possible catch: <strong>${escapeHtml(
        this.describeCatch(challenge)
      )}</strong> · ${Number(challenge.requiredHits) || 2} accurate reel${
        Number(challenge.requiredHits) === 1 ? "" : "s"
      } required${
        Number(challenge.allowedMisses || 0) > 0
          ? ' <span class="fishing-line-save">Strong Line: 1 save</span>'
          : ""
      }`;
    }
    if (elements.feedback) {
      elements.feedback.textContent = this.isTutorial
        ? "Tutorial: watch the marker first. The REEL button will unlock after the bite."
        : "Wait for the bite...";
    }
    if (elements.button) elements.button.disabled = true;
    overlay.classList.remove("fishing-failed", "fishing-success", "fishing-hit");
    this.renderFishingHitDots();
    this.positionFishingTarget();
    this.positionFishingMarker();
    if (elements.timeFill) elements.timeFill.style.transform = "scaleX(1)";
    startLoopEffect(this, "reel-sfx", 0.34);
  }

  positionFishingMarker() {
    const game = this.fishingGame;
    const marker = game?.elements?.marker;
    if (!game || !marker) return;
    const x = (game.marker / 100) * game.meterWidth;
    marker.style.transform = `translate3d(${x}px, -50%, 0) translateX(-50%)`;
  }

  renderFishingHitDots() {
    const game = this.fishingGame;
    const container = game?.elements?.hitDots;
    if (!game || !container) return;

    container.innerHTML = Array.from(
      { length: game.challenge.requiredHits },
      (_, index) => `<span class="${index < game.hits ? "secured" : ""}"></span>`
    ).join("");
  }

  positionFishingTarget() {
    const game = this.fishingGame;
    const zone = game?.elements?.targetZone;
    if (!game || !zone) return;
    zone.style.left = `${game.targetCenter - game.targetWidth / 2}%`;
    zone.style.width = `${game.targetWidth}%`;
  }

  attemptFishingHit() {
    const game = this.fishingGame;
    if (!game || game.ended || game.landing || game.failed) return;

    const now = performance.now();
    if (now < game.readyAt || now < game.lockedUntil) return;

    const feedback = game.elements?.feedback;
    const overlay = game.elements?.overlay;
    const insideZone =
      Math.abs(game.marker - game.targetCenter) <= game.targetWidth / 2;

    if (!insideZone) {
      if (game.missesRemaining > 0) {
        game.missesRemaining -= 1;
        game.lockedUntil = now + 850;
        game.targetCenter = this.chooseFishingTarget(game.targetWidth);
        this.positionFishingTarget();
        if (feedback) {
          feedback.textContent = "STRONG LINE SAVED THE CATCH — GET READY AGAIN!";
        }
        return;
      }

      game.failed = true;
      stopEffect();
      const duration = Number(game.challenge.durationMs) || 8_000;
      const remaining = Math.max(0, duration - (now - game.startedAt));
      if (feedback) {
        feedback.textContent = `MISSED — THE FISH ESCAPED! PENALTY ${Math.ceil(
          remaining / 1000
        )}s`;
      }
      const button = game.elements?.button;
      if (button) button.disabled = true;
      overlay?.classList.add("fishing-failed");
      return;
    }

    game.hits += 1;
    game.lockedUntil = now + 650;
    this.renderFishingHitDots();
    overlay?.classList.remove("fishing-hit");
    void overlay?.offsetWidth;
    overlay?.classList.add("fishing-hit");

    if (game.hits >= game.challenge.requiredHits) {
      game.landing = true;
      if (feedback) feedback.textContent = "CATCH LANDED — GREAT TIMING!";
      this.finishFishingMinigame(true, 110);
      return;
    }

    if (feedback) feedback.textContent = "PERFECT REEL! GET READY AGAIN...";
    game.targetCenter = this.chooseFishingTarget(game.targetWidth);
    this.positionFishingTarget();
  }

  updateFishingMinigame(time, delta) {
    const game = this.fishingGame;
    if (!game || game.ended) return;

    const now = performance.now();
    const elapsed = now - game.startedAt;
    const duration = Number(game.challenge.durationMs) || 8_000;
    const remaining = Math.max(0, duration - elapsed);
    const elements = game.elements || {};
    const feedback = elements.feedback;

    if (!game.landing && !game.failed) {
      const speed = Number(game.challenge.markerSpeed) || 76;
      game.marker += game.direction * speed * (Math.min(delta, 50) / 1000);
      if (game.marker >= 98) {
        game.marker = 98;
        game.direction = -1;
      } else if (game.marker <= 2) {
        game.marker = 2;
        game.direction = 1;
      }
    }

    // Marker movement stays entirely local and uses a compositor transform.
    // It is not tied to network snapshots, host status or full HUD redraws.
    this.positionFishingMarker();

    if (now - game.lastSecondaryUiUpdateAt >= 50) {
      game.lastSecondaryUiUpdateAt = now;
      if (now - game.lastMeterMeasureAt >= 500) {
        game.lastMeterMeasureAt = now;
        const nextMeterWidth =
          elements.meter?.getBoundingClientRect().width || game.meterWidth;
        if (Math.abs(nextMeterWidth - game.meterWidth) > 1) {
          game.meterWidth = Math.max(1, nextMeterWidth);
          this.positionFishingMarker();
        }
      }
      if (elements.timerText) {
        elements.timerText.textContent = `${(remaining / 1000).toFixed(1)}s`;
      }
      if (elements.timeFill) {
        elements.timeFill.style.transform = `scaleX(${remaining / duration})`;
      }

      const ready =
        now >= game.readyAt &&
        now >= game.lockedUntil &&
        !game.landing &&
        !game.failed;
      if (elements.button && ready !== game.lastReadyState) {
        elements.button.disabled = !ready;
        game.lastReadyState = ready;
      }
      if (
        ready &&
        feedback &&
        (feedback.textContent === "Wait for the bite..." ||
          feedback.textContent.startsWith("Tutorial:"))
      ) {
        feedback.textContent = "REEL INSIDE THE GOLDEN ZONE!";
      }

      if (game.failed && remaining > 0 && feedback) {
        feedback.textContent = `FISH ESCAPED — NEXT CAST IN ${Math.ceil(
          remaining / 1000
        )}s`;
      }
    }

    if (remaining <= 0 && !game.landing) {
      if (!game.failed && feedback) {
        feedback.textContent = "TOO SLOW — THE FISH GOT AWAY!";
      }
      game.failed = true;
      elements.overlay?.classList.add("fishing-failed");
      this.finishFishingMinigame(false, 80);
    }
  }

  finishFishingMinigame(success, delay = 400) {
    const game = this.fishingGame;
    if (!game || game.ended) return;
    game.ended = true;
    stopEffect();

    const overlay = game.elements?.overlay;
    const feedback = game.elements?.feedback;
    const button = game.elements?.button;
    if (button) button.disabled = true;
    if (success) {
      overlay?.classList.add("fishing-success");
      if (feedback) feedback.textContent = "CATCH LANDED!";
    }

    clearTimeout(this.fishingResolveTimer);
    this.fishingResolveTimer = setTimeout(() => {
      if (overlay) overlay.hidden = true;
      const challengeId = game.challenge.id;
      this.fishingGame = null;
      if (this.hudRefreshPending) this.renderHud();
      this.sendGameAction({
        action: "resolveFishing",
        challengeId,
        success
      });
    }, delay);
  }

  showCatchAnimation(result) {
    const overlay = this.controls?.querySelector("#catch-celebration");
    if (!overlay) return;

    stopEffect();
    playEffect(this, "fish-sfx", 0.52);
    clearTimeout(this.catchAnimationTimer);

    const fish = Math.max(0, Number(result.fish) || 0);
    const shrimp = Math.max(0, Number(result.shrimp) || 0);
    const icons = [
      ...Array.from({ length: fish }, () => '<span class="catch-icon fish-icon">🐟</span>'),
      ...Array.from({ length: shrimp }, () => '<span class="catch-icon shrimp-icon">🦐</span>')
    ];

    overlay.querySelector("#catch-icons").innerHTML = icons.join("");
    overlay.querySelector("#catch-title").textContent = result.label || "Fresh Catch";
    overlay.querySelector("#catch-details").textContent = `+${this.describeCatch({ fish, shrimp })}`;
    overlay.hidden = false;
    overlay.classList.remove("catch-show");
    void overlay.offsetWidth;
    overlay.classList.add("catch-show");

    this.catchAnimationTimer = setTimeout(() => {
      overlay.classList.remove("catch-show");
      overlay.hidden = true;
    }, 1_450);
  }

  showDeliveryCelebration(deliveries, grandTotal) {
    const overlay = this.controls?.querySelector("#delivery-celebration");
    if (!overlay || !Array.isArray(deliveries) || deliveries.length === 0) return;

    clearTimeout(this.deliveryAnimationTimer);
    const rows = deliveries.slice(0, 5).map((delivery) => {
      const customer = CUSTOMER_TYPES[delivery.customerType] || CUSTOMER_TYPES.localFamily;
      const recipe = RECIPES[delivery.dish];
      return `
        <div class="delivery-row">
          <span class="delivery-customer">${customer.icon}</span>
          <span class="delivery-order"><strong>${escapeHtml(recipe?.shortLabel || delivery.dishLabel || delivery.dish)}</strong> ×${Number(delivery.quantity || 1)}<small>${escapeHtml(customer.label)}</small></span>
          <strong class="delivery-payout">+${formatMoney(delivery.payout || 0)}</strong>
        </div>
      `;
    });
    if (deliveries.length > 5) {
      rows.push(`<div class="delivery-more">+${deliveries.length - 5} more deliveries</div>`);
    }

    const total = Number(grandTotal || deliveries.reduce((sum, item) => sum + Number(item.payout || 0), 0));
    overlay.querySelector("#delivery-title").textContent =
      deliveries.length === 1 ? "Order delivered successfully!" : `${deliveries.length} orders delivered successfully!`;
    overlay.querySelector("#delivery-list").innerHTML = rows.join("");
    overlay.querySelector("#delivery-total").innerHTML = `<span>GRAND TOTAL</span><strong>+${formatMoney(total)}</strong>`;
    overlay.hidden = false;
    overlay.classList.remove("delivery-show");
    void overlay.offsetWidth;
    overlay.classList.add("delivery-show");

    this.deliveryAnimationTimer = setTimeout(() => {
      overlay.classList.remove("delivery-show");
      overlay.hidden = true;
    }, deliveries.length > 3 ? 3_600 : 2_900);
  }

  renderTutorialOverlay() {
    if (!this.isTutorial || !this.controls) return;

    const overlay = this.controls.querySelector("#tutorial-overlay");
    const title = this.controls.querySelector("#tutorial-step-title");
    const text = this.controls.querySelector("#tutorial-step-text");
    const fill = this.controls.querySelector("#tutorial-progress-fill");
    if (!overlay || !title || !text || !fill) return;

    const tutorialState = this.snapshot?.tutorial || { step: 0, ended: false };
    const stepIndex = Math.min(
      tutorialState.step,
      TUTORIAL_STEPS.length - 1
    );
    const step = TUTORIAL_STEPS[stepIndex];

    title.textContent = tutorialState.ended
      ? "Tutorial time complete"
      : step.title;
    text.textContent = tutorialState.ended
      ? "Return to the main menu when ready, then host or join a multiplayer room."
      : step.text;

    const progress =
      tutorialState.ended || stepIndex === TUTORIAL_STEPS.length - 1
        ? 100
        : Math.round((stepIndex / (TUTORIAL_STEPS.length - 1)) * 100);
    fill.style.width = `${progress}%`;
    overlay.classList.toggle(
      "tutorial-complete",
      tutorialState.ended || stepIndex === TUTORIAL_STEPS.length - 1
    );
  }

  update(time, delta) {
    if (!this.player) return;

    this.updateFishingMinigame(time, delta);

    let dx = 0;
    let dy = 0;

    if (!this.fishingGame) {
      let keyboardX = 0;
      let keyboardY = 0;
      if (this.cursors.left.isDown || this.keys.A.isDown) keyboardX -= 1;
      if (this.cursors.right.isDown || this.keys.D.isDown) keyboardX += 1;
      if (this.cursors.up.isDown || this.keys.W.isDown) keyboardY -= 1;
      if (this.cursors.down.isDown || this.keys.S.isDown) keyboardY += 1;

      if (keyboardX !== 0 || keyboardY !== 0) {
        this.tapTarget = null;
        const length = Math.hypot(keyboardX, keyboardY);
        dx = keyboardX / length;
        dy = keyboardY / length;
      } else if (Math.hypot(this.touchVector.x, this.touchVector.y) > 0.01) {
        this.tapTarget = null;
        dx = this.touchVector.x;
        dy = this.touchVector.y;
      } else if (this.tapTarget) {
        const targetDx = this.tapTarget.x - this.player.x;
        const targetDy = this.tapTarget.y - this.player.y;
        const distance = Math.hypot(targetDx, targetDy);
        if (distance > 8) {
          dx = targetDx / distance;
          dy = targetDy / distance;
        } else {
          this.tapTarget = null;
        }
      }

      this.movePlayer(dx, dy, delta);
    }

    this.playerShadow?.setPosition(this.player.x, this.player.y + 27);
    const isMoving = Math.hypot(dx, dy) > 0.04;
    if (Math.abs(dx) > 0.05) this.player.setFlipX(dx < 0);
    if (isMoving) {
      if (!this.player.anims.isPlaying) this.player.play("farmer-walk");
    } else {
      this.player.stop();
      this.player.setFrame(0);
    }

    if (
      Phaser.Input.Keyboard.JustDown(this.keys.E) ||
      Phaser.Input.Keyboard.JustDown(this.keys.SPACE)
    ) {
      if (this.fishingGame) this.attemptFishingHit();
      else this.performInteraction();
    }

    this.currentInteraction = this.fishingGame ? null : this.findInteraction();
    const interactButton = this.controls?.querySelector("#interact-button");
    if (interactButton) {
      const buttonLabel = this.fishingGame
        ? "FISHING..."
        : this.currentInteraction?.buttonLabel || "MOVE CLOSER";
      interactButton.textContent = buttonLabel.toUpperCase();
      interactButton.disabled = Boolean(
        this.fishingGame ||
          !this.currentInteraction ||
          this.currentInteraction.disabled
      );
    }

    if (
      this.isTutorial &&
      (!this.lastTutorialTick || time - this.lastTutorialTick > 200)
    ) {
      this.lastTutorialTick = time;
      const previousSnapshot = this.snapshot;
      const notices = this.tutorialModel.tick();
      if (notices.length > 0) {
        this.hudMessage = notices.at(-1);
      }
      this.snapshot = this.tutorialModel.snapshot();
      this.updateWorldFromSnapshot();
      this.playSnapshotDiffSounds(previousSnapshot, this.snapshot);
      this.renderTutorialOverlay();
    }

    this.updateCropFrames();
    this.updateBushAppearance();
    this.updateAppleTreeAppearance();
    this.updateKitchenJobDisplays();

    if (
      !this.fishingGame &&
      (!this.lastHudRender || time - this.lastHudRender > 500)
    ) {
      this.lastHudRender = time;
      this.renderHud();
    }
  }

  movePlayer(dx, dy, delta) {
    if (dx === 0 && dy === 0) return;

    const speed = this.player.getData("speed");
    const movement = speed * (delta / 1000);
    const minX = WORLD.left + 20;
    const maxX = WORLD.left + WORLD.width - 20;
    const minY = WORLD.top + 25;
    const maxY = WORLD.top + WORLD.height - 25;
    const nextX = Phaser.Math.Clamp(this.player.x + dx * movement, minX, maxX);
    const nextY = Phaser.Math.Clamp(this.player.y + dy * movement, minY, maxY);

    if (!isInsideLake(nextX, nextY, 10)) {
      this.player.setPosition(nextX, nextY);
      return;
    }

    if (!isInsideLake(nextX, this.player.y, 10)) this.player.x = nextX;
    if (!isInsideLake(this.player.x, nextY, 10)) this.player.y = nextY;
    this.tapTarget = null;
  }

  getServerNow() {
    if (!this.snapshot) return Date.now();
    return this.snapshot.serverNow + (Date.now() - this.snapshot.receivedAt);
  }

  getEstimatedCookingDuration(recipeId, batches, state = this.snapshot?.state) {
    const recipe = RECIPES[recipeId];
    if (!recipe) return 0;
    const kitchenLevel = Math.max(0, Number(state?.buildings?.kitchen || 0));
    const kitchenMultiplier = Math.max(0.7, 1 - kitchenLevel * 0.1);
    const playerType = PLAYER_TYPES[state?.playerType] ? state.playerType : DEFAULT_PLAYER_TYPE;
    const chefMultiplier = playerType === "chef" ? 0.92 : 1;
    const eventMultiplier =
      !this.isTutorial && this.snapshot?.farmEvent?.type === "kitchenRush" ? 0.8 : 1;
    const baseDuration = this.isTutorial
      ? Number(recipe.tutorialDurationMs || recipe.durationMs || 0)
      : Number(recipe.durationMs || 0);
    return Math.round(
      baseDuration * Math.max(1, Number(batches || 1)) * kitchenMultiplier * chefMultiplier * eventMultiplier
    );
  }

  updateRecipeTooltipAnchor() {
    const anchor = this.hud?.querySelector(".recipe-tooltip-anchor");
    const state = this.snapshot?.state;
    if (!anchor || !state) return;
    const isOpen = Boolean(this.recipeTooltipId);
    anchor.innerHTML = isOpen
      ? this.buildRecipeTooltipHtml(this.recipeTooltipId, state)
      : "";
    anchor.classList.toggle("tooltip-open", isOpen);
  }

  buildRecipeTooltipHtml(recipeId, state) {
    const recipe = RECIPES[recipeId];
    if (!recipe) return "";
    const batches = Math.max(1, Number(this.batchCount || 1));
    const duration = this.getEstimatedCookingDuration(recipeId, batches, state);
    const ingredientRows = Object.entries(recipe.ingredients)
      .map(([ingredient, quantity]) => {
        const meta = INGREDIENT_META[ingredient] || { label: ingredient, icon: "•" };
        const required = Number(quantity) * batches;
        const have = Number(state.inventory?.[ingredient] || 0);
        const need = Math.max(0, required - have);
        return `
          <div class="recipe-tooltip-ingredient ${need > 0 ? "ingredient-missing" : "ingredient-ready"}">
            <span>${meta.icon} ${escapeHtml(meta.label)}</span>
            <strong>Need ${required}</strong>
            <small>Have ${have}${need > 0 ? ` · Gather ${need}` : " · Ready ✓"}</small>
          </div>
        `;
      })
      .join("");
    return `
      <section class="recipe-tooltip-card" role="status">
        <div class="recipe-tooltip-heading">
          <strong>${recipe.icon} ${escapeHtml(recipe.label)}</strong>
          <span>${batches}× batch · ${formatTime(duration)}</span>
        </div>
        <div class="recipe-tooltip-ingredients">${ingredientRows}</div>
        <div class="recipe-tooltip-hint">${
          this.recipeTooltipTouchMode
            ? "Closes automatically after 3 seconds · tap elsewhere to hide."
            : "Move the mouse off the recipe to close."
        }</div>
      </section>
    `;
  }

  hasRecipeIngredients(recipeId, batches, inventory) {
    const recipe = RECIPES[recipeId];
    if (!recipe || !inventory) return false;
    return Object.entries(recipe.ingredients).every(
      ([ingredient, quantity]) =>
        Number(inventory[ingredient] || 0) >= quantity * batches
    );
  }

  getCompletableOrders(state, now = this.getServerNow()) {
    if (!state?.orders || !state?.inventory) return [];
    return state.orders
      .filter(
        (order) =>
          order.expiresAt > now &&
          Number(state.inventory[order.dish] || 0) >= order.quantity
      )
      .sort((a, b) => b.payout - a.payout);
  }

  formatInteractionCrop(crop) {
    return crop ? crop.charAt(0).toUpperCase() + crop.slice(1) : "Crop";
  }

  findInteraction() {
    const state = this.snapshot?.state;
    if (!state) return null;

    const cropByPlot = new Map(
      (state.crops || []).map((crop) => [crop.plotId, crop])
    );
    const now = this.getServerNow();
    const farmEvent = this.isTutorial ? null : this.snapshot?.farmEvent;
    const candidates = [];

    for (const plot of PLOTS) {
      const distance = distanceTo(this.player, plot);
      if (distance > 62) continue;
      const crop = cropByPlot.get(plot.id);

      if (!crop) {
        const cropName = this.formatInteractionCrop(this.selectedCrop);
        const seedKey = `${this.selectedCrop}Seed`;
        const hasSeed = Number(state.inventory[seedKey] || 0) > 0;
        candidates.push({
          distance,
          label: hasSeed ? `Plant ${cropName}` : `You need ${cropName} seeds`,
          buttonLabel: hasSeed ? `Plant ${cropName}` : `Need ${cropName} Seeds`,
          disabled: !hasSeed,
          action: () =>
            this.sendGameAction({
              action: "plant",
              plotId: plot.id,
              crop: this.selectedCrop
            })
        });
      } else if (crop.readyAt <= now) {
        const cropName = this.formatInteractionCrop(crop.crop);
        candidates.push({
          distance,
          label: `Harvest ${cropName}`,
          buttonLabel: `Harvest ${cropName}`,
          action: () =>
            this.sendGameAction({
              action: "harvest",
              plotId: plot.id
            })
        });
      } else {
        candidates.push({
          distance,
          label: `${crop.crop} growing: ${formatTime(crop.readyAt - now)}`,
          buttonLabel: `Growing ${formatTime(crop.readyAt - now)}`,
          disabled: true
        });
      }
    }

    for (const bush of BUSHES) {
      const distance = distanceTo(this.player, bush);
      if (distance > 65) continue;
      const readyAt = state.forageReadyAt?.[bush.id] || 0;
      const ready = readyAt <= now;
      candidates.push({
        distance,
        label: ready
          ? "Forage Berries"
          : `Berries regrow: ${formatTime(readyAt - now)}`,
        buttonLabel: ready ? "Forage Berries" : "Berries Regrowing",
        disabled: !ready,
        action: () =>
          this.sendGameAction({
            action: "forage",
            bushId: bush.id
          })
      });
    }

    if (!this.isBasicMode()) {
      for (const tree of APPLE_TREES) {
        const distance = distanceTo(this.player, tree);
        if (distance > 82) continue;
        const readyAt = state.orchardReadyAt?.[tree.id] || 0;
        const ready = readyAt <= now;
        candidates.push({
          distance,
          label: ready
            ? "Collect Apples"
            : `Apples regrow: ${formatTime(readyAt - now)}`,
          buttonLabel: ready ? "Collect Apples" : "Apples Regrowing",
          disabled: !ready,
          action: () =>
            this.sendGameAction({
              action: "forageApples",
              treeId: tree.id
            })
        });
      }
    }

    for (const spot of FISHING_SPOTS) {
      const distance = distanceTo(this.player, spot);
      if (distance > 88) continue;
      const penaltyUntil = Math.max(
        Number(state.fishingPenaltyUntil || 0),
        Number(this.localFishingPenaltyUntil || 0)
      );
      const penaltyRemaining = Math.max(0, penaltyUntil - now);
      const canFish = penaltyRemaining <= 0 && !state.fishingActive;
      candidates.push({
        distance,
        label: canFish
          ? "Start fishing minigame"
          : penaltyRemaining > 0
            ? `Fish return in ${formatTime(penaltyRemaining)}`
            : "Finish the current fishing attempt",
        buttonLabel: canFish
          ? "Fish"
          : penaltyRemaining > 0
            ? `Fish ${formatTime(penaltyRemaining)}`
            : "Fishing...",
        disabled: !canFish,
        action: () =>
          this.sendGameAction({
            action: "startFishing",
            fishingSpotId: spot.id
          })
      });
    }

    const kitchenDistance = distanceTo(this.player, STATIONS.kitchen);
    if (kitchenDistance <= 95) {
      const canCook = this.hasRecipeIngredients(
        this.selectedRecipe,
        this.batchCount,
        state.inventory
      );
      const kitchenLevel = Math.max(0, Number(state.buildings?.kitchen || 0));
      const secondStoveUnlocked = kitchenLevel >= 2 && !this.isBasicMode();
      const activeJobs = this.getCookingJobs(state).filter(Boolean).length;
      const cookingCapacity = secondStoveUnlocked ? 2 : 1;
      const kitchenFull = activeJobs >= cookingCapacity;
      const powerOutage = farmEvent?.type === "powerOutage";
      candidates.push({
        distance: kitchenDistance,
        label: powerOutage
          ? "Brief power outage: the kitchen is paused and ingredients are safe"
          : kitchenFull
            ? secondStoveUnlocked
              ? "Both kitchen stoves are already cooking"
              : "The kitchen is already cooking"
            : canCook
              ? `Cook ${this.batchCount}× ${RECIPES[this.selectedRecipe].label}${activeJobs === 1 ? " on Stove 2" : ""}`
              : "You need more ingredients",
        buttonLabel: powerOutage
          ? "Power Outage"
          : kitchenFull
            ? secondStoveUnlocked ? "Both Cooking" : "Cooking..."
            : canCook
              ? activeJobs === 1 ? "Cook on Stove 2" : "Cook Recipe"
              : "Need Ingredients",
        disabled: powerOutage || kitchenFull || !canCook,
        action: () =>
          this.sendGameAction({
            action: "startCooking",
            recipe: this.selectedRecipe,
            batches: this.batchCount
          })
      });
    }

    const marketDistance = distanceTo(this.player, STATIONS.market);
    if (marketDistance <= 105) {
      const hasReadyOrder = this.getCompletableOrders(state, now).length > 0;
      candidates.push({
        distance: marketDistance,
        label: hasReadyOrder
          ? "Deliver every active order your cooked food can fill"
          : "Cook enough food to complete an active order",
        buttonLabel: hasReadyOrder ? "Deliver Orders" : "No Order Ready",
        disabled: !hasReadyOrder,
        action: () =>
          this.sendGameAction({
            action: "fulfillBestOrder"
          })
      });
    }

    candidates.sort((a, b) => a.distance - b.distance);
    return candidates[0] || null;
  }

  performInteraction() {
    if (this.fishingGame) return;
    const interaction = this.findInteraction();
    if (!interaction) {
      this.hudMessage = this.isBasicMode()
        ? "Move closer to a plot, berry bush, lake, kitchen or market."
        : "Move closer to a plot, bush, apple tree, lake, kitchen or market.";
      this.renderHud();
      return;
    }

    if (interaction.disabled) {
      this.hudMessage = interaction.label;
      this.renderHud();
      return;
    }

    this.hudMessage = "";
    interaction.action?.();
  }

  updateWorldFromSnapshot() {
    const state = this.snapshot?.state;
    if (!state) return;

    for (const [id, tierSprites] of this.buildingSprites) {
      const level = Math.max(0, Math.min(3, Number(state.buildings?.[id] || 0)));
      tierSprites.forEach((sprite, index) => {
        sprite.setVisible(index + 1 === level);
      });
    }
  }

  updateCropFrames() {
    const state = this.snapshot?.state;
    if (!state) return;

    const now = this.getServerNow();
    const cropByPlot = new Map(state.crops.map((crop) => [crop.plotId, crop]));

    for (const plot of PLOTS) {
      const cropState = cropByPlot.get(plot.id);
      const sprite = this.plotSprites.get(plot.id).crop;

      if (!cropState) {
        sprite.setVisible(false);
        continue;
      }

      const duration = this.isTutorial
        ? 5_000
        : Math.max(
            1,
            Number(cropState.readyAt || 0) - Number(cropState.plantedAt || 0)
          ) || CROP_GROWTH[cropState.crop] || 15_000;
      const progress = Phaser.Math.Clamp(
        (now - cropState.plantedAt) / duration,
        0,
        1
      );
      const frame = Math.min(3, Math.floor(progress * 4));
      sprite
        .setTexture(`${cropState.crop}-crop`)
        .setFrame(frame)
        .setVisible(true);
    }
  }

  updateBushAppearance() {
    const readyAt = this.snapshot?.state?.forageReadyAt || {};
    const now = this.getServerNow();

    for (const [id, sprite] of this.bushSprites) {
      sprite.setAlpha((readyAt[id] || 0) <= now ? 1 : 0.45);
    }
  }

  updateAppleTreeAppearance() {
    const readyAt = this.snapshot?.state?.orchardReadyAt || {};
    const now = this.getServerNow();

    for (const [id, sprite] of this.appleTreeSprites || []) {
      if (this.isBasicMode()) {
        sprite.setTexture("tree").setAlpha(1).setTint(0xffffff);
        continue;
      }
      const ready = (readyAt[id] || 0) <= now;
      sprite.setTexture("apple-tree");
      sprite.setAlpha(ready ? 1 : 0.58);
      sprite.setTint(ready ? 0xffffff : 0xa5b39a);
    }
  }

  renderHud() {
    if (!this.hud || !this.snapshot?.state) return;
    if (this.fishingGame) {
      this.hudRefreshPending = true;
      return;
    }
    this.hudRefreshPending = false;

    const { state, leaderboard, rank, endAt } = this.snapshot;
    const now = this.getServerNow();
    const basicMode = this.isBasicMode();
    const availableCropEntries = this.getAvailableCropEntries();
    const availableRecipeEntries = this.getAvailableRecipeEntries();
    if (!availableCropEntries.some(([id]) => id === this.selectedCrop)) {
      this.selectedCrop = availableCropEntries[0]?.[0] || "carrot";
    }
    if (!availableRecipeEntries.some(([id]) => id === this.selectedRecipe)) {
      this.selectedRecipe = availableRecipeEntries[0]?.[0] || "veggieSoup";
    }
    this.hud.classList.toggle("basic-farm-mode", basicMode);
    const globalDeal = this.isTutorial ? null : this.snapshot.globalDeal;
    const farmEvent = this.isTutorial ? null : this.snapshot.farmEvent;
    const seedPriceMultiplier = farmEvent?.type === "seedShortage" ? 1.25 : 1;
    const displayName = this.isTutorial ? "Tutorial Farm" : session.playerName;
    const displayRoomCode = this.isTutorial ? "PRACTICE" : session.roomCode;
    const playerTypeId = PLAYER_TYPES[state.playerType]
      ? state.playerType
      : DEFAULT_PLAYER_TYPE;
    const playerType = PLAYER_TYPES[playerTypeId];
    const reputation =
      state.reputation ||
      [...REPUTATION_LEVELS]
        .reverse()
        .find(
          (level) => Number(state.ordersCompleted || 0) >= level.minimumOrders
        ) ||
      REPUTATION_LEVELS[0];
    const nextReputationLevel = REPUTATION_LEVELS.find(
      (level) => Number(state.ordersCompleted || 0) < level.minimumOrders
    );
    const reputationProgressText = nextReputationLevel
      ? `${Math.max(
          0,
          nextReputationLevel.minimumOrders - Number(state.ordersCompleted || 0)
        )} more order${
          nextReputationLevel.minimumOrders - Number(state.ordersCompleted || 0) === 1
            ? ""
            : "s"
        } to Rep Lv${nextReputationLevel.level}`
      : "Maximum reputation reached";
    const upgradeShopItems = Object.entries(UPGRADE_CATALOG).map(
      ([id, category]) => {
        const maximumTier = basicMode ? 1 : category.tiers.length;
        const level = Math.max(
          0,
          Math.min(maximumTier, Number(state.buildings?.[id] || 0))
        );
        const nextTier = level < maximumTier ? category.tiers[level] || null : null;
        const currentTier = level > 0 ? category.tiers[level - 1] : null;
        const shortLabel = id === "fishingRod" ? "Rod" : category.label;
        return {
          type: "building",
          id,
          label: nextTier
            ? `${category.icon} ${shortLabel} Lv${level}→${nextTier.level}`
            : `${category.icon} ${shortLabel} Lv${level}/${maximumTier} MAX`,
          priceLabel: nextTier
            ? `$${nextTier.cost} · ${nextTier.effect}`
            : currentTier?.effect || "Maximum tier reached",
          cost: nextTier?.cost ?? Number.POSITIVE_INFINITY,
          maxed: !nextTier,
          level,
          currentEffect: currentTier?.effect || "No upgrade yet"
        };
      }
    );
    const seedShopItems = availableCropEntries.map(([id, crop]) => {
      const eventCost = Math.ceil(crop.seedCost * seedPriceMultiplier);
      return {
        type: "seed",
        id,
        label: `${crop.icon} ${crop.seedPack}×`,
        priceLabel:
          seedPriceMultiplier > 1 ? `$${eventCost} · shortage` : `$${eventCost}`,
        cost: eventCost,
        maxed: false
      };
    });
    const renderShopButton = (item) => {
      const maxed = item.type === "building" && item.maxed;
      const affordable = Number(state.money || 0) >= item.cost && !maxed;
      const dataAttribute =
        item.type === "seed"
          ? `data-buy-seeds="${item.id}"`
          : `data-building="${item.id}"`;
      return `
        <button
          class="pixel-button shop-state-button ${
            item.type === "building" ? "upgrade-shop-button" : ""
          } ${
            affordable ? "affordable" : maxed ? "owned" : "cannot-afford"
          }"
          ${dataAttribute}
          title="${escapeHtml(item.priceLabel)}"
          ${affordable ? "" : "disabled"}
        ><span>${escapeHtml(item.label)}${maxed ? " ✓" : ""}</span><small>${escapeHtml(
          item.priceLabel
        )}</small></button>
      `;
    };
    const recipeTooltipHtml = this.recipeTooltipId
      ? this.buildRecipeTooltipHtml(this.recipeTooltipId, state)
      : "";

    this.hud.innerHTML = `
      <section class="hud-panel status-overlay">
        <strong class="player-heading"><span class="player-heading-name">${escapeHtml(
          displayName
        )}</span><span class="player-type-badge">${playerType.icon} ${escapeHtml(
          playerType.label
        )}</span></strong>
        <div class="status-item room-status-item">
          <span>Room</span>
          <strong class="in-game-room-code">${escapeHtml(displayRoomCode)}</strong>
        </div>
        <div class="status-item"><span>Time</span><strong>${formatTime(
          endAt - now
        )}</strong></div>
        <div class="status-item"><span>Money</span><strong>${formatMoney(
          state.money
        )}</strong></div>
        <div class="status-item"><span>Profit</span><strong>${formatMoney(
          state.profit
        )}</strong></div>
        <div class="status-item"><span>Rank</span><strong>#${rank}</strong></div>
      </section>

      ${
        farmEvent
          ? `
            <section class="farm-event-banner ${
              farmEvent.positive ? "positive-event" : "disruption-event"
            }" aria-live="polite">
              <div class="farm-event-icon" aria-hidden="true">${escapeHtml(
                farmEvent.icon || "🌾"
              )}</div>
              <div class="farm-event-copy">
                <span>FARM PRODUCTION EVENT</span>
                <strong>${escapeHtml(farmEvent.headline)}</strong>
                <small>${escapeHtml(farmEvent.message)}</small>
              </div>
              <div class="farm-event-time">${formatTime(
                farmEvent.endsAt - now
              )}</div>
            </section>
          `
          : ""
      }

      ${
        globalDeal
          ? `
            <section class="global-deal-banner" aria-live="polite">
              <div class="global-deal-kicker">GLOBAL SPECIAL DEAL</div>
              <div class="global-deal-copy">
                <strong>${escapeHtml(globalDeal.headline)}</strong>
                <span>${escapeHtml(globalDeal.message)}</span>
              </div>
              <div class="global-deal-value">
                <strong>+${Number(globalDeal.bonusPercent) || 0}%</strong>
                <span>${formatTime(globalDeal.endsAt - now)}</span>
              </div>
            </section>
          `
          : ""
      }

      <aside class="hud-dashboard ${basicMode ? "basic-dashboard" : ""}">
        <section class="hud-panel inventory-overlay">
          <div class="panel-heading">${basicMode ? "Basic Inventory & Crops" : "Inventory & Crop"}</div>
          <div class="inventory-lines">
            <div class="inventory-line">
              <strong>Seeds</strong>
              <span class="inventory-token-list">
                ${availableCropEntries
                  .map(
                    ([id, crop]) =>
                      `<span class="inventory-token" title="${crop.label} seeds">${crop.icon} ${Number(
                        state.inventory[`${id}Seed`] || 0
                      )}</span>`
                  )
                  .join("")}
              </span>
            </div>
            <div class="inventory-line">
              <strong>Crops</strong>
              <span class="inventory-token-list">
                ${availableCropEntries
                  .map(
                    ([id, crop]) =>
                      `<span class="inventory-token" title="Harvested ${crop.label}">${crop.icon} ${Number(
                        state.inventory[id] || 0
                      )}</span>`
                  )
                  .join("")}
              </span>
            </div>
            <div class="inventory-line">
              <strong>Gather</strong>
              <span class="inventory-token-list">
                <span class="inventory-token" title="Berries">🫐 ${Number(state.inventory.berry || 0)}</span>
                ${
                  basicMode
                    ? ""
                    : `<span class="inventory-token" title="Apples">🍎 ${Number(
                        state.inventory.apple || 0
                      )}</span>`
                }
                <span class="inventory-token" title="Fish">🐟 ${Number(state.inventory.fish || 0)}</span>
                <span class="inventory-token" title="Shrimp">🦐 ${Number(state.inventory.shrimp || 0)}</span>
              </span>
            </div>
          </div>
          <div class="compact-buttons ${basicMode ? "two-column" : "three-column"} crop-buttons">
            ${availableCropEntries
              .map(([id, crop]) => {
                const available = Number(state.inventory[`${id}Seed`] || 0) > 0;
                return `
                  <button
                    class="pixel-button availability-button ${
                      available ? "available" : "unavailable"
                    } ${this.selectedCrop === id ? "selected" : ""}"
                    data-crop="${id}"
                    ${available ? "" : "disabled"}
                  >${crop.icon} ${escapeHtml(crop.label)}</button>
                `;
              })
              .join("")}
          </div>
        </section>

        <section class="hud-panel recipe-overlay">
          <div class="panel-heading">${basicMode ? "Basic Kitchen Recipes" : "Kitchen Recipes"}</div>
          <div class="compact-buttons ${basicMode ? "two-column" : "three-column"} recipe-buttons">
            ${availableRecipeEntries
              .map(([id, item]) => {
                const available = this.hasRecipeIngredients(
                  id,
                  this.batchCount,
                  state.inventory
                );
                return `
                  <button
                    class="pixel-button availability-button recipe-info-button ${
                      available ? "available" : "unavailable"
                    } ${this.selectedRecipe === id ? "selected" : ""}"
                    data-recipe="${id}"
                    aria-disabled="${available ? "false" : "true"}"
                    title="Inspect ${escapeHtml(item.label)} ingredients and cooking time"
                  ><span>${item.icon} ${escapeHtml(item.shortLabel)}</span><small>×${Number(
                    state.inventory[id] || 0
                  )}</small></button>
                `;
              })
              .join("")}
          </div>
          <div class="compact-buttons three-column batch-buttons">
            ${[1, 2, 3]
              .map((batch) => {
                const available = this.hasRecipeIngredients(
                  this.selectedRecipe,
                  batch,
                  state.inventory
                );
                return `
                  <button
                    class="pixel-button availability-button recipe-batch-info-button ${
                      available ? "available" : "unavailable"
                    } ${this.batchCount === batch ? "selected" : ""}"
                    data-batch="${batch}"
                    aria-disabled="${available ? "false" : "true"}"
                    title="Inspect ${batch}× ingredient requirements"
                  >${batch}×</button>
                `;
              })
              .join("")}
          </div>
        </section>

        <section class="hud-panel market-overlay">
          <div class="panel-heading">${basicMode ? "Basic Shop · Level I" : "Shop & Upgrade Tiers"}</div>
          <div class="recipe-tooltip-anchor ${recipeTooltipHtml ? "tooltip-open" : ""}">${recipeTooltipHtml}</div>
          <div class="shop-subheading">Seed packs</div>
          <div class="compact-buttons ${basicMode ? "two-column" : "three-column"} market-buttons seed-market-buttons">
            ${seedShopItems.map((item) => renderShopButton(item)).join("")}
          </div>
          <div class="shop-subheading upgrade-subheading">Upgrade tiers</div>
          <div class="compact-buttons three-column market-buttons upgrade-market-buttons">
            ${upgradeShopItems.map((item) => renderShopButton(item)).join("")}
          </div>
        </section>

        <div class="dashboard-lower-grid">
          <section class="hud-panel orders-overlay">
            <div class="panel-heading orders-panel-heading">
              <span>Orders</span>
              <span class="reputation-panel-badge" title="${escapeHtml(
                reputation.label || "Reputation"
              )}. Reputation only increases when you complete orders; expired orders never reduce it.">⭐ Rep Lv${Number(
                reputation.level || 0
              )} · +${Number(reputation.bonusPercent || 0)}%</span>
            </div>
            <div class="order-combo-progress">Combo ${Number(
              state.ordersCompleted || 0
            )} completed · ${escapeHtml(reputationProgressText)}</div>
            <div class="orders-list">
              ${
                state.orders.length > 0
                  ? [...state.orders]
                      .sort((a, b) => a.expiresAt - b.expiresAt)
                      .map((order) => {
                        const specialBonus = Number(order.bonusPercent || 0);
                        const reputationBonus = Number(
                          order.reputationBonusPercent || reputation.bonusPercent || 0
                        );
                        const totalPayout = Number(order.totalPayout || order.payout);
                        const customerType = CUSTOMER_TYPES[order.customerType]
                          ? order.customerType
                          : "localFamily";
                        const customer = CUSTOMER_TYPES[customerType];
                        const classes = [
                          "order-card",
                          `customer-order-${customerType}`,
                          order.expiresAt - now <= 20_000 ? "urgent-order" : "",
                          specialBonus > 0 ? "special-deal-order" : ""
                        ]
                          .filter(Boolean)
                          .join(" ");

                        return `
                          <div class="${classes}">
                            <div class="order-customer-row">
                              <span class="customer-type-badge customer-${customerType}" title="${escapeHtml(
                                customer.bonus
                              )}">${customer.icon} ${escapeHtml(customer.label)}</span>
                              <span class="order-time-left">${formatTime(
                                order.expiresAt - now
                              )}</span>
                            </div>
                            <span class="order-dish-name">${escapeHtml(
                              RECIPES[order.dish].shortLabel
                            )} ×${order.quantity}</span>
                            <strong class="order-payout">${formatMoney(
                              totalPayout
                            )}</strong>
                            <small class="order-bonus-row">${
                              reputationBonus > 0
                                ? `<b class="order-reputation-badge">⭐ +${reputationBonus}% REP</b>`
                                : ""
                            }${
                              specialBonus > 0
                                ? `<b class="order-deal-badge">+${specialBonus}% DEAL</b>`
                                : ""
                            }</small>
                          </div>
                        `;
                      })
                      .join("")
                  : '<div class="orders-empty">New orders arriving soon…</div>'
              }
            </div>
          </section>

          <section class="hud-panel leaderboard-overlay">
            <div class="panel-heading">Top 10</div>
            <div class="leaderboard-list">
              ${leaderboard
                .map(
                  (entry, index) => `
                    <div class="leader-row">
                      <span>${index + 1}</span>
                      <span title="${escapeHtml(entry.name)}">${escapeHtml(
                        entry.name
                      )}</span>
                      <strong>${formatMoney(entry.profit)}</strong>
                    </div>
                  `
                )
                .join("")}
            </div>
          </section>
        </div>
      </aside>

    `;
  }
}
