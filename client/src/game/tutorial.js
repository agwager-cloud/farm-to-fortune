const TUTORIAL_DURATION_MS = 5 * 60_000;
const TUTORIAL_CUSTOMER_RULES = {
  tourist: {
    payoutMultiplier: 1.25,
    quantityRange: [1, 2],
    lifetimeRange: [30_000, 52_000],
    dishes: null
  },
  localFamily: {
    payoutMultiplier: 1.08,
    quantityRange: [2, 3],
    lifetimeRange: [70_000, 108_000],
    dishes: null
  },
  foodCritic: {
    payoutMultiplier: 1.45,
    quantityRange: [1, 1],
    lifetimeRange: [62_000, 92_000],
    dishes: [
      ["seafoodStew", 58],
      ["grilledFish", 42]
    ]
  },
  schoolCanteen: {
    payoutMultiplier: 1.12,
    quantityRange: [2, 3],
    lifetimeRange: [64_000, 98_000],
    dishes: [
      ["veggieSoup", 62],
      ["berryJam", 38]
    ]
  }
};

const TUTORIAL_CUSTOMER_WEIGHTS = [
  ["localFamily", 32],
  ["tourist", 26],
  ["schoolCanteen", 25],
  ["foodCritic", 17]
];

const TUTORIAL_REPUTATION_LEVELS = [
  { level: 0, minimumOrders: 0, bonusPercent: 0, label: "New Stall" },
  { level: 1, minimumOrders: 3, bonusPercent: 3, label: "Known Locally" },
  { level: 2, minimumOrders: 5, bonusPercent: 5, label: "Town Favourite" },
  { level: 3, minimumOrders: 8, bonusPercent: 8, label: "Farm Legend" }
];

const TUTORIAL_CROP_GROWTH_MS = 5_000;

const CROP_RULES = {
  carrot: {
    seedKey: "carrotSeed",
    produceKey: "carrot",
    baseYield: 2,
    seedCost: 10,
    seedPack: 3
  },
  tomato: {
    seedKey: "tomatoSeed",
    produceKey: "tomato",
    baseYield: 3,
    seedCost: 10,
    seedPack: 3
  },
  wheat: {
    seedKey: "wheatSeed",
    produceKey: "wheat",
    baseYield: 3,
    seedCost: 9,
    seedPack: 4
  },
  potato: {
    seedKey: "potatoSeed",
    produceKey: "potato",
    baseYield: 3,
    seedCost: 12,
    seedPack: 3
  },
  strawberry: {
    seedKey: "strawberrySeed",
    produceKey: "strawberry",
    baseYield: 2,
    seedCost: 14,
    seedPack: 3
  }
};

const RECIPE_RULES = {
  veggieSoup: {
    durationMs: 5_000,
    ingredients: { carrot: 2, tomato: 1 }
  },
  berryJam: {
    durationMs: 5_000,
    ingredients: { berry: 3 }
  },
  grilledFish: {
    durationMs: 6_000,
    ingredients: { fish: 2, tomato: 1 }
  },
  seafoodStew: {
    durationMs: 7_000,
    ingredients: { fish: 1, shrimp: 1, carrot: 1 }
  },
  bread: {
    durationMs: 4_000,
    ingredients: { wheat: 2 }
  },
  chips: {
    durationMs: 4_500,
    ingredients: { potato: 2 }
  },
  applePie: {
    durationMs: 7_000,
    ingredients: { apple: 2, wheat: 2 }
  },
  fishPie: {
    durationMs: 6_500,
    ingredients: { fish: 1, potato: 1, wheat: 1 }
  },
  strawberryJam: {
    durationMs: 6_000,
    ingredients: { strawberry: 2, berry: 1 }
  }
};

const ORDER_DISH_WEIGHTS = [
  ["veggieSoup", 34],
  ["berryJam", 25],
  ["grilledFish", 25],
  ["seafoodStew", 16]
];

const BASIC_CROP_IDS = new Set(["carrot", "tomato"]);
const BASIC_RECIPE_IDS = new Set([
  "veggieSoup",
  "berryJam",
  "grilledFish",
  "seafoodStew"
]);

