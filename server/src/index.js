import http from "node:http";
import crypto from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 10000);
const MAX_PLAYERS = Math.min(
  40,
  Math.max(2, Number(process.env.MAX_PLAYERS || 40))
);
const VALID_DURATIONS = new Set([5, 10, 20]);
const DEFAULT_PLAYER_TYPE = "farmer";
const PLAYER_TYPE_RULES = {
  farmer: { cropDurationMultiplier: 0.92 },
  chef: { cookingDurationMultiplier: 0.92 },
  fisher: { fishingTargetMultiplier: 1.1 },
  merchant: { orderPayoutMultiplier: 1.04 },
  forager: { forageDurationMultiplier: 0.8, orchardDurationMultiplier: 0.8 }
};
const UPGRADE_RULES = {
  sprinkler: [
    { cost: 30, label: "Sprinkler I" },
    { cost: 70, label: "Sprinkler II" },
    { cost: 120, label: "Irrigation III" }
  ],
  kitchen: [
    { cost: 25, label: "Kitchen I" },
    { cost: 45, label: "Kitchen II" },
    { cost: 110, label: "Kitchen III" }
  ],
  fishingRod: [
    { cost: 45, label: "Rod I" },
    { cost: 65, label: "Rod II" },
    { cost: 110, label: "Rod III" }
  ]
};
const FISHING_TIERS = [
  {
    maxRoll: 42,
    label: "Quick Catch",
    fish: 1,
    shrimp: 0,
    requiredHits: 2,
    targetWidth: 30,
    durationMs: 8_000,
    markerSpeed: 72
  },
  {
    maxRoll: 72,
    label: "Double Catch",
    fish: 2,
    shrimp: 0,
    requiredHits: 3,
    targetWidth: 24,
    durationMs: 8_500,
    markerSpeed: 80
  },
  {
    maxRoll: 90,
    label: "Seafood Catch",
    fish: 1,
    shrimp: 1,
    requiredHits: 3,
    targetWidth: 21,
    durationMs: 9_000,
    markerSpeed: 86
  },
  {
    maxRoll: 98,
    label: "Big Fish School",
    fish: 3,
    shrimp: 0,
    requiredHits: 4,
    targetWidth: 18,
    durationMs: 9_500,
    markerSpeed: 94
  },
  {
    maxRoll: 100,
    label: "Legendary Haul",
    fish: 2,
    shrimp: 1,
    requiredHits: 4,
    targetWidth: 16,
    durationMs: 10_000,
    markerSpeed: 100
  }
];
const rooms = new Map();
const socketMeta = new WeakMap();

const CROP_RULES = {
  carrot: {
    seedKey: "carrotSeed",
    produceKey: "carrot",
    growMs: 12_000,
    baseYield: 2,
    seedCost: 10,
    seedPack: 3
  },
  tomato: {
    seedKey: "tomatoSeed",
    produceKey: "tomato",
    growMs: 18_000,
    baseYield: 3,
    seedCost: 10,
    seedPack: 3
  },
  wheat: {
    seedKey: "wheatSeed",
    produceKey: "wheat",
    growMs: 10_000,
    baseYield: 3,
    seedCost: 9,
    seedPack: 4
  },
  potato: {
    seedKey: "potatoSeed",
    produceKey: "potato",
    growMs: 16_000,
    baseYield: 3,
    seedCost: 12,
    seedPack: 3
  },
  strawberry: {
    seedKey: "strawberrySeed",
    produceKey: "strawberry",
    growMs: 22_000,
    baseYield: 2,
    seedCost: 14,
    seedPack: 3
  }
};

const RECIPE_RULES = {
  veggieSoup: {
    durationMs: 8_000,
    ingredients: { carrot: 2, tomato: 1 }
  },
  berryJam: {
    durationMs: 10_000,
    ingredients: { berry: 3 }
  },
  grilledFish: {
    durationMs: 12_000,
    ingredients: { fish: 2, tomato: 1 }
  },
  seafoodStew: {
    durationMs: 14_000,
    ingredients: { fish: 1, shrimp: 1, carrot: 1 }
  },
  bread: {
    durationMs: 6_000,
    ingredients: { wheat: 2 }
  },
  chips: {
    durationMs: 7_000,
    ingredients: { potato: 2 }
  },
  applePie: {
    durationMs: 13_000,
    ingredients: { apple: 2, wheat: 2 }
  },
  fishPie: {
    durationMs: 12_000,
    ingredients: { fish: 1, potato: 1, wheat: 1 }
  },
  strawberryJam: {
    durationMs: 11_000,
    ingredients: { strawberry: 2, berry: 1 }
  }
};

