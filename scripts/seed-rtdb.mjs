// scripts/seed-rtdb.mjs
// One-time migration script: moves existing initial catalog & settings into Firebase Realtime Database

import "dotenv/config";
import dotenv from "dotenv";
import { initializeApp, cert } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";

dotenv.config({ path: ".env.local" });

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
sa.private_key = sa.private_key.replace(/\\n/g, "\n");

const app = initializeApp({
  credential: cert(sa),
  databaseURL:
    process.env.FIREBASE_DATABASE_URL ||
    "https://vtm-topup-default-rtdb.asia-southeast1.firebasedatabase.app/",
});

const db = getDatabase(app);

const SPECIAL_OFFERS = {
  "so-1": { id: "so-1", name: "WEEKLY OFFER", image: "/weeklylight.webp", slug: "weekly-monthly-offer", category: "special-offers", active: true },
  "so-2": { id: "so-2", name: "MONTHLY OFFER", image: "/monthly.webp", slug: "weekly-monthly-offer", category: "special-offers", active: true },
  "so-3": { id: "so-3", name: "FRIDAY OFFER", image: "/e-badge.webp", slug: "airdrop-id-code", category: "special-offers", active: true },
};

const FREE_FIRE_CARDS = {
  "ff-1": { id: "ff-1", name: "UID TOP-UP [BD]", image: "/freefiretopup(bd).webp", slug: "free-fire-topup-bd", category: "free-fire", active: true },
  "ff-2": { id: "ff-2", name: "UNIPIN VOUCHER", image: "/unipin.webp", slug: "unipin-voucher-bd", category: "free-fire", active: true },
  "ff-3": { id: "ff-3", name: "WEEKLY/MONTHLY", image: "/file_00000000020c8230b8b354eff49e8cfa.png", slug: "weekly-monthly-offer", category: "free-fire", active: true },
  "ff-4": { id: "ff-4", name: "WEEKLY LITE", image: "/weeklylight.webp", slug: "weekly-lite-bd-server", category: "free-fire", active: true },
  "ff-5": { id: "ff-5", name: "LEVEL UP PASS BD", image: "/leveluppass.webp", slug: "level-up-pass", category: "free-fire", active: true },
  "ff-6": { id: "ff-6", name: "[INDONESIA] SERVER TOP-UP", image: "/indonatia.webp", slug: "indonesia-server-uid", category: "free-fire", active: true },
  "ff-7": { id: "ff-7", name: "FREE FIRE LIKE", image: "/like.avif", slug: "ff-id-like", category: "free-fire", active: true },
};