const UPGRADE_RULES = {
  sprinkler: [30],
  kitchen: [25],
  fishingRod: [45]
};

export const TUTORIAL_STEPS = [
  {
    title: "1. Plant a carrot",
    text: "Keep Carrot selected and move beside an empty soil plot. When the action button changes to PLANT CARROT, press it."
  },
  {
    title: "2. Harvest the crop",
    text: "Wait for the carrot to finish growing. Stay beside the plot, then press HARVEST CARROT when that label appears. Tutorial crops grow in 5 seconds."
  },
  {
    title: "3. Learn the fishing minigame",
    text: "Walk to the wooden dock and press FISH. Press REEL only while the moving marker is inside the golden zone. Each accurate reel fills one hook circle. A miss lets the fish escape and locks fishing until the timer reaches zero. Successful anglers can cast again immediately. Bigger catches move faster and use smaller zones."
  },
  {
    title: "4. Cook Veggie Soup",
    text: "Hover over Soup with a mouse, or tap it on a touch screen, to inspect its ingredients and cooking time. Select Soup and 1×, walk beside the kitchen, then press COOK RECIPE. Watch the left kitchen window show the job and timer."
  },
  {
    title: "5. Complete the order",
    text: "When the soup is ready, walk beside the market and press DELIVER ORDERS. Every active order your cooked food can fill is delivered, and the market popup shows each payment and the grand total."
  },
  {
    title: "6. Reinvest your money",
    text: "Buy one Level I upgrade. The five-minute Basic Farm has only Sprinkler I, Kitchen I and Rod I."
  },
  {
    title: "Tutorial complete",
    text: "Use the remaining time to practise the five-minute Basic Farm: carrots, tomatoes, berries, fishing and the four original recipes. Customer types, reputation, deals and farm events still apply."
  }
];

export class TutorialModel {
  constructor(name = "Tutorial Player") {
    const now = Date.now();
    this.name = name;
    this.endAt = now + TUTORIAL_DURATION_MS;
    this.step = 0;
    this.ended = false;
    this.lastFishingCatchShrimp = false;
    this.state = {
      playerType: "farmer",
      startingCash: 100,
      revenue: 0,
      expenses: 0,
      money: 100,
      profit: 0,
      inventory: {
        carrotSeed: 5,
        tomatoSeed: 5,
        wheatSeed: 0,
        potatoSeed: 0,
        strawberrySeed: 0,
        carrot: 0,
        tomato: 1,
        wheat: 0,
        potato: 0,
        strawberry: 0,
        berry: 0,
        apple: 0,
        fish: 0,
        shrimp: 0,
        veggieSoup: 0,
        berryJam: 0,
        grilledFish: 0,
        seafoodStew: 0,
        bread: 0,
        chips: 0,
        applePie: 0,
        fishPie: 0,
        strawberryJam: 0
      },
      crops: new Map(),
      forageReadyAt: {
        "bush-1": now,
        "bush-2": now,
        "bush-3": now
      },
      orchardReadyAt: {
        "apple-tree-1": Number.MAX_SAFE_INTEGER,
        "apple-tree-2": Number.MAX_SAFE_INTEGER
      },
      fishingChallenge: null,
      fishingPenaltyUntil: 0,
      cooking: null,
      orders: [
        {
          id: "tutorial-order",
          customerType: "localFamily",
          dish: "veggieSoup",
          quantity: 1,
          customerBonusPercent: 8,
          payout: 55,
          createdAt: now,
          expiresAt: this.endAt
        }
      ],
      nextOrderAt: now + 12_000,
      ordersCompleted: 0,
      reputationBonusEarned: 0,
      customerOrdersCompleted: {
        tourist: 0,
        localFamily: 0,
        foodCritic: 0,
        schoolCanteen: 0
      },
      buildings: {
        sprinkler: 0,
        kitchen: 0,
        fishingRod: 0
      }
    };
  }