const ORDER_BASE_VALUES = {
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

const DISH_LABELS = {
  veggieSoup: "Veggie Soup",
  berryJam: "Berry Jam",
  grilledFish: "Grilled Fish",
  seafoodStew: "Seafood Stew",
  bread: "Bread",
  chips: "Chips",
  applePie: "Apple Pie",
  fishPie: "Fish Pie",
  strawberryJam: "Strawberry Jam"
};

const ORDER_DISH_WEIGHTS = [
  ["veggieSoup", 18],
  ["berryJam", 12],
  ["bread", 15],
  ["chips", 14],
  ["grilledFish", 13],
  ["strawberryJam", 10],
  ["applePie", 8],
  ["fishPie", 7],
  ["seafoodStew", 3]
];

const BASIC_CROP_IDS = new Set(["carrot", "tomato"]);
const BASIC_RECIPE_IDS = new Set([
  "veggieSoup",
  "berryJam",
  "grilledFish",
  "seafoodStew"
]);
const BASIC_ORDER_DISH_WEIGHTS = [
  ["veggieSoup", 34],
  ["berryJam", 25],
  ["grilledFish", 25],
  ["seafoodStew", 16]
];
const BASIC_CUSTOMER_DISHES = {
  tourist: BASIC_ORDER_DISH_WEIGHTS,
  localFamily: BASIC_ORDER_DISH_WEIGHTS,
  foodCritic: [
    ["seafoodStew", 58],
    ["grilledFish", 42]
  ],
  schoolCanteen: [
    ["veggieSoup", 62],
    ["berryJam", 38]
  ]
};

function isBasicRoom(room) {
  return Number(room?.durationMinutes || 0) === 5;
}

const CUSTOMER_TYPE_WEIGHTS = [
  ["localFamily", 32],
  ["tourist", 26],
  ["schoolCanteen", 25],
  ["foodCritic", 17]
];

const CUSTOMER_RULES = {
  tourist: {
    label: "Tourist",
    icon: "🧳",
    payoutMultiplier: 1.25,
    quantityRange: [1, 2],
    lifetimeRange: [30_000, 52_000],
    dishes: ORDER_DISH_WEIGHTS
  },
  localFamily: {
    label: "Local Family",
    icon: "👪",
    payoutMultiplier: 1.08,
    quantityRange: [2, 3],
    lifetimeRange: [70_000, 108_000],
    dishes: ORDER_DISH_WEIGHTS
  },
  foodCritic: {
    label: "Food Critic",
    icon: "🧐",
    payoutMultiplier: 1.45,
    quantityRange: [1, 1],
    lifetimeRange: [62_000, 92_000],
    dishes: [
      ["applePie", 24],
      ["fishPie", 24],
      ["seafoodStew", 20],
      ["grilledFish", 18],
      ["strawberryJam", 14]
    ]
  },
  schoolCanteen: {
    label: "School Canteen",
    icon: "🏫",
    payoutMultiplier: 1.12,
    quantityRange: [2, 3],
    lifetimeRange: [64_000, 98_000],
    dishes: [
      ["veggieSoup", 30],
      ["bread", 27],
      ["chips", 25],
      ["berryJam", 18]
    ]
  }
};

const REPUTATION_LEVELS = [
  { level: 0, minimumOrders: 0, bonusPercent: 0, label: "New Stall" },
  { level: 1, minimumOrders: 3, bonusPercent: 3, label: "Known Locally" },
  { level: 2, minimumOrders: 5, bonusPercent: 5, label: "Town Favourite" },
  { level: 3, minimumOrders: 8, bonusPercent: 8, label: "Farm Legend" }
];

const PERFORMANCE_AWARD_RULES = [
  { id: "masterFarmer", stat: "cropsHarvested" },
  { id: "topChef", stat: "dishesCooked" },
  { id: "expertFisher", stat: "seafoodCaught" },
  { id: "customerFavourite", stat: "ordersCompleted" },
  { id: "smartInvestor", stat: "upgradesPurchased" },
  { id: "bestReputation", stat: "ordersCompleted" }
];

const GLOBAL_DEAL_TEMPLATES = [
  {
    dish: "veggieSoup",
    headline: "Rainy-Day Soup Rush!",
    reason: "A sudden downpour has everyone ordering something warm."
  },
  {
    dish: "veggieSoup",
    headline: "Community Kitchen Call!",
    reason: "Local volunteers need hearty meals before the next shift."
  },
  {
    dish: "berryJam",
    headline: "Bakery Jam Shortage!",
    reason: "The town bakery sold out before the morning crowd arrived."
  },
  {
    dish: "berryJam",
    headline: "Picnic Basket Bonanza!",
    reason: "A surprise school picnic has created a rush for sweet spreads."
  },
  {
    dish: "grilledFish",
    headline: "Lakeside Festival Feast!",
    reason: "Festival visitors are queuing for freshly grilled fish."
  },
  {
    dish: "grilledFish",
    headline: "Fishing Club Celebration!",
    reason: "The local fishing club is celebrating a record day on the lake."
  },
  {
    dish: "seafoodStew",
    headline: "Harbour Crew Supper!",
    reason: "Hungry dock workers have ordered hot seafood stew for the whole crew."
  },
  {
    dish: "seafoodStew",
    headline: "Chef's Seafood Showcase!",
    reason: "A visiting chef is featuring the town's richest seafood dish."
  },
  {
    dish: "bread",
    headline: "Breakfast Bread Rush!",
    reason: "The town café needs fresh loaves before the morning crowd arrives."
  },
  {
    dish: "chips",
    headline: "Match-Day Chip Orders!",
    reason: "A local sports crowd is looking for hot, crispy snacks."
  },
  {
    dish: "applePie",
    headline: "Country Pie Competition!",
    reason: "Judges are paying premium prices for orchard-fresh apple pies."
  },
  {
    dish: "fishPie",
    headline: "Harbour Pie Special!",
    reason: "The waterfront café has sold out of its popular fish pie."
  },
  {
    dish: "strawberryJam",
    headline: "Strawberry Preserve Rush!",
    reason: "Gift baskets need jars of fresh strawberry jam before closing time."
  }
];

const FARM_EVENT_TEMPLATES = [
  {
    type: "springRain",
    weight: 22,
    positive: true,
    icon: "🌧️",
    headline: "Spring Rain",
    message: "Every planted crop receives five seconds of instant growth.",
    durationMs: 24_000
  },
  {
    type: "bumperBerry",
    weight: 18,
    positive: true,
    icon: "🫐",
    headline: "Bumper Berry Season",
    message: "Berry bushes provide double berries while this event is active.",
    durationMs: 45_000
  },
  {
    type: "calmWaters",
    weight: 18,
    positive: true,
    icon: "🎣",
    headline: "Calm Waters",
    message: "Fishing target zones are 25% wider for a limited time.",
    durationMs: 42_000
  },
  {
    type: "kitchenRush",
    weight: 18,
    positive: true,
    icon: "🍳",
    headline: "Kitchen Rush",
    message: "Current and newly started recipes cook 20% faster.",
    durationMs: 45_000
  },
  {
    type: "harvestFestival",
    weight: 14,
    positive: true,
    icon: "🎉",
    headline: "Harvest Festival",
    message: "Every crop harvested during the festival gains one bonus crop.",
    durationMs: 45_000
  },
  {
    type: "seedShortage",
    weight: 6,
    positive: false,
    icon: "🌱",
    headline: "Seed Shortage",
    message: "Seed packs cost 25% more for a short time. Existing seeds are unaffected.",
    durationMs: 32_000
  },
  {
    type: "powerOutage",
    weight: 4,
    positive: false,
    icon: "⚡",
    headline: "Brief Power Outage",
    message: "Kitchens pause for twelve seconds, but all ingredients remain safe.",
    durationMs: 12_000
  }
];

const server = http.createServer((request, response) => {
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(
    JSON.stringify({
      service: "Farm to Fortune server",
      status: "online",
      rooms: rooms.size
    })
  );
});

const wss = new WebSocketServer({
  server,
  maxPayload: 32 * 1024
});

wss.on("connection", (socket) => {
  socket.isAlive = true;
  socket.on("pong", () => {
    socket.isAlive = true;
  });

  socket.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      send(socket, {
        type: "serverError",
        message: "Invalid message received."
      });
      return;
    }

    if (!message || typeof message.type !== "string") return;
    handleMessage(socket, message);
  });

  socket.on("close", () => {
    removeSocketFromRoom(socket);
  });

  send(socket, {
    type: "serverHello",
    maxPlayers: MAX_PLAYERS,
    serverTime: Date.now()
  });
});

function handleMessage(socket, message) {
  if (message.type === "clientPing") {
    send(socket, { type: "serverPong", at: Date.now() });
    return;
  }

  if (message.type === "createRoom") {
    createRoom(socket, message);
    return;
  }

  if (message.type === "joinRoom") {
    joinRoom(socket, message);
    return;
  }

  const meta = socketMeta.get(socket);
  const room = meta ? rooms.get(meta.roomCode) : null;

  if (!meta || !room) {
    send(socket, {
      type: "serverError",
      message: "Join a room before sending game commands."
    });
    return;
  }

  switch (message.type) {
    case "setDuration":
      setDuration(socket, room, meta, message);
      break;
    case "setPlayerType":
      setPlayerType(socket, room, meta, message);
      break;
    case "removePlayer":
      removePlayerByHost(socket, room, meta, message);
      break;
    case "startGame":
      startGame(socket, room, meta);
      break;
    case "gameAction":
      handleGameAction(socket, room, meta, message);
      break;
    case "returnToLobby":
      returnToLobby(socket, room, meta);
      break;
    default:
      break;
  }
}