const TOPUP_PRODUCTS = {
  "free-fire-topup-bd": {
    slug: "free-fire-topup-bd",
    name: "Free Fire TopUp (BD)",
    image: "/freefiretopup(bd).webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [
      { id: "weekly", name: "Weekly", price: "155 TK" },
      { id: "monthly", name: "Monthly", price: "770 TK" },
      { id: "25-diamond", name: "25 Diamond", price: "22 TK" },
      { id: "50-diamond", name: "50 Diamond", price: "38 TK" },
      { id: "115-diamond", name: "115 Diamond", price: "80 TK" },
      { id: "240-diamond", name: "240 Diamond", price: "160 TK" },
      { id: "355-diamond", name: "355 Diamond", price: "240 TK" },
      { id: "505-diamond", name: "505 Diamond", price: "340 TK" },
      { id: "610-diamond", name: "610 Diamond", price: "400 TK" },
      { id: "850-diamond", name: "850 Diamond", price: "560 TK" },
      { id: "1090-diamond", name: "1090 Diamond", price: "720 TK" },
      { id: "1240-diamond", name: "1240 Diamond", price: "800 TK" },
      { id: "2530-diamond", name: "2530 Diamond", price: "1620 TK" },
      { id: "5060-diamond", name: "5060 Diamond", price: "3240 TK" },
      { id: "7590-diamond", name: "7590 Diamond", price: "4850 TK" },
      { id: "10120-diamond", name: "10120 Diamond", price: "6450 TK" },
    ],
  },
  "level-up-pass": {
    slug: "level-up-pass",
    name: "Level Up Pass",
    image: "/leveluppass.webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [
      { id: "level-6", name: "Level Up Package - Level 6", price: "40 TK" },
      { id: "level-10", name: "Level Up Package - Level 10", price: "70 TK" },
      { id: "level-15", name: "Level Up Package - Level 15", price: "70 TK" },
      { id: "level-20", name: "Level Up Package - Level 20", price: "70 TK" },
      { id: "level-25", name: "Level Up Package - Level 25", price: "70 TK" },
      { id: "level-30", name: "Level Up Package - Level 30", price: "100 TK" },
      { id: "full-level-up", name: "Full Level Up (1270 Diamond)", price: "400 TK" },
    ],
  },
  "e-badge-evo-access-bd": {
    slug: "e-badge-evo-access-bd",
    name: "E-Badge/Evo Access (BD)",
    image: "/e-badge.webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [
      { id: "3-days-evo", name: "3 Days Evo Access", price: "70 TK" },
      { id: "7-days-evo", name: "7 Days Evo Access", price: "110 TK" },
      { id: "14-days-evo", name: "14 Days Evo Access", price: "210 TK" },
      { id: "30-days-evo", name: "30 Days Evo Access", price: "300 TK" },
    ],
  },
  "unipin-voucher-bd": {
    slug: "unipin-voucher-bd",
    name: "UNIPIN VOUCHER",
    image: "/unipin.webp",
    category: "GAME / VOUCHER",
    active: true,
    rechargeOptions: [
      { id: "25-diamond-code", name: "25 Diamond Code", price: "23 TK" },
      { id: "50-diamond-code", name: "50 Diamond Code", price: "36 TK" },
      { id: "115-diamond-code", name: "115 Diamond Code", price: "76 TK" },
      { id: "240-diamond-code", name: "240 Diamond Code", price: "152 TK" },
      { id: "610-diamond-code", name: "610 Diamond Code", price: "382 TK" },
      { id: "1240-diamond-code", name: "1240 Diamond Code", price: "756 TK" },
      { id: "2530-diamond-code", name: "2530 Diamond Code", price: "1540 TK" },
      { id: "weekly-code", name: "Weekly Code", price: "151 TK" },
      { id: "monthly-code", name: "Monthly Code", price: "753 TK" },
    ],
  },
  "airdrop-id-code": {
    slug: "airdrop-id-code",
    name: "Airdrop (ID Code)",
    image: "/e-badge.webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [
      { id: "airdrop-90", name: "0.99$ (90 BDT) Airdrop", price: "140 TK" },
      { id: "airdrop-190", name: "1.99$ (190 BDT) Airdrop", price: "280 TK" },
    ],
  },
  "weekly-lite-bd-server": {
    slug: "weekly-lite-bd-server",
    name: "Weekly Lite (BD Server)",
    image: "/weeklylight.webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [
      { id: "1x-weekly-lite", name: "1x Weekly Lite", price: "40 TK" },
      { id: "2x-weekly-lite", name: "2x Weekly Lite", price: "80 TK" },
      { id: "3x-weekly-lite", name: "3x Weekly Lite", price: "120 TK" },
      { id: "5x-weekly-lite", name: "5x Weekly Lite", price: "200 TK" },
    ],
  },
  "weekly-monthly-offer": {
    slug: "weekly-monthly-offer",
    name: "Weekly/Monthly Offer",
    image: "/monthly.webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [
      { id: "weekly", name: "Weekly", price: "155 TK" },
      { id: "2x-weekly", name: "2X Weekly", price: "310 TK" },
      { id: "3x-weekly", name: "3X Weekly", price: "465 TK" },
      { id: "5x-weekly", name: "5X Weekly", price: "775 TK" },
      { id: "monthly", name: "Monthly", price: "770 TK" },
      { id: "2x-monthly", name: "2X Monthly", price: "1540 TK" },
      { id: "1-weekly-1-monthly", name: "1Weekly + 1Monthly", price: "925 TK" },
      { id: "4-weekly-1-monthly", name: "4Weekly + 1Monthly", price: "1390 TK" },
    ],
  },
  "indonesia-server-uid": {
    slug: "indonesia-server-uid",
    name: "Indonesia Server (UID)",
    image: "/indonatia.webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [
      { id: "5-diamond-indo", name: "5 Diamond (Indo)", price: "12 TK" },
      { id: "50-diamond-indo", name: "50 Diamond (Indo)", price: "70 TK" },
      { id: "70-diamond-indo", name: "70 Diamond (Indo)", price: "90 TK" },
      { id: "100-diamond-indo", name: "100 Diamond (Indo)", price: "140 TK" },
      { id: "140-diamond-indo", name: "140 Diamond (Indo)", price: "180 TK" },
      { id: "355-diamond-indo", name: "355 Diamond (Indo)", price: "440 TK" },
      { id: "720-diamond-indo", name: "720 Diamond (Indo)", price: "880 TK" },
      { id: "7290-diamond-indo", name: "7290Diamond (Indo)", price: "8800 TK" },
      { id: "weekly-indo", name: "Weekly (Indo)", price: "270 TK" },
      { id: "monthly-indo", name: "Monthly (Indo)", price: "820 TK" },
    ],
  },
  "ff-id-like": {
    slug: "ff-id-like",
    name: "FF ID Like (Daily 100 Max)",
    image: "/like.avif",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [{ id: "100-ff-like", name: "100 FF Like", price: "20 TK" }],
  },
  "pubg-mobile": {
    slug: "pubg-mobile",
    name: "PUBG MOBILE",
    image: "/pubg.webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [],
  },
  "fc-mobile": {
    slug: "fc-mobile",
    name: "FC MOBILE (EA SPORTS)",
    image: "/pc.webp",
    category: "Game / Top up",
    active: true,
    rechargeOptions: [],
  },
};

async function seedIfEmpty(path, data) {
  const ref = db.ref(path);
  const snap = await ref.get();
  if (!snap.exists()) {
    await ref.set(data);
    console.log(`Seeded /${path} (${Object.keys(data).length} items)`);
  } else {
    console.log(`Skipped /${path} (already has data)`);
  }
}

await seedIfEmpty("products", TOPUP_PRODUCTS);
await seedIfEmpty("offers", SPECIAL_OFFERS);
await seedIfEmpty("freeFireCards", FREE_FIRE_CARDS);
console.log("RTDB catalog seed complete!");
process.exit(0);