  act(message) {
    if (this.ended) {
      return { ok: false, message: "The five-minute tutorial has finished." };
    }

    const now = Date.now();
    const action = String(message.action || "");

    switch (action) {
      case "plant": {
        const plotId = String(message.plotId || "");
        const crop = String(message.crop || "");
        const rule = CROP_RULES[crop];
        if (!/^plot-[1-8]$/.test(plotId) || !rule || !BASIC_CROP_IDS.has(crop)) {
          return { ok: false, message: "Choose a valid crop plot." };
        }
        if (this.step === 0 && crop !== "carrot") {
          return {
            ok: false,
            message: "For the first tutorial task, select Carrot."
          };
        }
        if (this.state.crops.has(plotId)) {
          return { ok: false, message: "That plot is already occupied." };
        }
        if (this.state.inventory[rule.seedKey] < 1) {
          return { ok: false, message: `You need more ${crop} seeds.` };
        }

        this.state.inventory[rule.seedKey] -= 1;
        this.state.crops.set(plotId, {
          plotId,
          crop,
          plantedAt: now,
          readyAt: now + TUTORIAL_CROP_GROWTH_MS
        });
        if (this.step === 0) this.step = 1;
        return { ok: true, message: `${crop} planted. Watch its growth stages.` };
      }

      case "harvest": {
        const plotId = String(message.plotId || "");
        const cropState = this.state.crops.get(plotId);
        if (!cropState) {
          return { ok: false, message: "There is nothing to harvest." };
        }
        if (now < cropState.readyAt) {
          return { ok: false, message: "That crop is still growing." };
        }

        const rule = CROP_RULES[cropState.crop];
        const bonus = Math.max(0, Number(this.state.buildings.sprinkler || 0));
        this.state.inventory[rule.produceKey] += rule.baseYield + bonus;
        this.state.crops.delete(plotId);
        if (this.step === 1 && cropState.crop === "carrot") this.step = 2;
        return {
          ok: true,
          message: `Harvested ${rule.baseYield + bonus} ${cropState.crop}.`
        };
      }

      case "forage": {
        const bushId = String(message.bushId || "");
        const readyAt = this.state.forageReadyAt[bushId] || 0;
        if (now < readyAt) {
          return { ok: false, message: "Those berries have not regrown yet." };
        }
        this.state.inventory.berry += 2;
        this.state.forageReadyAt[bushId] = now + 8_000;
        return { ok: true, message: "Collected 2 berries for jam." };
      }

      case "forageApples": {
        return {
          ok: false,
          message: "Apple trees are decorative in the five-minute Basic Farm tutorial."
        };
      }

      case "startFishing": {
        if (this.state.fishingChallenge) {
          return { ok: false, message: "Finish the current fishing attempt first." };
        }
        if (now < Number(this.state.fishingPenaltyUntil || 0)) {
          const seconds = Math.max(
            1,
            Math.ceil((this.state.fishingPenaltyUntil - now) / 1000)
          );
          return {
            ok: false,
            message: `The fish are wary after the missed catch. Try again in ${seconds}s.`
          };
        }

        this.lastFishingCatchShrimp = !this.lastFishingCatchShrimp;
        const rodLevel = Math.max(0, Number(this.state.buildings.fishingRod || 0));
        const rodTargetBonuses = [0, 0.1, 0.18, 0.25];
        const baseTargetWidth = this.lastFishingCatchShrimp ? 32 : 26;
        const challenge = {
          id: `tutorial-fishing-${now}`,
          label: this.lastFishingCatchShrimp ? "Double Catch" : "Seafood Catch",
          fish: this.lastFishingCatchShrimp ? 2 : 1,
          shrimp: this.lastFishingCatchShrimp ? 0 : 1,
          requiredHits: this.lastFishingCatchShrimp ? 2 : 3,
          targetWidth: Math.round(
            baseTargetWidth * (1 + Number(rodTargetBonuses[rodLevel] || 0))
          ),
          durationMs: 9_000,
          markerSpeed: rodLevel >= 3 ? 61 : 68,
          allowedMisses: rodLevel >= 2 ? 1 : 0,
          startedAt: now
        };
        this.state.fishingChallenge = challenge;
        return {
          ok: true,
          message: "A fish is on the line! Time each reel inside the golden catch zone.",
          challenge: { ...challenge }
        };
      }

      case "resolveFishing": {
        const challenge = this.state.fishingChallenge;
        if (!challenge || challenge.id !== String(message.challengeId || "")) {
          return { ok: false, message: "That fishing attempt is no longer active." };
        }

        const success = Boolean(message.success);
        this.state.fishingChallenge = null;
        if (!success) {
          this.state.fishingPenaltyUntil = Math.max(
            Number(this.state.fishingPenaltyUntil || 0),
            Number(challenge.startedAt || now) + Number(challenge.durationMs || 9_000)
          );
          return {
            ok: true,
            message: "The fish got away. The fishing timer must finish before another cast."
          };
        }

        this.state.fishingPenaltyUntil = 0;
        this.state.inventory.fish += challenge.fish;
        this.state.inventory.shrimp += challenge.shrimp;
        if (this.step === 2) this.step = 3;
        return {
          ok: true,
          message: "Amazing catch! Seafood recipes usually earn more money.",
          catch: {
            fish: challenge.fish,
            shrimp: challenge.shrimp,
            label: challenge.label
          }
        };
      }

      case "startCooking": {
        const recipe = String(message.recipe || "");
        const batches = Math.max(1, Math.min(3, Number(message.batches) || 1));
        const rule = RECIPE_RULES[recipe];
        if (!rule || !BASIC_RECIPE_IDS.has(recipe)) {
          return {
            ok: false,
            message: "The Basic Farm tutorial only uses Soup, Jam, Grilled Fish and Seafood Stew."
          };
        }
        if (this.step === 3 && (recipe !== "veggieSoup" || batches !== 1)) {
          return {
            ok: false,
            message: "For this tutorial task, select Soup and the 1× batch."
          };
        }
        if (this.state.cooking) {
          return { ok: false, message: "The kitchen is already cooking." };
        }

        for (const [ingredient, quantity] of Object.entries(rule.ingredients)) {
          if (this.state.inventory[ingredient] < quantity * batches) {
            return {
              ok: false,
              message: `Not enough ${ingredient} for ${batches} batch(es).`
            };
          }
        }

        for (const [ingredient, quantity] of Object.entries(rule.ingredients)) {
          this.state.inventory[ingredient] -= quantity * batches;
        }

        const kitchenLevel = Math.max(0, Number(this.state.buildings.kitchen || 0));
        const multiplier = Math.max(0.7, 1 - kitchenLevel * 0.1);
        const outputBatches = kitchenLevel >= 3 && batches === 3 ? 4 : batches;
        this.state.cooking = {
          recipe,
          batches,
          outputBatches,
          readyAt: now + Math.round(rule.durationMs * batches * multiplier)
        };
        if (this.step === 3 && recipe === "veggieSoup") this.step = 4;
        return { ok: true, message: "Cooking started. You can move while it cooks." };
      }

      case "fulfillBestOrder": {
        const deliveries = [];

        while (true) {
          const reputation = this.getReputation();
          const order = this.state.orders
            .filter(
              (candidate) =>
                candidate.expiresAt > now &&
                this.state.inventory[candidate.dish] >= candidate.quantity
            )
            .map((candidate) => {
              const reputationBonusAmount = Math.max(
                0,
                Math.round(candidate.payout * (reputation.bonusPercent / 100))
              );
              return {
                order: candidate,
                reputationBonusAmount,
                totalPayout: candidate.payout + reputationBonusAmount
              };
            })
            .sort((a, b) => b.totalPayout - a.totalPayout)[0];

          if (!order) break;

          const customerType = TUTORIAL_CUSTOMER_RULES[order.order.customerType]
            ? order.order.customerType
            : "localFamily";
          this.state.inventory[order.order.dish] -= order.order.quantity;
          this.state.revenue += order.totalPayout;
          this.state.reputationBonusEarned += order.reputationBonusAmount;
          this.state.ordersCompleted += 1;
          this.state.customerOrdersCompleted[customerType] += 1;
          this.state.orders = this.state.orders.filter(
            (candidate) => candidate.id !== order.order.id
          );
          deliveries.push({
            orderId: order.order.id,
            customerType,
            dish: order.order.dish,
            quantity: order.order.quantity,
            payout: order.totalPayout,
            reputationBonusAmount: order.reputationBonusAmount,
            dealBonusAmount: 0
          });
        }

        if (deliveries.length === 0) {
          return { ok: false, message: "You do not have enough food for an active order yet." };
        }

        if (this.state.orders.length === 0) {
          this.state.nextOrderAt = Math.min(this.state.nextOrderAt, now + 3_000);
        }
        this.recalculateMoney();
        if (this.step === 4) this.step = 5;
        const grandTotal = deliveries.reduce((sum, delivery) => sum + delivery.payout, 0);
        return {
          ok: true,
          message: `${deliveries.length} order${deliveries.length === 1 ? "" : "s"} delivered for $${grandTotal}.`,
          deliveries,
          grandTotal
        };
      }

      case "buySeeds": {
        const crop = String(message.crop || "");
        const rule = CROP_RULES[crop];
        if (!rule || !BASIC_CROP_IDS.has(crop)) {
          return {
            ok: false,
            message: "The Basic Farm shop only sells carrot and tomato seeds."
          };
        }
        if (this.state.money < rule.seedCost) {
          return { ok: false, message: "You do not have enough money." };
        }
        this.state.expenses += rule.seedCost;
        this.state.inventory[rule.seedKey] += rule.seedPack;
        this.recalculateMoney();
        return {
          ok: true,
          message: `Bought ${rule.seedPack} ${crop} seeds for $${rule.seedCost}.`
        };
      }

      case "buyBuilding": {
        const building = String(message.building || "");
        const tiers = UPGRADE_RULES[building];
        if (!tiers) return { ok: false, message: "Choose a valid upgrade." };

        const currentLevel = Math.max(0, Number(this.state.buildings[building] || 0));
        const cost = tiers[currentLevel];
        if (!cost) {
          return { ok: false, message: "That upgrade is already at its maximum tier." };
        }
        if (this.state.money < cost) {
          return { ok: false, message: `You need $${cost} for the next tier.` };
        }

        this.state.expenses += cost;
        this.state.buildings[building] = currentLevel + 1;
        this.recalculateMoney();
        if (this.step === 5) this.step = 6;
        const labels = {
          sprinkler: "Sprinkler",
          kitchen: "Kitchen",
          fishingRod: "Fishing Rod"
        };
        return {
          ok: true,
          message: `${labels[building]} upgraded to tier ${currentLevel + 1}.`
        };
      }

      default:
        return { ok: false, message: "That tutorial action is unavailable." };
    }
  }