function createRoom(socket, message) {
  if (socketMeta.has(socket)) {
    send(socket, {
      type: "serverError",
      message: "This connection is already in a room."
    });
    return;
  }

  const name = cleanName(message.name);
  if (!name) {
    send(socket, {
      type: "serverError",
      message: "Enter a valid player name."
    });
    return;
  }

  const roomCode = generateRoomCode();
  const playerId = crypto.randomUUID();
  const player = {
    id: playerId,
    name,
    socket,
    joinedAt: Date.now(),
    playerType: DEFAULT_PLAYER_TYPE
  };
  const room = {
    code: roomCode,
    hostId: playerId,
    phase: "lobby",
    durationMinutes: 5,
    players: new Map([[playerId, player]]),
    gameStates: new Map(),
    startedAt: 0,
    endAt: 0,
    lastSnapshotAt: 0,
    activeDeal: null,
    nextDealAt: 0,
    lastDealDish: null,
    activeFarmEvent: null,
    nextFarmEventAt: 0,
    lastFarmEventType: null,
    removedNames: new Set()
  };

  rooms.set(roomCode, room);
  socketMeta.set(socket, { roomCode, playerId });
  sendJoined(socket, room, player);
  broadcastRoomState(room);
}

function joinRoom(socket, message) {
  if (socketMeta.has(socket)) {
    send(socket, {
      type: "serverError",
      message: "This connection is already in a room."
    });
    return;
  }

  const roomCode = String(message.roomCode || "").trim();
  const room = rooms.get(roomCode);
  const name = cleanName(message.name);

  if (!room) {
    send(socket, {
      type: "serverError",
      message: "That room could not be found."
    });
    return;
  }

  if (!name) {
    send(socket, {
      type: "serverError",
      message: "Enter a valid player name."
    });
    return;
  }

  if (room.removedNames?.has(normalizeName(name))) {
    send(socket, {
      type: "serverError",
      message: "You were removed from this room. Change your player name before rejoining."
    });
    return;
  }

  if (room.phase === "results") {
    send(socket, {
      type: "serverError",
      message: "That match has finished. Wait for the host to return to the lobby."
    });
    return;
  }

  if (room.players.size >= MAX_PLAYERS) {
    send(socket, {
      type: "serverError",
      message: "That room is full."
    });
    return;
  }

  const duplicate = [...room.players.values()].some(
    (player) => player.name.toLocaleLowerCase() === name.toLocaleLowerCase()
  );

  if (duplicate) {
    send(socket, {
      type: "serverError",
      message: "That exact player name is already in the room."
    });
    return;
  }

  const playerId = crypto.randomUUID();
  const player = {
    id: playerId,
    name,
    socket,
    joinedAt: Date.now(),
    playerType: DEFAULT_PLAYER_TYPE
  };
  room.players.set(playerId, player);
  socketMeta.set(socket, { roomCode, playerId });

  if (room.phase === "game") {
    room.gameStates.set(
      playerId,
      createPlayerState(room, playerId, player.name, Date.now(), player.playerType)
    );
  }

  sendJoined(socket, room, player);
  broadcastRoomState(room);
}

function removePlayerByHost(socket, room, meta, message) {
  if (room.hostId !== meta.playerId) {
    send(socket, {
      type: "serverError",
      message: "Only the host can remove players."
    });
    return;
  }

  if (!new Set(["lobby", "game"]).has(room.phase)) return;

  const targetPlayerId = String(message.playerId || "");
  if (!targetPlayerId || targetPlayerId === room.hostId) {
    send(socket, {
      type: "serverError",
      message: "The host cannot remove themselves."
    });
    return;
  }

  const target = room.players.get(targetPlayerId);
  if (!target) {
    send(socket, {
      type: "serverError",
      message: "That player is no longer connected."
    });
    return;
  }

  room.removedNames ??= new Set();
  room.removedNames.add(normalizeName(target.name));
  room.players.delete(targetPlayerId);
  room.gameStates.delete(targetPlayerId);
  socketMeta.delete(target.socket);
  room.lastSnapshotAt = 0;

  send(target.socket, {
    type: "playerRemoved",
    roomCode: room.code,
    message: "The host removed you from the room. Change your player name before rejoining."
  });

  broadcastRoomState(room);
}

function setPlayerType(socket, room, meta, message) {
  if (room.phase !== "lobby") return;
  const player = room.players.get(meta.playerId);
  const playerType = String(message.playerType || "");

  if (!player || !PLAYER_TYPE_RULES[playerType]) {
    send(socket, {
      type: "serverError",
      message: "Choose a valid player type."
    });
    return;
  }

  player.playerType = playerType;
  broadcastRoomState(room);
}

function setDuration(socket, room, meta, message) {
  if (room.hostId !== meta.playerId || room.phase !== "lobby") return;
  const durationMinutes = Number(message.durationMinutes);

  if (!VALID_DURATIONS.has(durationMinutes)) {
    send(socket, {
      type: "serverError",
      message: "Choose a 5, 10 or 20 minute match."
    });
    return;
  }

  room.durationMinutes = durationMinutes;
  broadcastRoomState(room);
}

function startGame(socket, room, meta) {
  if (room.hostId !== meta.playerId) return;
  if (room.phase !== "lobby") return;
  if (room.players.size < 1) return;

  const now = Date.now();
  room.phase = "game";
  room.startedAt = now;
  room.endAt = now + room.durationMinutes * 60_000;
  room.gameStates.clear();
  room.participationAward = null;
  room.activeDeal = null;
  room.nextDealAt = now + randomInt(16_000, 26_000);
  room.lastDealDish = null;
  room.activeFarmEvent = null;
  room.nextFarmEventAt = now + randomInt(28_000, 42_000);
  room.lastFarmEventType = null;

  for (const player of room.players.values()) {
    room.gameStates.set(player.id, createPlayerState(room, player.id, player.name, now, player.playerType));
  }

  for (const player of room.players.values()) {
    send(player.socket, {
      type: "gameStarted",
      snapshot: createSnapshot(room, player.id)
    });
  }
}

function returnToLobby(socket, room, meta) {
  if (room.hostId !== meta.playerId || room.phase !== "results") return;
  room.phase = "lobby";
  room.gameStates.clear();
  room.startedAt = 0;
  room.endAt = 0;
  room.participationAward = null;
  room.activeDeal = null;
  room.nextDealAt = 0;
  room.lastDealDish = null;
  room.activeFarmEvent = null;
  room.nextFarmEventAt = 0;
  room.lastFarmEventType = null;
  broadcastRoomState(room);
}

