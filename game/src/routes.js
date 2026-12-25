// routes.js — trade-route intelligence over the risen continent.
//
// The trade panel hints where a good sells dear; this module answers the
// bigger question: given where you stand, your cargo and every risen
// market's live prices, what is the single most profitable run you
// could make right now? It also ranks goods by margin so a new trader
// learns the shape of the market without a spreadsheet.

import { TRADE_GOODS } from "./catalog.js";
import { priceFor, cargoCapacity, cargoUsed } from "./systems.js";
import { districtPath } from "./world.js";
import { distance } from "./rng.js";

/**
 * Every risen district's price for one good, cheapest first.
 * Unrisen districts keep their prices secret — you cannot route to a
 * shore that does not exist yet.
 */
export function priceTable(state, goodId) {
  const rows = [];
  for (const district of state.catalog.districts) {
    if (!state.risen.has(district.id)) continue;
    rows.push({ district, price: priceFor(state, district.id, goodId) });
  }
  rows.sort((a, b) => a.price - b.price);
  return rows;
}

/**
 * The best buy-low/sell-high pair for one good among risen districts,
 * with the margin per unit and the land path between the two markets.
 */
export function bestRouteForGood(state, goodId) {
  const rows = priceTable(state, goodId);
  if (rows.length < 2) return null;
  const buy = rows[0];
  const sell = rows[rows.length - 1];
  const path = districtPath(state.catalog, state.risen, buy.district.id, sell.district.id);
  return {
    goodId,
    buyDistrict: buy.district,
    buyPrice: buy.price,
    sellDistrict: sell.district,
    sellPrice: sell.price,
    margin: sell.price - buy.price,
    hops: path ? path.length - 1 : null,
    distance: Math.round(
      distance(buy.district.cx, buy.district.cy, sell.district.cx, sell.district.cy),
    ),
  };
}

/** All twelve goods ranked by their best current margin, richest first. */
export function rankedRoutes(state) {
  return TRADE_GOODS
    .map((good) => ({ good, route: bestRouteForGood(state, good.id) }))
    .filter((entry) => entry.route && entry.route.margin > 0)
    .sort((a, b) => b.route.margin - a.route.margin);
}

/**
 * The most profitable run available from the player's current district:
 * buy here (or sell what you hold) for the best reachable margin,
 * respecting cargo space and coin purse. Returns a plain-language plan.
 */
export function bestRunFrom(state, districtId) {
  const space = cargoCapacity(state) - cargoUsed(state);
  let best = null;
  for (const good of TRADE_GOODS) {
    const herePrice = priceFor(state, districtId, good.id);
    const rows = priceTable(state, good.id);
    const sell = rows[rows.length - 1];
    if (!sell || sell.district.id === districtId) continue;
    const margin = sell.price - herePrice;
    if (margin <= 0) continue;
    const units = Math.max(0, Math.min(space, Math.floor(state.coins / Math.max(1, herePrice))));
    const profit = margin * Math.max(1, units);
    if (!best || profit > best.profit) {
      best = {
        good,
        buyPrice: herePrice,
        sellDistrict: sell.district,
        sellPrice: sell.price,
        margin,
        units,
        profit,
        plan: units > 0
          ? `Buy ${units}× ${good.name} here at 🪙${herePrice}, sell in ${sell.district.name} at 🪙${sell.price} (+🪙${profit}).`
          : `${good.name} sells for 🪙${sell.price} in ${sell.district.name} (here 🪙${herePrice}) — free cargo space or coins first.`,
      };
    }
  }
  return best;
}

/**
 * Value of the current cargo hold if sold at the best risen market for
 * each good — the number that tells you whether the hold is treasure
 * or ballast.
 */
export function cargoBestValue(state) {
  let total = 0;
  const lines = [];
  for (const [goodId, qty] of Object.entries(state.cargo)) {
    const rows = priceTable(state, goodId);
    const best = rows[rows.length - 1];
    if (!best) continue;
    const good = TRADE_GOODS.find((g) => g.id === goodId);
    total += best.price * qty;
    lines.push({
      good,
      qty,
      bestDistrict: best.district,
      bestPrice: best.price,
      value: best.price * qty,
    });
  }
  return { total, lines };
}

/** Margin summary line for the trade panel footer. */
export function routeSummaryLine(state, districtId) {
  const run = bestRunFrom(state, districtId);
  if (!run) return "No profitable run from here yet — rise more districts.";
  return `💡 Best run: ${run.plan}`;
}