  tick() {
    const now = Date.now();
    const notices = [];

    if (this.state.cooking && now >= this.state.cooking.readyAt) {
      const completed = this.state.cooking;
      this.state.inventory[completed.recipe] += Number(
        completed.outputBatches || completed.batches
      );
      this.state.cooking = null;
      notices.push("Cooking complete. Take the food to the market.");
    }

    this.state.orders = this.state.orders.filter((order) => order.expiresAt > now);

    if (now >= this.state.nextOrderAt) {
      const availableSlots = Math.max(0, 5 - this.state.orders.length);
      if (availableSlots > 0) {
        const incomingCount = Math.min(availableSlots, this.randomInt(1, 2));
        for (let index = 0; index < incomingCount; index += 1) {
          this.state.orders.push(this.createIncomingOrder(now, index));
        }
        notices.push(`${incomingCount} new customer order${incomingCount === 1 ? "" : "s"} arrived.`);
      }
      this.state.nextOrderAt = now + this.randomInt(10_000, 17_000);
    }

    if (this.state.orders.length === 0) {
      this.state.nextOrderAt = Math.min(this.state.nextOrderAt, now + 3_000);
    }

    this.state.orders.sort((a, b) => a.expiresAt - b.expiresAt);

    if (!this.ended && now >= this.endAt) {
      this.ended = true;
      notices.push("Five-minute tutorial complete.");
    }

    return notices;
  }