function handleGameAction(socket, room, meta, message) {
  if (room.phase !== "game") return;
  const state = room.gameStates.get(meta.playerId);
  if (!state) return;

  const reject = (text) =>
    send(socket, { type: "actionRejected", message: text });

  switch (message.action) {
    case "plant": {
      const plotId = String(message.plotId || "");
      const crop = String(message.crop || "");
      const rule = CROP_RULES[crop];

      if (!/^plot-[1-8]$/.test(plotId) || !rule) return;
      if (isBasicRoom(room) && !BASIC_CROP_IDS.has(crop)) {
        reject("Five-minute Basic Farm matches only use carrot and tomato crops.");
        return;
      }
      if (state.crops.has(plotId)) {
        reject("That plot is already occupied.");
        return;
      }
      if (state.inventory[rule.seedKey] < 1) {
        reject(`You need more ${crop} seeds.`);
        return;
      }

      state.inventory[rule.seedKey] -= 1;
      const plantedAt = Date.now();
      const typeRule = PLAYER_TYPE_RULES[state.playerType] || {};
      const growthMultiplier = Number(typeRule.cropDurationMultiplier || 1);
      state.crops.set(plotId, {
        plotId,
        crop,
        plantedAt,
        readyAt: plantedAt + Math.round(rule.growMs * growthMultiplier)
      });
      break;
    }

    case "harvest": {
      const plotId = String(message.plotId || "");
      const cropState = state.crops.get(plotId);

      if (!cropState) {
        reject("There is nothing to harvest.");
        return;
      }
      if (Date.now() < cropState.readyAt) {
        reject("That crop is still growing.");
        return;
      }

      const rule = CROP_RULES[cropState.crop];
      const sprinklerBonus = Math.max(0, Number(state.buildings.sprinkler || 0));
      const festivalBonus = isFarmEventActive(room, "harvestFestival") ? 1 : 0;
      const harvestedAmount = rule.baseYield + sprinklerBonus + festivalBonus;
      state.inventory[rule.produceKey] += harvestedAmount;
      state.cropsHarvested += harvestedAmount;
      state.crops.delete(plotId);
      break;
    }

    case "forage": {
      const bushId = String(message.bushId || "");
      if (!/^bush-[1-3]$/.test(bushId)) return;
      const readyAt = state.forageReadyAt[bushId] || 0;

      if (Date.now() < readyAt) {
        reject("Those berries have not regrown yet.");
        return;
      }

      const berryYield = randomInt(1, 2);
      const eventMultiplier = isFarmEventActive(room, "bumperBerry") ? 2 : 1;
      state.inventory.berry += berryYield * eventMultiplier;
      const typeRule = PLAYER_TYPE_RULES[state.playerType] || {};
      const forageMultiplier = Number(typeRule.forageDurationMultiplier || 1);
      state.forageReadyAt[bushId] = Date.now() + Math.round(15_000 * forageMultiplier);
      break;
    }

    case "forageApples": {
      const treeId = String(message.treeId || "");
      if (!/^apple-tree-[1-2]$/.test(treeId)) return;
      if (isBasicRoom(room)) {
        reject("Apple trees are decorative during five-minute Basic Farm matches.");
        return;
      }
      const readyAt = state.orchardReadyAt[treeId] || 0;

      if (Date.now() < readyAt) {
        reject("That apple tree has not grown new fruit yet.");
        return;
      }

      state.inventory.apple += randomInt(1, 2);
      const typeRule = PLAYER_TYPE_RULES[state.playerType] || {};
      const orchardMultiplier = Number(typeRule.orchardDurationMultiplier || 1);
      state.orchardReadyAt[treeId] = Date.now() + Math.round(20_000 * orchardMultiplier);
      break;
    }

    case "startFishing": {
      const fishingSpotId = String(message.fishingSpotId || "");
      if (fishingSpotId !== "fishing-1") return;

      const now = Date.now();
      if (state.fishingChallenge && state.fishingChallenge.expiresAt > now) {
        reject("Finish the current fishing attempt first.");
        return;
      }
      if (now < Number(state.fishingPenaltyUntil || 0)) {
        const seconds = Math.max(1, Math.ceil((state.fishingPenaltyUntil - now) / 1000));
        reject(`The fish are wary after the missed catch. Try again in ${seconds}s.`);
        return;
      }

      const challenge = createFishingChallenge(room, now, state);
      state.fishingChallenge = challenge;
      send(socket, {
        type: "fishingChallenge",
        challenge: publicFishingChallenge(challenge)
      });
      break;
    }

    case "resolveFishing": {
      const challengeId = String(message.challengeId || "");
      const challenge = state.fishingChallenge;
      const now = Date.now();

      if (!challenge || challenge.id !== challengeId) {
        reject("That fishing attempt is no longer active.");
        return;
      }

      const success = Boolean(message.success) && now <= challenge.expiresAt;
      if (success) {
        state.inventory.fish += challenge.fish;
        state.inventory.shrimp += challenge.shrimp;
        state.seafoodCaught += challenge.fish + challenge.shrimp;
        state.fishingPenaltyUntil = 0;
      } else {
        state.fishingPenaltyUntil = Math.max(
          Number(state.fishingPenaltyUntil || 0),
          challenge.startedAt + challenge.durationMs
        );
      }

      send(socket, {
        type: "fishingResult",
        success,
        fish: success ? challenge.fish : 0,
        shrimp: success ? challenge.shrimp : 0,
        label: challenge.label,
        penaltyUntil: success ? 0 : state.fishingPenaltyUntil
      });
      state.fishingChallenge = null;
      break;
    }

    case "startCooking": {
      const recipe = String(message.recipe || "");
      const batches = Math.max(1, Math.min(3, Number(message.batches) || 1));
      const rule = RECIPE_RULES[recipe];

      if (!rule) return;
      if (isBasicRoom(room) && !BASIC_RECIPE_IDS.has(recipe)) {
        reject("Five-minute Basic Farm matches only use Soup, Jam, Grilled Fish and Seafood Stew.");
        return;
      }
      if (isFarmEventActive(room, "powerOutage")) {
        reject("The kitchen is paused during the brief power outage. Your ingredients are safe.");
        return;
      }

      const kitchenLevel = Math.max(0, Number(state.buildings.kitchen || 0));
      const hasSecondStove = kitchenLevel >= 2 && !isBasicRoom(room);
      const availableSlot = !state.cooking
        ? "cooking"
        : hasSecondStove && !state.cooking2
          ? "cooking2"
          : null;
      if (!availableSlot) {
        reject(
          hasSecondStove
            ? "Both kitchen stoves are already cooking."
            : "The kitchen is already cooking. Kitchen Level II unlocks a second stove in Full Farm matches."
        );
        return;
      }

      for (const [ingredient, quantity] of Object.entries(rule.ingredients)) {
        if (state.inventory[ingredient] < quantity * batches) {
          reject(`Not enough ${ingredient} for ${batches} batch(es).`);
          return;
        }
      }

      for (const [ingredient, quantity] of Object.entries(rule.ingredients)) {
        state.inventory[ingredient] -= quantity * batches;
      }

      const kitchenMultiplier = Math.max(0.7, 1 - kitchenLevel * 0.1);
      const typeRule = PLAYER_TYPE_RULES[state.playerType] || {};
      const chefMultiplier = Number(typeRule.cookingDurationMultiplier || 1);
      const eventMultiplier = isFarmEventActive(room, "kitchenRush") ? 0.8 : 1;
      const outputBatches = kitchenLevel >= 3 && batches === 3 ? 4 : batches;
      state[availableSlot] = {
        id: crypto.randomUUID(),
        slot: availableSlot === "cooking" ? 1 : 2,
        recipe,
        batches,
        outputBatches,
        startedAt: Date.now(),
        durationMs: Math.round(
          rule.durationMs *
            batches *
            kitchenMultiplier *
            chefMultiplier *
            eventMultiplier
        )
      };
      state[availableSlot].readyAt = state[availableSlot].startedAt + state[availableSlot].durationMs;
      break;
    }

    case "fulfillBestOrder": {
      const now = Date.now();
      const deliveries = [];
      let previousReputation = getReputation(state);

      while (true) {
        const matchingOrders = state.orders
          .filter(
            (order) =>
              state.inventory[order.dish] >= order.quantity &&
              order.expiresAt > now
          )
          .map((order) => ({
            order,
            reward: calculateOrderReward(room, state, order, now)
          }))
          .sort((a, b) => b.reward.totalPayout - a.reward.totalPayout);

        const selected = matchingOrders[0];
        if (!selected) break;

        const { order, reward } = selected;
        state.inventory[order.dish] -= order.quantity;
        state.revenue += reward.totalPayout;
        state.reputationBonusEarned += Number(reward.reputationBonusAmount || 0);
        state.ordersCompleted += 1;
        const customerType = CUSTOMER_RULES[order.customerType]
          ? order.customerType
          : "localFamily";
        state.customerOrdersCompleted[customerType] =
          Number(state.customerOrdersCompleted[customerType] || 0) + 1;
        state.orders = state.orders.filter((candidate) => candidate.id !== order.id);
        deliveries.push({
          orderId: order.id,
          customerType,
          customerLabel: CUSTOMER_RULES[customerType].label,
          customerIcon: CUSTOMER_RULES[customerType].icon,
          dish: order.dish,
          dishLabel: DISH_LABELS[order.dish],
          quantity: order.quantity,
          payout: reward.totalPayout,
          reputationBonusAmount: Number(reward.reputationBonusAmount || 0),
          dealBonusAmount: Number(reward.bonusAmount || 0)
        });
      }

      if (deliveries.length === 0) {
        reject("You do not have enough food for an active order.");
        return;
      }

      if (state.orders.length === 0) {
        state.nextOrderAt = Math.min(state.nextOrderAt, now + 3_000);
      }
      recalculateMoney(state);

      const newReputation = getReputation(state);
      const grandTotal = deliveries.reduce((sum, delivery) => sum + delivery.payout, 0);
      send(socket, {
        type: "orderDelivery",
        deliveries,
        grandTotal,
        reputation: { ...newReputation }
      });

      if (newReputation.level > previousReputation.level) {
        send(socket, {
          type: "actionNotice",
          message: `Reputation Level ${newReputation.level}: ${newReputation.label}! Future orders now pay ${newReputation.bonusPercent}% extra.`
        });
      }
      break;
    }

    case "buySeeds": {
      const crop = String(message.crop || "");
      const rule = CROP_RULES[crop];

      if (!rule) return;
      if (isBasicRoom(room) && !BASIC_CROP_IDS.has(crop)) {
        reject("Only carrot and tomato seed packs are sold in five-minute Basic Farm matches.");
        return;
      }
      const seedCost = getSeedCost(room, rule);
      if (state.money < seedCost) {
        reject(`You need $${seedCost} for that seed pack.`);
        return;
      }

      state.expenses += seedCost;
      state.inventory[rule.seedKey] += rule.seedPack;
      recalculateMoney(state);
      break;
    }

    case "buyBuilding": {
      const building = String(message.building || "");
      const tiers = UPGRADE_RULES[building];
      if (!tiers) return;

      const currentLevel = Math.max(0, Number(state.buildings[building] || 0));
      if (isBasicRoom(room) && currentLevel >= 1) {
        reject("Five-minute Basic Farm matches only include Level I upgrades.");
        return;
      }
      const nextTier = tiers[currentLevel];
      if (!nextTier) {
        reject("That upgrade is already at its maximum tier.");
        return;
      }
      if (state.money < nextTier.cost) {
        reject(`You need $${nextTier.cost} for ${nextTier.label}.`);
        return;
      }

      state.expenses += nextTier.cost;
      state.buildings[building] = currentLevel + 1;
      state.upgradesPurchased += 1;
      recalculateMoney(state);
      break;
    }

    default:
      return;
  }

  send(socket, {
    type: "playerSnapshot",
    snapshot: createSnapshot(room, meta.playerId)
  });
}

