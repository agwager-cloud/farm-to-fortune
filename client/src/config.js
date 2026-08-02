export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

function getLocalServerUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const hostname = window.location.hostname || "localhost";
  return `${protocol}//${hostname}:10000`;
}

// During local Vite development, always connect back to the same computer that
// served the webpage. This makes an iPad opened at http://PC-IP:5173 connect to
// ws://PC-IP:10000 instead of incorrectly trying ws://localhost:10000.
const productionServerUrl = String(import.meta.env.VITE_SERVER_URL || "").trim();

export const IS_LOCAL_DEVELOPMENT = import.meta.env.DEV;
export const SERVER_URL = IS_LOCAL_DEVELOPMENT
  ? getLocalServerUrl()
  : productionServerUrl;
export const SERVER_URL_CONFIGURED = IS_LOCAL_DEVELOPMENT
  ? /^ws:\/\//i.test(SERVER_URL)
  : /^wss:\/\//i.test(SERVER_URL);

// Production retries indefinitely so a sleeping Render Free service can wake
// without the browser giving up. Local development still fails quickly when
// the local server terminal is not running.
export const CONNECTION_WAIT_MS = IS_LOCAL_DEVELOPMENT ? 15_000 : 0;

export const MATCH_LENGTHS = [5, 10, 20];

export const DEFAULT_PLAYER_TYPE = "farmer";

export const PLAYER_TYPES = {
  farmer: {
    label: "Farmer",
    icon: "🌾",
    bonus: "Crops grow 8% faster."
  },
  chef: {
    label: "Chef",
    icon: "🍳",
    bonus: "Cooking finishes 8% faster."
  },
  fisher: {
    label: "Fisher",
    icon: "🎣",
    bonus: "Fishing target zones are 10% wider."
  },
  merchant: {
    label: "Merchant",
    icon: "🪙",
    bonus: "Customer orders pay 4% more."
  },
  forager: {
    label: "Forager",
    icon: "🫐",
    bonus: "Berry bushes and apple trees regrow 20% faster."
  }
};


export const CUSTOMER_TYPES = {
  tourist: {
    label: "Tourist",
    icon: "🧳",
    bonus: "Pays 25% more, but usually has a shorter timer."
  },
  localFamily: {
    label: "Local Family",
    icon: "👪",
    bonus: "Orders larger quantities with a more generous timer."
  },
  foodCritic: {
    label: "Food Critic",
    icon: "🧐",
    bonus: "Requests premium dishes and pays a large bonus."
  },
  schoolCanteen: {
    label: "School Canteen",
    icon: "🏫",
    bonus: "Places bulk orders for reliable basic meals and snacks."
  }
};

export const REPUTATION_LEVELS = [
  { level: 0, minimumOrders: 0, bonusPercent: 0, label: "New Stall" },
  { level: 1, minimumOrders: 3, bonusPercent: 3, label: "Known Locally" },
  { level: 2, minimumOrders: 5, bonusPercent: 5, label: "Town Favourite" },
  { level: 3, minimumOrders: 8, bonusPercent: 8, label: "Farm Legend" }
];

export const PERFORMANCE_AWARDS = {
  masterFarmer: {
    icon: "🌾",
    label: "Master Farmer",
    description: "Most crops harvested during the match."
  },
  topChef: {
    icon: "🍳",
    label: "Top Chef",
    description: "Most finished dishes cooked during the match."
  },
  expertFisher: {
    icon: "🎣",
    label: "Expert Fisher",
    description: "Most fish and shrimp caught during the match."
  },
  customerFavourite: {
    icon: "💖",
    label: "Customer Favourite",
    description: "Most customer orders completed during the match."
  },
  smartInvestor: {
    icon: "🏗️",
    label: "Smart Investor",
    description: "Most upgrade tiers purchased during the match."
  },
  bestReputation: {
    icon: "⭐",
    label: "Best Reputation",
    description: "Highest number of completed orders and reputation progress."
  },
  participation: {
    icon: "🌟",
    label: "Participation Award",
    description: "Randomly selected from the connected Top 10 players."
  }
};



export const UPGRADE_CATALOG = {
  sprinkler: {
    label: "Sprinkler",
    icon: "💧",
    tiers: [
      {
        level: 1,
        shopLabel: "Sprinkler I",
        name: "Basic Sprinkler",
        cost: 30,
        effect: "+1 crop per harvest"
      },
      {
        level: 2,
        shopLabel: "Sprinkler II",
        name: "Improved Sprinkler",
        cost: 70,
        effect: "+2 crops per harvest"
      },
      {
        level: 3,
        shopLabel: "Irrigation III",
        name: "Irrigation System",
        cost: 120,
        effect: "+3 crops per harvest"
      }
    ]
  },
  kitchen: {
    label: "Kitchen",
    icon: "🔪",
    tiers: [
      {
        level: 1,
        shopLabel: "Kitchen I",
        name: "Pantry",
        cost: 25,
        effect: "10% faster + 20s orders"
      },
      {
        level: 2,
        shopLabel: "Kitchen II",
        name: "Sharp Knives",
        cost: 45,
        effect: "20% faster + second stove"
      },
      {
        level: 3,
        shopLabel: "Kitchen III",
        name: "Commercial Kitchen",
        cost: 110,
        effect: "30% faster + 2 stoves + bonus on 3×"
      }
    ]
  },
  fishingRod: {
    label: "Fishing Rod",
    icon: "🎣",
    tiers: [
      {
        level: 1,
        shopLabel: "Rod I",
        name: "Better Rod",
        cost: 45,
        effect: "10% wider target"
      },
      {
        level: 2,
        shopLabel: "Rod II",
        name: "Strong Line",
        cost: 65,
        effect: "18% wider + saves 1 miss"
      },
      {
        level: 3,
        shopLabel: "Rod III",
        name: "Quick Reel",
        cost: 110,
        effect: "25% wider + 10% slower marker"
      }
    ]
  }
};