  createIncomingOrder(now, index = 0) {
    const customerType = this.weightedChoice(TUTORIAL_CUSTOMER_WEIGHTS);
    const customer = TUTORIAL_CUSTOMER_RULES[customerType];
    const dishWeights = customer.dishes || ORDER_DISH_WEIGHTS;
    const dish = this.weightedChoice(dishWeights);
    const quantity = this.randomInt(
      customer.quantityRange[0],
      customer.quantityRange[1]
    );
    const baseValues = {
      veggieSoup: 42,
      berryJam: 36,
      grilledFish: 58,
      seafoodStew: 74,
      bread: 30,
      chips: 39,
      applePie: 68,
      fishPie: 72,
      strawberryJam: 52
    };
    const basePayout = baseValues[dish] * quantity + this.randomInt(4, 18);
    const customerBonusPercent = Math.round(
      (customer.payoutMultiplier - 1) * 100
    );
    const payout =
      basePayout + Math.round(basePayout * (customerBonusPercent / 100));
    const pantryBonus = Number(this.state.buildings.kitchen || 0) >= 1 ? 20_000 : 0;
    return {
      id: `tutorial-order-${now}-${index}-${Math.random().toString(16).slice(2)}`,
      customerType,
      dish,
      quantity,
      customerBonusPercent,
      payout,
      createdAt: now,
      expiresAt:
        now +
        this.randomInt(customer.lifetimeRange[0], customer.lifetimeRange[1]) +
        pantryBonus +
        index * this.randomInt(3_000, 7_000)
    };
  }