function createPlayerState(room, playerId, name, now, playerType = DEFAULT_PLAYER_TYPE) {
  const state = {
    playerId,
    name,
    playerType: PLAYER_TYPE_RULES[playerType] ? playerType : DEFAULT_PLAYER_TYPE,
    startingCash: 40,
    revenue: 0,
    expenses: 0,
    money: 40,
    profit: 0,
    inventory: {
      carrotSeed: 5,
      tomatoSeed: 5,
      wheatSeed: isBasicRoom(room) ? 0 : 4,
      potatoSeed: isBasicRoom(room) ? 0 : 3,
      strawberrySeed: isBasicRoom(room) ? 0 : 2,
      carrot: 0,
      tomato: 0,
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
      "apple-tree-1": now,
      "apple-tree-2": now
    },
    fishingChallenge: null,
    fishingPenaltyUntil: 0,
    cooking: null,
    cooking2: null,
    orders: [],
    nextOrderAt: now + randomInt(8_000, 14_000),
    ordersCompleted: 0,
    reputationBonusEarned: 0,
    customerOrdersCompleted: {
      tourist: 0,
      localFamily: 0,
      foodCritic: 0,
      schoolCanteen: 0
    },
    cropsHarvested: 0,
    dishesCooked: 0,
    seafoodCaught: 0,
    upgradesPurchased: 0,
    buildings: {
      sprinkler: 0,
      kitchen: 0,
      fishingRod: 0
    }
  };

  const initialOrders = randomInt(1, 2);
  for (let index = 0; index < initialOrders; index += 1) {
    state.orders.push(createOrder(room, state, now, index * 4_000));
  }
  return state;
}

