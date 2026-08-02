import Phaser from "phaser";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("BootScene");
  }

  preload() {
    const base = "assets/pixel";
    this.load.image("grass", `${base}/grass.png`);
    this.load.image("path", `${base}/path.png`);
    this.load.image("soil", `${base}/soil.png`);
    this.load.spritesheet("player-walk", `${base}/player-walk.png`, {
      frameWidth: 32,
      frameHeight: 32
    });
    this.load.image("tree", `${base}/tree.png`);
    this.load.image("apple-tree", `${base}/apple-tree.png`);
    this.load.image("bush", `${base}/bush.png`);
    this.load.image("kitchen", `${base}/kitchen.png`);
    this.load.image("market", `${base}/market.png`);
    this.load.image("build-pad", `${base}/build-pad.png`);
    for (const level of [1, 2, 3]) {
      this.load.image(`sprinkler-${level}`, `${base}/sprinkler-${level}.png`);
      this.load.image(`kitchen-upgrade-${level}`, `${base}/kitchen-upgrade-${level}.png`);
      this.load.image(`fishing-rod-${level}`, `${base}/fishing-rod-${level}.png`);
    }
    this.load.image("fence", `${base}/fence.png`);
    this.load.image("flower-patch", `${base}/flower-patch.png`);
    this.load.image("rock", `${base}/rock.png`);
    this.load.image("lily-pad", `${base}/lily-pad.png`);
    this.load.image("reeds", `${base}/reeds.png`);
    this.load.image("crate", `${base}/crate.png`);
    this.load.image("lamp", `${base}/lamp.png`);
    this.load.image("hay-bale", `${base}/hay-bale.png`);
    this.load.image("farm-sign", `${base}/farm-sign.png`);
    this.load.image("cobble", `${base}/cobble.png`);
    this.load.image("start-background", "assets/ui/start-background.jpg");
    this.load.audio("farm-bgm", "assets/audio/farmBackgroundMusicLoop.mp3");
    this.load.audio("fish-sfx", "assets/audio/fish.mp3");
    this.load.audio("kitchen-sfx", "assets/audio/kitchen.mp3");
    this.load.audio("market-sfx", "assets/audio/sellingMarket.mp3");
    this.load.audio("collect-sfx", "assets/audio/collect.mp3");
    this.load.audio("recipe-complete-sfx", "assets/audio/recipeComplete.mp3");
    this.load.audio("reel-sfx", "assets/audio/reel.mp3");
    this.load.audio("cheer-sfx", "assets/audio/cheer.mp3");
    this.load.spritesheet("carrot-crop", `${base}/carrot-crop.png`, {
      frameWidth: 32,
      frameHeight: 32
    });
    this.load.spritesheet("tomato-crop", `${base}/tomato-crop.png`, {
      frameWidth: 32,
      frameHeight: 32
    });
    this.load.spritesheet("wheat-crop", `${base}/wheat-crop.png`, {
      frameWidth: 32,
      frameHeight: 32
    });
    this.load.spritesheet("potato-crop", `${base}/potato-crop.png`, {
      frameWidth: 32,
      frameHeight: 32
    });
    this.load.spritesheet("strawberry-crop", `${base}/strawberry-crop.png`, {
      frameWidth: 32,
      frameHeight: 32
    });
  }

  create() {
    if (!this.anims.exists("farmer-walk")) {
      this.anims.create({
        key: "farmer-walk",
        frames: this.anims.generateFrameNumbers("player-walk", {
          start: 0,
          end: 3
        }),
        frameRate: 9,
        repeat: -1
      });
    }
    this.scene.start("StartScene");
  }
}