  getReputation() {
    const completed = Math.max(0, Number(this.state.ordersCompleted || 0));
    return [...TUTORIAL_REPUTATION_LEVELS]
      .reverse()
      .find((level) => completed >= level.minimumOrders) || TUTORIAL_REPUTATION_LEVELS[0];
  }

  randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  weightedChoice(entries) {
    const totalWeight = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = this.randomInt(1, totalWeight);
    for (const [value, weight] of entries) {
      roll -= weight;
      if (roll <= 0) return value;
    }
    return entries[0][0];
  }

  snapshot() {
    const now = Date.now();
    return {
      serverNow: now,
      receivedAt: now,
      endAt: this.endAt,
      durationMinutes: 5,
      basicMode: true,
      rank: 1,
      leaderboard: [
        {
          playerId: "tutorial-player",
          name: this.name,
          profit: this.state.profit,
          revenue: this.state.revenue,
          expenses: this.state.expenses,
          ordersCompleted: this.state.ordersCompleted
        }
      ],
      state: {
        playerType: this.state.playerType,
        money: this.state.money,
        revenue: this.state.revenue,
        expenses: this.state.expenses,
        profit: this.state.profit,
        inventory: { ...this.state.inventory },
        crops: [...this.state.crops.values()].map((crop) => ({ ...crop })),
        forageReadyAt: { ...this.state.forageReadyAt },
        orchardReadyAt: { ...this.state.orchardReadyAt },
        fishingActive: Boolean(this.state.fishingChallenge),
        fishingPenaltyUntil: Number(this.state.fishingPenaltyUntil || 0),
        cooking: this.state.cooking ? { ...this.state.cooking } : null,
        cooking2: this.state.cooking2 ? { ...this.state.cooking2 } : null,
        orders: [...this.state.orders]
          .sort((a, b) => a.expiresAt - b.expiresAt)
          .map((order) => {
            const reputation = this.getReputation();
            const reputationBonusAmount = Math.max(
              0,
              Math.round(order.payout * (reputation.bonusPercent / 100))
            );
            return {
              ...order,
              reputationLevel: reputation.level,
              reputationBonusPercent: reputation.bonusPercent,
              reputationBonusAmount,
              totalPayout: order.payout + reputationBonusAmount
            };
          }),
        ordersCompleted: this.state.ordersCompleted,
        reputation: { ...this.getReputation() },
        reputationBonusEarned: this.state.reputationBonusEarned,
        customerOrdersCompleted: { ...this.state.customerOrdersCompleted },
        buildings: { ...this.state.buildings }
      },
      tutorial: {
        step: this.step,
        ended: this.ended
      }
    };
  }


  recalculateMoney() {
    this.state.money =
      this.state.startingCash + this.state.revenue - this.state.expenses;
    this.state.profit = this.state.revenue - this.state.expenses;
  }
}