function createFishingChallenge(room, now, state) {
  const roll = randomInt(1, 100);
  const tier =
    FISHING_TIERS.find((candidate) => roll <= candidate.maxRoll) ||
    FISHING_TIERS[0];
  const rodLevel = Math.max(0, Number(state?.buildings?.fishingRod || 0));
  const rodTargetBonuses = [0, 0.1, 0.18, 0.25];
  const typeRule = PLAYER_TYPE_RULES[state?.playerType] || {};
  const calmWatersMultiplier = isFarmEventActive(
    room,
    "calmWaters",
    now
  )
    ? 1.25
    : 1;
  const targetMultiplier =
    (1 +
      Number(rodTargetBonuses[rodLevel] || 0) +
      (Number(typeRule.fishingTargetMultiplier || 1) - 1)) *
    calmWatersMultiplier;
  const markerMultiplier = rodLevel >= 3 ? 0.9 : 1;

  return {
    id: crypto.randomUUID(),
    label: tier.label,
    fish: tier.fish,
    shrimp: tier.shrimp,
    requiredHits: tier.requiredHits,
    targetWidth: Math.round(tier.targetWidth * targetMultiplier),
    durationMs: tier.durationMs,
    markerSpeed: Math.round(tier.markerSpeed * markerMultiplier),
    allowedMisses: rodLevel >= 2 ? 1 : 0,
    startedAt: now,
    expiresAt: now + tier.durationMs + 2_500
  };
}

function publicFishingChallenge(challenge) {
  return {
    id: challenge.id,
    label: challenge.label,
    fish: challenge.fish,
    shrimp: challenge.shrimp,
    requiredHits: challenge.requiredHits,
    targetWidth: challenge.targetWidth,
    durationMs: challenge.durationMs,
    markerSpeed: challenge.markerSpeed,
    allowedMisses: Number(challenge.allowedMisses || 0)
  };
}

function createOrder(room, state, now = Date.now(), extraOffsetMs = 0) {
  const customerType = weightedChoice(CUSTOMER_TYPE_WEIGHTS);
  const customerRule = CUSTOMER_RULES[customerType] || CUSTOMER_RULES.localFamily;
  const dishWeights = isBasicRoom(room)
    ? BASIC_CUSTOMER_DISHES[customerType] || BASIC_ORDER_DISH_WEIGHTS
    : customerRule.dishes;
  const dish = weightedChoice(dishWeights);
  const [minimumQuantity, maximumQuantity] = customerRule.quantityRange;
  const quantity = randomInt(minimumQuantity, maximumQuantity);
  const basePayout = ORDER_BASE_VALUES[dish] * quantity + randomInt(4, 18);
  const customerBonusPercent = Math.round(
    (Number(customerRule.payoutMultiplier || 1) - 1) * 100
  );
  const customerBonusAmount = Math.max(
    0,
    Math.round(basePayout * (customerBonusPercent / 100))
  );
  const payout = basePayout + customerBonusAmount;
  const pantryBonus = Number(state.buildings?.kitchen || 0) >= 1 ? 20_000 : 0;
  const [minimumLifetime, maximumLifetime] = customerRule.lifetimeRange;
  const lifetimeMs =
    randomInt(minimumLifetime, maximumLifetime) + pantryBonus + extraOffsetMs;

  return {
    id: crypto.randomUUID(),
    customerType,
    dish,
    quantity,
    basePayout,
    customerBonusPercent,
    customerBonusAmount,
    payout,
    createdAt: now,
    expiresAt: now + lifetimeMs
  };
}

function createGlobalDeal(room, now) {
  const eligibleTemplates = GLOBAL_DEAL_TEMPLATES.filter(
    (template) => !isBasicRoom(room) || BASIC_RECIPE_IDS.has(template.dish)
  );
  const alternatives = eligibleTemplates.filter(
    (template) => template.dish !== room.lastDealDish
  );
  const pool = alternatives.length > 0 ? alternatives : eligibleTemplates;
  const template = pool[randomInt(0, pool.length - 1)];
  const bonusRoll = randomInt(1, 100);
  const bonusPercent =
    bonusRoll <= 35
      ? 10
      : bonusRoll <= 65
        ? 20
        : bonusRoll <= 85
          ? 30
          : bonusRoll <= 95
            ? 40
            : 50;
  const durationMs = randomInt(45_000, 60_000);

  room.lastDealDish = template.dish;
  return {
    id: crypto.randomUUID(),
    dish: template.dish,
    dishLabel: DISH_LABELS[template.dish],
    bonusPercent,
    headline: template.headline,
    message: `${template.reason} ${DISH_LABELS[template.dish]} orders now pay ${bonusPercent}% extra!`,
    startedAt: now,
    endsAt: now + durationMs
  };
}

function updateGlobalDeal(room, now) {
  let changed = false;

  if (room.activeDeal && now >= room.activeDeal.endsAt) {
    room.activeDeal = null;
    room.nextDealAt = now + randomInt(18_000, 31_000);
    changed = true;
  }

  const enoughTimeRemaining = room.endAt - now >= 45_000;
  if (
    !room.activeDeal &&
    enoughTimeRemaining &&
    room.nextDealAt > 0 &&
    now >= room.nextDealAt
  ) {
    room.activeDeal = createGlobalDeal(room, now);
    room.nextDealAt = 0;
    changed = true;
  }

  if (changed) room.lastSnapshotAt = 0;
  return changed;
}

function getReputation(state) {
  const completed = Math.max(0, Number(state?.ordersCompleted || 0));
  return [...REPUTATION_LEVELS]
    .reverse()
    .find((level) => completed >= level.minimumOrders) || REPUTATION_LEVELS[0];
}

function calculateOrderReward(room, state, order, now = Date.now()) {
  const typeRule = PLAYER_TYPE_RULES[state?.playerType] || {};
  const payoutMultiplier = Number(typeRule.orderPayoutMultiplier || 1);
  const merchantBonusAmount = Math.max(
    0,
    Math.round(order.payout * (payoutMultiplier - 1))
  );
  const merchantBoostedPayout = order.payout + merchantBonusAmount;
  const reputation = getReputation(state);
  const reputationBonusAmount = Math.max(
    0,
    Math.round(merchantBoostedPayout * (reputation.bonusPercent / 100))
  );
  const reputationBoostedPayout = merchantBoostedPayout + reputationBonusAmount;
  const deal = room.activeDeal;
  const qualifies = Boolean(
    deal && now < deal.endsAt && order.dish === deal.dish
  );
  const bonusPercent = qualifies ? deal.bonusPercent : 0;
  const bonusAmount = Math.round(
    reputationBoostedPayout * (bonusPercent / 100)
  );

  return {
    merchantBonusAmount,
    reputationLevel: reputation.level,
    reputationBonusPercent: reputation.bonusPercent,
    reputationBonusAmount,
    bonusPercent,
    bonusAmount,
    totalPayout: reputationBoostedPayout + bonusAmount,
    dealId: qualifies ? deal.id : null
  };
}

