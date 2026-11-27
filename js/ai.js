/* ==========================================================================
   MONOPOLI NUSANTARA – EDISI SAMBAT NASIONAL
   js/ai.js — Strategic AI engine with Santuy / Licik / Sultan difficulty
   ========================================================================== */
(function (global) {
  "use strict";

  const MP = (global.Menacepoly = global.Menacepoly || {});
  const { GROUPS, TILES, QUIPS, getGroupTileIds } = MP.Data;

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function countGroupOwnership(state, groupId, playerId) {
    const ids = getGroupTileIds(groupId);
    let mine = 0;
    let theirs = 0;
    let free = 0;
    ids.forEach((id) => {
      const p = state.properties[id];
      if (!p || p.ownerId === null) free++;
      else if (p.ownerId === playerId) mine++;
      else theirs++;
    });
    return { total: ids.length, mine, theirs, free };
  }

  // Estimate strategic worth of a tile for a specific player
  function strategicTileValue(state, tileId, playerId, level) {
    const t = TILES[tileId];
    if (!t || !t.price) return 0;
    const base = t.price;
    const prop = state.properties[tileId];
    const mortPenalty = prop && prop.mortgaged ? t.mortgage * 0.55 : 0;

    if (t.type === "rail") {
      const info = countGroupOwnership(state, "rail", playerId);
      const mult = 1 + info.mine * 0.22;
      return Math.round(base * mult - mortPenalty);
    }
    if (t.type === "util") {
      const info = countGroupOwnership(state, "util", playerId);
      return Math.round(base * (info.mine >= 1 ? 1.25 : 0.92) - mortPenalty);
    }

    const info = countGroupOwnership(state, t.group, playerId);
    let mult = 1.0;

    // Completing a monopoly is hugely valuable!
    if (info.mine === info.total - 1 && (!prop || prop.ownerId !== playerId)) {
      mult = level === "sultan" ? 1.85 : level === "licik" ? 1.65 : 1.35;
    } else if (info.mine > 0) {
      mult = 1.25;
    }

    // Blocking an opponent who has N-1 of this group!
    if (level !== "santuy") {
      const others = state.players.filter((p) => !p.bankrupt && p.id !== playerId);
      for (const opp of others) {
        const oi = countGroupOwnership(state, t.group, opp.id);
        if (oi.mine === oi.total - 1 && (!prop || prop.ownerId !== opp.id)) {
          mult = Math.max(mult, level === "sultan" ? 1.6 : 1.38);
        }
      }
    }

    // Orange & Red groups statistically get landed on most often
    if (t.group === "or" || t.group === "rd") mult += 0.1;

    return Math.round(base * mult - mortPenalty);
  }

  const AI = {
    shouldBuy(engine, player, tileId) {
      const t = TILES[tileId];
      const level = engine.state.rules.aiLevel || "licik";
      if (!t || !t.price || player.cash < t.price) return false;

      const reserve = level === "sultan" ? 70 : level === "licik" ? 110 : 180;
      const val = strategicTileValue(engine.state, tileId, player.id, level);

      // Always buy if it completes or blocks a monopoly and leaves at least Rp30 jt
      if (val >= t.price * 1.45 && player.cash - t.price >= 30) return true;
      if (player.cash - t.price >= reserve) return true;
      if (level === "sultan" && player.cash - t.price >= 40) return true;
      if (level === "licik" && player.cash - t.price >= 55 && Math.random() < 0.68) return true;
      return Math.random() < 0.25 && player.cash - t.price >= 45;
    },

    calcAuctionMaxBid(engine, player, tileId) {
      const t = TILES[tileId];
      const level = engine.state.rules.aiLevel || "licik";
      if (!t || !t.price) return 0;

      const val = strategicTileValue(engine.state, tileId, player.id, level);
      const jitter = 0.9 + Math.random() * 0.2;
      const levelFactor = level === "sultan" ? 1.08 : level === "licik" ? 0.96 : 0.78;
      const safety = level === "sultan" ? 45 : level === "licik" ? 80 : 140;

      const maxAffordable = Math.max(0, player.cash - safety);
      const target = Math.round((val * levelFactor * jitter) / 5) * 5;
      return Math.max(0, Math.min(maxAffordable, target));
    },

    chooseJailAction(engine, player) {
      const level = engine.state.rules.aiLevel || "licik";
      const st = engine.state;
      // Count how many properties are still unowned (early game vs late game)
      const buyable = TILES.filter((t) => t.type === "prop" || t.type === "rail" || t.type === "util");
      const unowned = buyable.filter((t) => !st.properties[t.id] || st.properties[t.id].ownerId === null).length;
      const earlyGame = unowned > 9;

      // Count enemy hotels/high-rent traps on board
      let enemyDanger = 0;
      Object.entries(st.properties).forEach(([, ps]) => {
        if (ps.ownerId !== null && ps.ownerId !== player.id && !ps.mortgaged) {
          enemyDanger += (ps.houses || 0);
        }
      });

      if (earlyGame || enemyDanger < 4) {
        if (player.jailCards > 0) return "card";
        if (player.cash >= (level === "santuy" ? 280 : 180)) return "pay";
      } else if (player.jailTurns >= 2) {
        if (player.jailCards > 0) return "card";
      }
      return "roll";
    },

    // Returns list of post-roll actions (unmortgage & build Ruko/Hotel)
    planDevelopment(engine, player) {
      const level = engine.state.rules.aiLevel || "licik";
      const actions = [];
      const minCash = level === "sultan" ? 140 : level === "licik" ? 200 : 320;
      let simCash = player.cash;

      // 1. Unmortgage profitable properties first (prioritize completed monopolies)
      const mortgagedIds = Object.keys(engine.state.properties)
        .map(Number)
        .filter((id) => {
          const ps = engine.state.properties[id];
          return ps && ps.ownerId === player.id && ps.mortgaged;
        });

      for (const id of mortgagedIds) {
        const t = TILES[id];
        if (simCash - t.unmortgage >= minCash) {
          actions.push({ type: "unmortgage", tileId: id });
          simCash -= t.unmortgage;
        }
      }

      // 2. Build houses/hotels on owned monopolies
      const maxBuildsThisTurn = level === "sultan" ? 4 : level === "licik" ? 2 : 1;
      const simHouses = {};
      Object.entries(engine.state.properties).forEach(([id, ps]) => {
        simHouses[id] = ps.houses || 0;
      });

      for (let step = 0; step < maxBuildsThisTurn; step++) {
        // Find all buildable tiles
        const candidates = [];
        for (const groupId of Object.keys(GROUPS)) {
          const grp = GROUPS[groupId];
          if (!grp.houseCost) continue;
          if (!engine.hasMonopoly(player.id, groupId)) continue;
          const ids = getGroupTileIds(groupId);
          if (ids.some((id) => engine.state.properties[id]?.mortgaged)) continue;

          const minH = Math.min(...ids.map((id) => simHouses[id] || 0));
          for (const id of ids) {
            const curH = simHouses[id] || 0;
            if (curH >= 5) continue;
            if (engine.state.rules.evenBuild && curH > minH) continue;
            if (simCash - grp.houseCost >= minCash) {
              // Prefer orange/red/yellow/green high ROI groups
              const priority = (TILES[id].rents[curH + 1] - TILES[id].rents[curH]) / grp.houseCost;
              candidates.push({ id, cost: grp.houseCost, priority });
            }
          }
        }
        if (!candidates.length) break;
        candidates.sort((a, b) => b.priority - a.priority);
        const best = candidates[0];
        actions.push({ type: "build", tileId: best.id });
        simHouses[best.id] = (simHouses[best.id] || 0) + 1;
        simCash -= best.cost;
      }

      return actions;
    },

    // Smart debt liquidation: sell buildings evenly, then mortgage lowest-priority properties
    liquidateForDebt(engine, player) {
      let guard = 0;
      while (player.cash < 0 && guard < 80) {
        guard++;

        // First try mortgaging non-monopoly unbuilt properties
        const ownIds = Object.keys(engine.state.properties)
          .map(Number)
          .filter((id) => engine.state.properties[id]?.ownerId === player.id);

        const nonMonopolyMortgageable = ownIds.filter((id) => {
          const t = TILES[id];
          const ps = engine.state.properties[id];
          if (ps.mortgaged || (ps.houses || 0) > 0) return false;
          if (t.type === "prop" && engine.hasMonopoly(player.id, t.group)) return false;
          return true;
        });

        if (nonMonopolyMortgageable.length) {
          nonMonopolyMortgageable.sort((a, b) => TILES[a].price - TILES[b].price);
          if (engine.mortgageProperty(player.id, nonMonopolyMortgageable[0], true)) continue;
        }

        // Next sell highest-level buildings (respecting even-build)
        const withHouses = ownIds.filter((id) => (engine.state.properties[id]?.houses || 0) > 0);
        if (withHouses.length) {
          withHouses.sort((a, b) => {
            const ha = engine.state.properties[a].houses;
            const hb = engine.state.properties[b].houses;
            if (hb !== ha) return hb - ha;
            return TILES[a].price - TILES[b].price;
          });
          let sold = false;
          for (const id of withHouses) {
            if (engine.sellBuilding(player.id, id, true)) {
              sold = true;
              break;
            }
          }
          if (sold) continue;
        }

        // Finally mortgage remaining unmortgaged properties (including monopolies now emptied of buildings)
        const anyMortgageable = ownIds.filter((id) => !engine.state.properties[id].mortgaged);
        if (anyMortgageable.length) {
          anyMortgageable.sort((a, b) => TILES[a].price - TILES[b].price);
          if (engine.mortgageProperty(player.id, anyMortgageable[0], true)) continue;
        }

        break;
      }
    },

    // Evaluate a human-proposed trade to an AI bot
    evaluateTrade(engine, offer) {
      const bot = engine.getPlayer(offer.toId);
      const from = engine.getPlayer(offer.fromId);
      const level = engine.state.rules.aiLevel || "licik";
      if (!bot || !from) return { accept: false, reason: "Pemain tidak valid." };

      // Value what the bot RECEIVES
      let gain = offer.giveCash + (offer.giveJailCards || 0) * 55;
      (offer.giveTiles || []).forEach((id) => {
        gain += strategicTileValue(engine.state, id, bot.id, level);
      });

      // Value what the bot GIVES UP
      let loss = offer.wantCash + (offer.wantJailCards || 0) * 55;
      (offer.wantTiles || []).forEach((id) => {
        const myVal = strategicTileValue(engine.state, id, bot.id, level);
        const theirVal = strategicTileValue(engine.state, id, from.id, level);
        // Smart bots penalize giving the human their final monopoly tile!
        const monopolyDanger =
          level === "santuy" ? myVal : Math.max(myVal, theirVal * (level === "sultan" ? 1.05 : 0.92));
        loss += monopolyDanger;
      });

      // Never leave bot nearly broke unless getting a huge bargain
      if (bot.cash - offer.wantCash + offer.giveCash < 60 && gain < loss * 1.35) {
        return { accept: false, reason: "Saldoku menipis nih, takut kena pajak mendadak!" };
      }

      const threshold = level === "sultan" ? 1.12 : level === "licik" ? 1.02 : 0.9;
      if (gain >= loss * threshold && (gain > 0 || loss > 0)) {
        return { accept: true, reason: pick(QUIPS.tradeAccept) };
      }
      return { accept: false, reason: pick(QUIPS.tradeReject) };
    }
  };

  MP.AI = AI;
})(window);