function publicGlobalDeal(room, now = Date.now()) {
  const deal = room.activeDeal;
  if (!deal || now >= deal.endsAt) return null;
  return { ...deal };
}

function isFarmEventActive(room, type, now = Date.now()) {
  const event = room?.activeFarmEvent;
  return Boolean(event && event.type === type && now < event.endsAt);
}

function getSeedCost(room, rule, now = Date.now()) {
  const multiplier = isFarmEventActive(room, "seedShortage", now) ? 1.25 : 1;
  return Math.ceil(rule.seedCost * multiplier);
}

function createFarmEvent(room, now) {
  const alternatives = FARM_EVENT_TEMPLATES.filter(
    (template) => template.type !== room.lastFarmEventType
  );
  const pool = alternatives.length > 0 ? alternatives : FARM_EVENT_TEMPLATES;
  const template = weightedChoice(
    pool.map((candidate) => [candidate, candidate.weight])
  );
  room.lastFarmEventType = template.type;

  return {
    id: crypto.randomUUID(),
    type: template.type,
    positive: template.positive,
    icon: template.icon,
    headline: template.headline,
    message: template.message,
    startedAt: now,
    endsAt: now + template.durationMs
  };
}

function applyFarmEventStart(room, event, now) {
  if (event.type === "springRain") {
    for (const state of room.gameStates.values()) {
      for (const crop of state.crops.values()) {
        crop.readyAt = Math.max(now, Number(crop.readyAt || now) - 5_000);
      }
    }
  }

  if (event.type === "kitchenRush") {
    for (const state of room.gameStates.values()) {
      for (const slot of ["cooking", "cooking2"]) {
        const job = state[slot];
        if (!job) continue;
        const remainingMs = Math.max(0, job.readyAt - now);
        job.readyAt = now + Math.round(remainingMs * 0.8);
        job.durationMs = Math.max(1, job.readyAt - Number(job.startedAt || now));
      }
    }
  }

  if (event.type === "powerOutage") {
    const pauseMs = Math.max(0, event.endsAt - now);
    for (const state of room.gameStates.values()) {
      for (const slot of ["cooking", "cooking2"]) {
        const job = state[slot];
        if (job && job.readyAt > now) {
          job.readyAt += pauseMs;
          job.durationMs = Number(job.durationMs || 0) + pauseMs;
        }
      }
    }
  }
}

function updateFarmEvent(room, now) {
  let changed = false;

  if (room.activeFarmEvent && now >= room.activeFarmEvent.endsAt) {
    room.activeFarmEvent = null;
    room.nextFarmEventAt = now + randomInt(45_000, 70_000);
    changed = true;
  }

  const enoughTimeRemaining = room.endAt - now >= 25_000;
  if (
    !room.activeFarmEvent &&
    enoughTimeRemaining &&
    room.nextFarmEventAt > 0 &&
    now >= room.nextFarmEventAt
  ) {
    room.activeFarmEvent = createFarmEvent(room, now);
    room.nextFarmEventAt = 0;
    applyFarmEventStart(room, room.activeFarmEvent, now);
    changed = true;
  }

  if (changed) room.lastSnapshotAt = 0;
  return changed;
}

function publicFarmEvent(room, now = Date.now()) {
  const event = room.activeFarmEvent;
  if (!event || now >= event.endsAt) return null;
  return { ...event };
}

function completeTimedWork(room, state, now) {
  if (state.fishingChallenge && now > state.fishingChallenge.expiresAt + 2_000) {
    state.fishingChallenge = null;
  }

  for (const slot of ["cooking", "cooking2"]) {
    const job = state[slot];
    if (!job || now < job.readyAt) continue;
    const completedDishes = Number(job.outputBatches || job.batches);
    state.inventory[job.recipe] += completedDishes;
    state.dishesCooked += completedDishes;
    state[slot] = null;
  }

  let changed = false;
  state.orders = state.orders.filter((order) => {
    if (order.expiresAt > now) return true;
    changed = true;
    return false;
  });

  if (now >= state.nextOrderAt) {
    const availableSlots = Math.max(0, 5 - state.orders.length);
    if (availableSlots > 0) {
      const incomingCount = Math.min(availableSlots, randomInt(1, 2));
      for (let index = 0; index < incomingCount; index += 1) {
        state.orders.push(createOrder(room, state, now, index * randomInt(3_000, 7_000)));
      }
      changed = true;
    }
    state.nextOrderAt = now + randomInt(9_000, 17_000);
  }

  if (state.orders.length === 0) {
    state.nextOrderAt = Math.min(state.nextOrderAt, now + 3_000);
  }

  state.orders.sort((a, b) => a.expiresAt - b.expiresAt);
  return changed;
}

function recalculateMoney(state) {
  state.money = state.startingCash + state.revenue - state.expenses;
  state.profit = state.revenue - state.expenses;
}

function createSnapshot(room, playerId) {
  const now = Date.now();
  const state = room.gameStates.get(playerId);
  const leaderboard = createLeaderboard(room);
  const rank =
    leaderboard.findIndex((entry) => entry.playerId === playerId) + 1 || room.players.size;

  return {
    serverNow: now,
    receivedAt: now,
    endAt: room.endAt,
    durationMinutes: room.durationMinutes,
    basicMode: isBasicRoom(room),
    rank,
    leaderboard: leaderboard.slice(0, 10),
    globalDeal: publicGlobalDeal(room, now),
    farmEvent: publicFarmEvent(room, now),
    state: {
      playerType: state.playerType,
      money: state.money,
      revenue: state.revenue,
      expenses: state.expenses,
      profit: state.profit,
      inventory: { ...state.inventory },
      crops: [...state.crops.values()],
      forageReadyAt: { ...state.forageReadyAt },
      orchardReadyAt: { ...state.orchardReadyAt },
      fishingActive: Boolean(state.fishingChallenge),
      fishingPenaltyUntil: Number(state.fishingPenaltyUntil || 0),
      cooking: state.cooking ? { ...state.cooking } : null,
      cooking2: state.cooking2 ? { ...state.cooking2 } : null,
      orders: [...state.orders]
        .sort((a, b) => a.expiresAt - b.expiresAt)
        .map((order) => {
          const reward = calculateOrderReward(room, state, order, now);
          return {
            ...order,
            ...reward
          };
        }),
      ordersCompleted: state.ordersCompleted,
      reputation: { ...getReputation(state) },
      reputationBonusEarned: Number(state.reputationBonusEarned || 0),
      customerOrdersCompleted: { ...state.customerOrdersCompleted },
      cropsHarvested: Number(state.cropsHarvested || 0),
      dishesCooked: Number(state.dishesCooked || 0),
      seafoodCaught: Number(state.seafoodCaught || 0),
      upgradesPurchased: Number(state.upgradesPurchased || 0),
      buildings: { ...state.buildings }
    }
  };
}

function createLeaderboard(room) {
  return [...room.gameStates.values()]
    .filter((state) => room.players.has(state.playerId))
    .map((state) => {
      const reputation = getReputation(state);
      return {
        playerId: state.playerId,
        name: state.name,
        profit: state.profit,
        revenue: state.revenue,
        expenses: state.expenses,
        ordersCompleted: state.ordersCompleted,
        reputationLevel: reputation.level,
        reputationBonusPercent: reputation.bonusPercent,
        cropsHarvested: Number(state.cropsHarvested || 0),
        dishesCooked: Number(state.dishesCooked || 0),
        seafoodCaught: Number(state.seafoodCaught || 0),
        upgradesPurchased: Number(state.upgradesPurchased || 0)
      };
    })
    .sort(
      (a, b) =>
        b.profit - a.profit ||
        b.revenue - a.revenue ||
        b.ordersCompleted - a.ordersCompleted ||
        a.name.localeCompare(b.name)
    );
}

function calculatePerformanceAwards(entries) {
  const awardsByPlayer = new Map(entries.map((entry) => [entry.playerId, []]));

  for (const rule of PERFORMANCE_AWARD_RULES) {
    const ranked = [...entries].sort(
      (a, b) =>
        Number(b[rule.stat] || 0) - Number(a[rule.stat] || 0) ||
        b.profit - a.profit ||
        b.revenue - a.revenue ||
        a.name.localeCompare(b.name)
    );
    const winner = ranked[0];
    if (!winner || Number(winner[rule.stat] || 0) <= 0) continue;
    awardsByPlayer.get(winner.playerId)?.push(rule.id);
  }

  return awardsByPlayer;
}

function finishGame(room) {
  room.phase = "results";
  const leaderboard = createLeaderboard(room);
  const topTenBase = leaderboard.slice(0, 10);
  const awardsByPlayer = calculatePerformanceAwards(topTenBase);
  const topTen = topTenBase.map((entry) => ({
    ...entry,
    awards: [...(awardsByPlayer.get(entry.playerId) || [])]
  }));
  const participationWinner =
    topTen.length > 0 ? topTen[randomInt(0, topTen.length - 1)] : null;

  room.participationAward = participationWinner
    ? {
        playerId: participationWinner.playerId,
        name: participationWinner.name
      }
    : null;

  for (const player of room.players.values()) {
    const state = room.gameStates.get(player.id);
    if (!state) continue;
    const rank = leaderboard.findIndex((entry) => entry.playerId === player.id) + 1;
    const reputation = getReputation(state);

    send(player.socket, {
      type: "gameEnded",
      isHost: room.hostId === player.id,
      leaderboard: topTen,
      participationAward: room.participationAward,
      personal: {
        rank,
        profit: state.profit,
        revenue: state.revenue,
        expenses: state.expenses,
        ordersCompleted: state.ordersCompleted,
        reputation: { ...reputation },
        reputationBonusEarned: Number(state.reputationBonusEarned || 0),
        customerOrdersCompleted: { ...state.customerOrdersCompleted },
        cropsHarvested: Number(state.cropsHarvested || 0),
        dishesCooked: Number(state.dishesCooked || 0),
        seafoodCaught: Number(state.seafoodCaught || 0),
        upgradesPurchased: Number(state.upgradesPurchased || 0),
        awards: [...(awardsByPlayer.get(player.id) || [])]
      }
    });
  }
}

function sendJoined(socket, room, player) {
  const snapshot =
    room.phase === "game" && room.gameStates.has(player.id)
      ? createSnapshot(room, player.id)
      : undefined;

  send(socket, {
    type: "roomJoined",
    playerId: player.id,
    playerName: player.name,
    roomCode: room.code,
    isHost: room.hostId === player.id,
    room: publicRoom(room),
    snapshot
  });
}

function publicRoom(room) {
  return {
    code: room.code,
    phase: room.phase,
    durationMinutes: room.durationMinutes,
    players: [...room.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((player) => ({
        id: player.id,
        name: player.name,
        playerType: PLAYER_TYPE_RULES[player.playerType]
          ? player.playerType
          : DEFAULT_PLAYER_TYPE,
        isHost: player.id === room.hostId
      }))
  };
}

function broadcastRoomState(room) {
  const payload = {
    type: "roomState",
    room: publicRoom(room)
  };
  for (const player of room.players.values()) {
    send(player.socket, payload);
  }
}

function removeSocketFromRoom(socket) {
  const meta = socketMeta.get(socket);
  if (!meta) return;

  socketMeta.delete(socket);
  const room = rooms.get(meta.roomCode);
  if (!room) return;

  room.players.delete(meta.playerId);
  room.gameStates.delete(meta.playerId);

  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === meta.playerId) {
    room.hostId = room.players.values().next().value.id;
  }

  broadcastRoomState(room);
}

function normalizeName(value) {
  return cleanName(value).toLocaleLowerCase();
}

function cleanName(value) {
  const name = String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20);
  return name.length >= 1 ? name : "";
}

function generateRoomCode() {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const code = String(randomInt(10000, 99999));
    if (!rooms.has(code)) return code;
  }
  throw new Error("Could not generate an available room code.");
}

function randomInt(min, max) {
  return crypto.randomInt(min, max + 1);
}

function weightedChoice(entries) {
  const totalWeight = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = randomInt(1, totalWeight);

  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }

  return entries[0][0];
}

function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

const gameTickInterval = setInterval(() => {
  const now = Date.now();

  for (const room of rooms.values()) {
    if (room.phase !== "game") continue;

    updateGlobalDeal(room, now);
    updateFarmEvent(room, now);

    for (const state of room.gameStates.values()) {
      completeTimedWork(room, state, now);
      recalculateMoney(state);
    }

    if (now >= room.endAt) {
      finishGame(room);
      continue;
    }

    if (now - room.lastSnapshotAt >= 1000) {
      room.lastSnapshotAt = now;
      for (const player of room.players.values()) {
        if (!room.gameStates.has(player.id)) continue;
        send(player.socket, {
          type: "playerSnapshot",
          snapshot: createSnapshot(room, player.id)
        });
      }
    }
  }
}, 250);

const heartbeatInterval = setInterval(() => {
  for (const socket of wss.clients) {
    if (socket.isAlive === false) {
      socket.terminate();
      continue;
    }
    socket.isAlive = false;
    socket.ping();
  }
}, 30_000);

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received. Closing Farm to Fortune server...`);
  clearInterval(gameTickInterval);
  clearInterval(heartbeatInterval);

  for (const socket of wss.clients) {
    try {
      socket.close(1012, "Server restarting");
    } catch {
      socket.terminate();
    }
  }

  wss.close(() => {
    server.close(() => {
      console.log("Farm to Fortune server closed cleanly.");
      process.exit(0);
    });
  });

  setTimeout(() => process.exit(0), 25_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

server.on("error", (error) => {
  console.error("Farm to Fortune server error:", error);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Farm to Fortune server listening on port ${PORT}`);
});
