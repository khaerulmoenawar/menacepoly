/* ==========================================================================
   MONOPOLI NUSANTARA – EDISI SAMBAT NASIONAL
   js/engine.js — Bulletproof State-Machine Game Engine
   ========================================================================== */
(function (global) {
  "use strict";

  const MP = (global.Menacepoly = global.Menacepoly || {});
  const {
    GROUPS,
    TILES,
    CHANCE_CARDS,
    CHEST_CARDS,
    QUIPS,
    PRESETS,
    pawnOffset,
    formatMoney,
    getGroupTileIds,
    getTokenById
  } = MP.Data;

  const SAVE_KEY = "mn_autosave_v2";
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  class GameEngine {
    constructor(board3d, hooks) {
      this.board = board3d;
      this.hooks = hooks || {}; // onUpdate, onToast, onCardModal, onVictory, onBroadcast
      this.sessionToken = 0;
      this.auctionTimer = null;
      this.isRemoteGuest = false;
      this.localPeerId = null;

      this.state = this._createEmptyState();
    }

    _createEmptyState() {
      return {
        started: false,
        gameOver: false,
        winnerId: null,
        phase: "IDLE",
        turnNumber: 1,
        roundNumber: 1,
        currentIdx: 0,
        lastDice: [3, 4],
        rolledDoubles: false,
        freeParkingPot: 0,
        speedMult: 1,
        autoEndTurn: false,
        worldEvent: null,
        wealthHistory: [],
        statusText: "Siap-siap, gaji UMR menanti.",
        rules: Object.assign({ aiLevel: "licik", mode: "solo" }, PRESETS.classic),
        players: [],
        properties: {},
        chanceDeck: [],
        chestDeck: [],
        pendingBuyTile: null,
        pendingCard: null,
        pendingDebt: null,
        pendingTrade: null,
        auction: null,
        logs: []
      };
    }

    _notify(event) {
      this._syncLeaderCrown();
      if (this.board) this.board.syncState(this.state);
      if (this.hooks.onUpdate) this.hooks.onUpdate(this.state, event || null);
      if (this.hooks.onBroadcast && !this.isRemoteGuest) {
        this.hooks.onBroadcast(this.exportSnapshot(), event || null);
      }
      this._maybeAutoSave();
    }

    _syncLeaderCrown() {
      if (!this.state.started || !this.state.players.length) return;
      const alive = this.state.players.filter((p) => !p.bankrupt);
      if (!alive.length) return;
      let best = alive[0];
      let bestW = this.calcNetWorth(best);
      let tied = false;
      for (let i = 1; i < alive.length; i++) {
        const w = this.calcNetWorth(alive[i]);
        if (w > bestW) {
          best = alive[i];
          bestW = w;
          tied = false;
        } else if (w === bestW) {
          tied = true;
        }
      }
      if (this.board) this.board.setLeaderId(tied ? -1 : best.id);
      // Check Conglomerate achievement for any human >= Rp3.500 jt Net Worth
      alive.forEach((p) => {
        if (!p.isBot && this.isPlayerLocallyControlled(p) && this.calcNetWorth(p) >= 3500) {
          this.unlockAchievement("conglomerate");
        }
      });
    }

    unlockAchievement(id) {
      if (!MP.Achievements) return;
      const ach = MP.Achievements.unlock(id);
      if (ach) {
        MP.Audio.achievement();
        this._toast(`🏅 Lencana Terbuka: ${ach.title}!`, ach.desc, "gold");
      }
    }

    _toast(title, subtitle, tone) {
      if (this.hooks.onToast) this.hooks.onToast(title, subtitle, tone || "gold");
    }

    _banner(icon, title, subtitle, tone) {
      if (this.hooks.onBanner) this.hooks.onBanner(icon, title, subtitle, tone || "gold");
    }

    _diceCallout(d1, d2, isDoubles) {
      if (this.hooks.onDiceResult) this.hooks.onDiceResult(d1, d2, isDoubles);
    }

    _recordWealthSnapshot() {
      if (!this.state.players.length) return;
      const values = {};
      this.state.players.forEach((p) => {
        values[p.id] = p.bankrupt ? 0 : this.calcNetWorth(p);
      });
      this.state.wealthHistory = this.state.wealthHistory || [];
      const last = this.state.wealthHistory[this.state.wealthHistory.length - 1];
      if (last && last.round === this.state.roundNumber) {
        last.values = values;
      } else {
        this.state.wealthHistory.push({ round: this.state.roundNumber, values });
        if (this.state.wealthHistory.length > 30) this.state.wealthHistory.shift();
      }
    }

    _maybeRotateWorldEvent() {
      if (!this.state.rules.worldEvents) return;
      if (this.state.worldEvent) {
        this.state.worldEvent.roundsLeft--;
        if (this.state.worldEvent.roundsLeft <= 0) {
          this.addLog(`📰 Berita <b>${this.state.worldEvent.title}</b> telah berakhir. Kondisi kembali normal.`, "info");
          this.state.worldEvent = null;
        }
      }
      // Trigger a fresh Berita Nasional on round 3, 7, 11, 15...
      if (!this.state.worldEvent && this.state.roundNumber >= 3 && (this.state.roundNumber - 3) % 4 === 0) {
        const ev = pick(MP.Data.WORLD_EVENTS);
        this.state.worldEvent = {
          id: ev.id,
          icon: ev.icon,
          title: ev.title,
          desc: ev.desc,
          badge: ev.badge,
          roundsLeft: ev.duration
        };
        MP.Audio.breakingNews();
        this.addLog(`📰 <b>BERITA NASIONAL: ${ev.title}</b> ${ev.desc}`, "card");
        this._banner(ev.icon, "BERITA NASIONAL", `${ev.title} (${ev.badge})`, "gold");
      }
    }

    getHouseCost(groupId) {
      const grp = GROUPS[groupId];
      if (!grp || !grp.houseCost) return 0;
      if (this.state.worldEvent?.id === "diskon_bangun") {
        return Math.max(25, Math.round((grp.houseCost * 0.7) / 5) * 5);
      }
      return grp.houseCost;
    }

    getGoBonus() {
      const base = this.state.rules.goBonus || 200;
      return this.state.worldEvent?.id === "gaji_13" ? base + 100 : base;
    }

    getTaxAmount(baseAmount) {
      return this.state.worldEvent?.id === "operasi_kpk"
        ? Math.round((baseAmount * 1.5) / 5) * 5
        : baseAmount;
    }

    setAutoEndTurn(on) {
      this.state.autoEndTurn = !!on;
      this._notify();
    }

    _sleep(ms) {
      const token = this.sessionToken;
      const scaled = Math.max(40, Math.round(ms / (this.state.speedMult || 1)));
      return new Promise((resolve) => {
        setTimeout(() => resolve(token === this.sessionToken), scaled);
      });
    }

    _tween(ms, fn) {
      const token = this.sessionToken;
      const scaled = Math.max(40, Math.round(ms / (this.state.speedMult || 1)));
      return new Promise((resolve) => {
        const t0 = performance.now();
        const step = (now) => {
          if (token !== this.sessionToken) return resolve(false);
          const t = Math.min(1, (now - t0) / scaled);
          fn(t);
          if (t < 1) requestAnimationFrame(step);
          else resolve(true);
        };
        requestAnimationFrame(step);
      });
    }

    // ---------- Public Query Helpers ----------

    getCurrentPlayer() {
      return this.state.players[this.state.currentIdx] || null;
    }

    getPlayer(id) {
      return this.state.players.find((p) => p.id === id) || null;
    }

    isPlayerLocallyControlled(player) {
      if (!player || player.isBot || player.bankrupt) return false;
      if (this.state.rules.mode === "online") {
        return player.peerId === this.localPeerId;
      }
      return true;
    }

    hasMonopoly(playerId, groupId) {
      const grp = GROUPS[groupId];
      if (!grp || groupId === "rail" || groupId === "util") return false;
      const ids = getGroupTileIds(groupId);
      return ids.every((id) => {
        const ps = this.state.properties[id];
        return ps && ps.ownerId === playerId;
      });
    }

    countOwnedInGroup(playerId, groupId) {
      return getGroupTileIds(groupId).filter((id) => {
        const ps = this.state.properties[id];
        return ps && ps.ownerId === playerId && !ps.mortgaged;
      }).length;
    }

    getOwnedTileIds(playerId) {
      return Object.keys(this.state.properties)
        .map(Number)
        .filter((id) => this.state.properties[id]?.ownerId === playerId)
        .sort((a, b) => a - b);
    }

    calcRent(tileId, diceSum, opts) {
      const t = TILES[tileId];
      const ps = this.state.properties[tileId];
      if (!t || !ps || ps.ownerId === null || ps.mortgaged) return 0;

      const evId = this.state.worldEvent?.id;
      let val = 0;

      if (t.type === "rail") {
        const ownedCount = this.countOwnedInGroup(ps.ownerId, "rail");
        const base = [0, 25, 50, 100, 200][Math.min(4, ownedCount)] || 25;
        val = opts && opts.railDouble ? base * 2 : base;
        if (evId === "banjir_transport") val = Math.round(val * 1.5);
      } else if (t.type === "util") {
        const ownedCount = this.countOwnedInGroup(ps.ownerId, "util");
        const sum = diceSum || this.state.lastDice[0] + this.state.lastDice[1] || 7;
        const mult = ownedCount >= 2 || (opts && opts.utilTenX) ? 10 : 4;
        val = sum * mult;
      } else if (t.type === "prop") {
        const houses = ps.houses || 0;
        if (houses > 0) {
          val = t.rents[Math.min(5, houses)];
          if (evId === "inflasi") val = Math.round(val * 1.25);
        } else {
          const mono = this.hasMonopoly(ps.ownerId, t.group);
          const groupIds = getGroupTileIds(t.group);
          const anyMort = groupIds.some((id) => this.state.properties[id]?.mortgaged);
          val = mono && !anyMort ? t.rents[0] * 2 : t.rents[0];
        }
      }

      if (evId === "resesi_ringan" && val > 0) {
        val = Math.max(2, Math.round(val * 0.8));
      }
      return val;
    }

    calcNetWorth(player) {
      let total = player.cash;
      this.getOwnedTileIds(player.id).forEach((id) => {
        const t = TILES[id];
        const ps = this.state.properties[id];
        total += ps.mortgaged ? Math.floor(t.price / 2) : t.price;
        if (ps.houses > 0 && t.group && GROUPS[t.group]) {
          total += ps.houses * GROUPS[t.group].houseCost;
        }
      });
      return total;
    }

    getMaxLiquidationValue(player) {
      let sum = 0;
      this.getOwnedTileIds(player.id).forEach((id) => {
        const t = TILES[id];
        const ps = this.state.properties[id];
        if (!ps.mortgaged) sum += t.mortgage;
        if (ps.houses > 0 && t.group && GROUPS[t.group]) {
          sum += ps.houses * Math.floor(GROUPS[t.group].houseCost / 2);
        }
      });
      return sum;
    }

    canBuildOn(playerId, tileId) {
      const t = TILES[tileId];
      const ps = this.state.properties[tileId];
      const p = this.getPlayer(playerId);
      if (!t || t.type !== "prop" || !ps || ps.ownerId !== playerId || !p) {
        return { ok: false, reason: "Bukan properti milikmu." };
      }
      if (!this.hasMonopoly(playerId, t.group)) {
        return { ok: false, reason: "Kuasai seluruh set warna ini dulu." };
      }
      const groupIds = getGroupTileIds(t.group);
      if (groupIds.some((id) => this.state.properties[id]?.mortgaged)) {
        return { ok: false, reason: "Tebus semua properti gadai di set ini dulu." };
      }
      const curH = ps.houses || 0;
      if (curH >= 5) {
        return { ok: false, reason: "Sudah mencapai Menara Sultan (maksimal)." };
      }
      if (this.state.rules.evenBuild) {
        const minH = Math.min(...groupIds.map((id) => this.state.properties[id]?.houses || 0));
        if (curH > minH) {
          return { ok: false, reason: "Bangun merata di seluruh set warna ini." };
        }
      }
      const cost = this.getHouseCost(t.group);
      if (p.cash < cost) {
        return { ok: false, reason: `Butuh ${formatMoney(cost)}.` };
      }
      return { ok: true, cost, nextRent: t.rents[Math.min(5, curH + 1)] };
    }

    canSellBuildingOn(playerId, tileId) {
      const t = TILES[tileId];
      const ps = this.state.properties[tileId];
      if (!t || t.type !== "prop" || !ps || ps.ownerId !== playerId || (ps.houses || 0) <= 0) {
        return { ok: false, reason: "Tidak ada bangunan." };
      }
      if (this.state.rules.evenBuild) {
        const groupIds = getGroupTileIds(t.group);
        const maxH = Math.max(...groupIds.map((id) => this.state.properties[id]?.houses || 0));
        if (ps.houses < maxH) {
          return { ok: false, reason: "Jual bangunan dari yang tertinggi dulu (merata)." };
        }
      }
      const grp = GROUPS[t.group];
      return { ok: true, refund: Math.floor(grp.houseCost / 2) };
    }

    canMortgage(playerId, tileId) {
      const t = TILES[tileId];
      const ps = this.state.properties[tileId];
      if (!t || !ps || ps.ownerId !== playerId) return { ok: false, reason: "Bukan milikmu." };
      if (ps.mortgaged) return { ok: false, reason: "Sudah digadai." };
      if (t.type === "prop") {
        const groupIds = getGroupTileIds(t.group);
        if (groupIds.some((id) => (this.state.properties[id]?.houses || 0) > 0)) {
          return { ok: false, reason: "Jual semua bangunan di set warna ini dulu." };
        }
      }
      return { ok: true, value: t.mortgage };
    }

    canUnmortgage(playerId, tileId) {
      const t = TILES[tileId];
      const ps = this.state.properties[tileId];
      const p = this.getPlayer(playerId);
      if (!t || !ps || ps.ownerId !== playerId || !ps.mortgaged || !p) {
        return { ok: false, reason: "Tidak dalam status gadai." };
      }
      if (p.cash < t.unmortgage) {
        return { ok: false, reason: `Butuh ${formatMoney(t.unmortgage)}.` };
      }
      return { ok: true, cost: t.unmortgage };
    }

    hasAnyBuildableTile(playerId) {
      return this.getOwnedTileIds(playerId).some((id) => this.canBuildOn(playerId, id).ok);
    }

    // ---------- Logging & Effects ----------

    addLog(html, category) {
      this.state.logs.unshift({
        id: Date.now() + Math.random(),
        turn: this.state.turnNumber,
        category: category || "info",
        html
      });
      if (this.state.logs.length > 80) this.state.logs.length = 80;
    }

    _fxCash(player, delta) {
      if (!this.board || !player) return;
      const sign = delta > 0 ? "+" : "";
      const color = delta > 0 ? "#4be08a" : "#ff6b6b";
      this.board.spawnPopup(`${sign}${delta} jt`, color, player.pos);
      this.board.spawnCoinBurst(player.pos, delta > 0, delta);
    }

    // ---------- Game Lifecycle ----------

    startNewGame(config) {
      this._clearAuctionTimer();
      this.sessionToken++;
      this.isRemoteGuest = false;
      this.localPeerId = config.localPeerId || null;

      const preset = PRESETS[config.presetId] || PRESETS.classic;
      const rules = {
        mode: config.mode || "solo",
        presetId: preset.id,
        aiLevel: config.aiLevel || "licik",
        startCash: config.startCash || preset.startCash,
        goBonus: config.goBonus || preset.goBonus,
        starterProps: typeof config.starterProps === "number" ? config.starterProps : preset.starterProps,
        freeParkingPot:
          typeof config.freeParkingPot === "boolean" ? config.freeParkingPot : preset.freeParkingPot,
        auctions: typeof config.auctions === "boolean" ? config.auctions : preset.auctions,
        evenBuild: typeof config.evenBuild === "boolean" ? config.evenBuild : preset.evenBuild,
        worldEvents: typeof config.worldEvents === "boolean" ? config.worldEvents : !!preset.worldEvents
      };

      const st = this._createEmptyState();
      st.started = true;
      st.rules = rules;
      st.speedMult = this.state.speedMult || 1;
      st.autoEndTurn = !!this.state.autoEndTurn;
      st.chanceDeck = shuffle(CHANCE_CARDS.map((c) => c.id));
      st.chestDeck = shuffle(CHEST_CARDS.map((c) => c.id));

      st.players = config.players.slice(0, 4).map((p, idx) => {
        const tok = getTokenById(p.token);
        return {
          id: idx,
          name: p.name,
          token: tok.id,
          emoji: tok.emoji,
          color: p.color,
          isBot: !!p.isBot,
          peerId: p.peerId || null,
          cash: rules.startCash,
          pos: 0,
          inJail: false,
          jailTurns: 0,
          jailCards: 0,
          bankrupt: false,
          doublesStreak: 0,
          animPos: null,
          stats: {
            rentCollected: 0,
            rentPaid: 0,
            taxPaid: 0,
            propertiesBought: 0,
            buildingsBuilt: 0,
            jailVisits: 0,
            doublesRolled: 0,
            auctionsWon: 0,
            peakCash: rules.startCash,
            tradesCompleted: 0
          }
        };
      });

      // Initialize property map
      TILES.forEach((t) => {
        if (t.type === "prop" || t.type === "rail" || t.type === "util") {
          st.properties[t.id] = { ownerId: null, houses: 0, mortgaged: false };
        }
      });

      // Distribute starter properties for Express / Sultan modes
      if (rules.starterProps > 0) {
        const pool = shuffle(
          TILES.filter((t) => t.type === "prop" || t.type === "rail").map((t) => t.id)
        );
        st.players.forEach((p) => {
          const picked = [];
          for (let k = 0; k < rules.starterProps && pool.length; k++) {
            const tid = pool.pop();
            st.properties[tid].ownerId = p.id;
            p.stats.propertiesBought++;
            picked.push(TILES[tid].short);
          }
          if (picked.length) {
            st.logs.unshift({
              id: Date.now() + Math.random(),
              turn: 1,
              category: "buy",
              html: `${p.emoji} <b>${p.name}</b> mulai dengan aset awal: <b>${picked.join(", ")}</b>.`
            });
          }
        });
      }

      this.state = st;
      this._recordWealthSnapshot();
      this.addLog(
        `🇮🇩 Permainan dimulai! Modal awal <b>${formatMoney(rules.startCash)}</b> · Mode <b>${preset.name}</b>.`,
        "info"
      );

      if (this.board) {
        this.board.resetForNewGame();
        this.board.syncState(this.state);
      }

      this.beginTurn();
    }

    resumeSavedGame() {
      const saved = GameEngine.loadSavedState();
      if (!saved) return false;
      this._clearAuctionTimer();
      this.sessionToken++;
      this.isRemoteGuest = false;
      this.state = saved;
      this.state.players.forEach((p) => (p.animPos = null));
      if (this.board) {
        this.board.resetForNewGame();
        this.board.syncState(this.state);
      }
      this._notify({ type: "resume" });
      const cur = this.getCurrentPlayer();
      if (cur && cur.isBot && !this.state.gameOver) {
        this._runBotTurn();
      }
      return true;
    }

    static loadSavedState() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.started || parsed.gameOver || !Array.isArray(parsed.players) || parsed.players.length < 2) {
          return null;
        }
        return parsed;
      } catch (_) {
        return null;
      }
    }

    static clearSavedState() {
      try {
        localStorage.removeItem(SAVE_KEY);
      } catch (_) {}
    }

    _maybeAutoSave() {
      if (this.isRemoteGuest || this.state.rules.mode === "online") return;
      if (!this.state.started) return;
      if (this.state.gameOver) {
        GameEngine.clearSavedState();
        return;
      }
      if (["AWAIT_ROLL", "AWAIT_JAIL", "POST_ROLL"].includes(this.state.phase)) {
        try {
          const clean = this.exportSnapshot();
          localStorage.setItem(SAVE_KEY, JSON.stringify(clean));
        } catch (_) {}
      }
    }

    exportSnapshot() {
      // Strip ephemeral animation coordinates before sending/saving
      return JSON.parse(
        JSON.stringify(this.state, (k, v) => (k === "animPos" ? null : v))
      );
    }

    applyRemoteSnapshot(snapshot, event) {
      this.isRemoteGuest = true;
      this.state = snapshot;
      this.state.players.forEach((p) => (p.animPos = null));
      if (this.board) {
        if (event && event.type === "start") this.board.resetForNewGame();
        this.board.syncState(this.state);
        if (event && event.type === "dice") {
          this.board.animateDiceRoll(event.d1, event.d2, this.state.speedMult);
        } else if (event && event.type === "card") {
          this.board.animateCardDraw(event.deck);
        } else if (event && event.type === "confetti") {
          this.board.spawnConfetti(60);
        }
      }
      if (this.hooks.onUpdate) this.hooks.onUpdate(this.state, event || null);
      if (this.state.gameOver && this.hooks.onVictory) {
        this.hooks.onVictory(this.state);
      }
    }

    setSpeedMult(mult) {
      this.state.speedMult = mult === 2 ? 2 : 1;
      this._notify();
    }

    convertPeerToBot(peerId) {
      const p = this.state.players.find((q) => q.peerId === peerId && !q.isBot);
      if (!p) return;
      p.isBot = true;
      p.name = p.name + " (Bot)";
      this.addLog(`🤖 <b>${p.name}</b> terputus — diambil alih oleh Bot agar permainan lanjut.`, "info");
      this._notify();
      if (this.getCurrentPlayer()?.id === p.id && !this.state.gameOver) {
        this._resumeCurrentBotPhase();
      }
    }

    // ---------- Turn State Machine ----------

    beginTurn() {
      if (this.state.gameOver) return;
      const p = this.getCurrentPlayer();
      if (!p || p.bankrupt) {
        this._advanceToNextPlayer();
        return;
      }

      p.doublesStreak = 0;
      this.state.rolledDoubles = false;
      this.state.pendingBuyTile = null;
      this.state.pendingCard = null;
      this.state.pendingDebt = null;

      if (p.inJail) {
        this.state.phase = "AWAIT_JAIL";
        this.state.statusText = `${p.name} ditahan di Gedung KPK (giliran ke-${p.jailTurns + 1}/3).`;
      } else {
        this.state.phase = "AWAIT_ROLL";
        this.state.statusText = this.isPlayerLocallyControlled(p)
          ? `Giliran ${p.name}! Lempar dadu atau kelola aset dulu.`
          : `Giliran ${p.name}…`;
      }

      this._notify({ type: "turnStart", playerId: p.id });

      if (p.isBot) {
        this._runBotTurn();
      } else if (this.state.rules.mode === "local" && this.state.turnNumber > 1) {
        this._toast(`Giliran ${p.emoji} ${p.name}`, "Serahkan kontrol ke pemain ini.", "gold");
      }
    }

    async _resumeCurrentBotPhase() {
      const p = this.getCurrentPlayer();
      if (!p || !p.isBot || this.state.gameOver) return;
      if (this.state.phase === "AWAIT_JAIL" || this.state.phase === "AWAIT_ROLL") {
        await this._runBotTurn();
      } else if (this.state.phase === "AWAIT_BUY") {
        const ok = await this._sleep(500);
        if (!ok) return;
        if (MP.AI.shouldBuy(this, p, this.state.pendingBuyTile)) this.buyPendingProperty();
        else this.skipPendingProperty();
      } else if (this.state.phase === "CARD_REVEAL") {
        const ok = await this._sleep(1000);
        if (ok) this.acknowledgeCard();
      } else if (this.state.phase === "POST_ROLL") {
        await this._botPostRoll();
      }
    }

    async _runBotTurn() {
      const p = this.getCurrentPlayer();
      if (!p || !p.isBot || this.state.gameOver) return;

      const ok = await this._sleep(620);
      if (!ok || this.state.gameOver) return;

      if (this.state.phase === "AWAIT_JAIL") {
        const choice = MP.AI.chooseJailAction(this, p);
        if (choice === "card") await this.useJailCard();
        else if (choice === "pay") await this.payJailBail();
        else await this.rollDice();
      } else if (this.state.phase === "AWAIT_ROLL") {
        await this.rollDice();
      }
    }

    // ---------- Jail Decisions ----------

    async payJailBail() {
      const p = this.getCurrentPlayer();
      if (!p || !p.inJail || this.state.phase !== "AWAIT_JAIL") return;
      const bail = this.getTaxAmount(50);
      if (p.cash < bail) {
        this._toast("Saldo Kurang", `Butuh ${formatMoney(bail)} untuk membayar jaminan KPK.`, "crimson");
        return;
      }

      this._chargeDirect(p, bail, null, { toPot: true });
      p.inJail = false;
      p.jailTurns = 0;
      MP.Audio.cashOut(false);
      this.addLog(`💼 <b>${p.name}</b> membayar uang jaminan <b>${formatMoney(bail)}</b> dan bebas dari KPK.`, "jail");
      this._toast("Bebas dari KPK!", `${p.name} bayar jaminan ${formatMoney(bail)}.`, "jade");

      this.state.phase = "AWAIT_ROLL";
      this.state.statusText = `${p.name} bebas! Sekarang lempar dadu.`;
      this._notify();

      if (p.isBot) {
        const ok = await this._sleep(480);
        if (ok) await this.rollDice();
      }
    }

    async useJailCard() {
      const p = this.getCurrentPlayer();
      if (!p || !p.inJail || this.state.phase !== "AWAIT_JAIL" || p.jailCards <= 0) return;

      p.jailCards--;
      p.inJail = false;
      p.jailTurns = 0;
      MP.Audio.cardFlip();
      if (!p.isBot && this.isPlayerLocallyControlled(p)) this.unlockAchievement("ordal_escape");
      this.addLog(`🪪 <b>${p.name}</b> memakai <b>Kartu Kenalan Orang Dalam</b>! Langsung melenggang keluar KPK.`, "card");
      this._toast("Orang Dalam Beraksi!", `${p.name} bebas KPK gratis.`, "jade");

      this.state.phase = "AWAIT_ROLL";
      this.state.statusText = `${p.name} bebas lewat jalur dalam! Lempar dadu.`;
      this._notify();

      if (p.isBot) {
        const ok = await this._sleep(480);
        if (ok) await this.rollDice();
      }
    }

    // ---------- Dice Roll & Movement ----------

    async rollDice() {
      const p = this.getCurrentPlayer();
      if (!p || p.bankrupt || this.state.gameOver) return;
      if (this.state.phase !== "AWAIT_ROLL" && this.state.phase !== "AWAIT_JAIL" && !(this.state.phase === "POST_ROLL" && this.state.rolledDoubles)) {
        return;
      }

      const wasInJail = p.inJail;
      this.state.phase = "ANIMATING";
      this.state.rolledDoubles = false;
      this.state.statusText = `${p.name} melempar dadu…`;

      const d1 = 1 + Math.floor(Math.random() * 6);
      const d2 = 1 + Math.floor(Math.random() * 6);
      const sum = d1 + d2;
      const isDoubles = d1 === d2;

      this.state.lastDice = [d1, d2];
      this._notify({ type: "dice", d1, d2 });

      const token = this.sessionToken;
      if (this.board) {
        await this.board.animateDiceRoll(d1, d2, this.state.speedMult);
      } else {
        await this._sleep(500);
      }
      if (token !== this.sessionToken || this.state.gameOver) return;

      this._diceCallout(d1, d2, isDoubles);
      if (isDoubles) p.stats.doublesRolled++;

      // Case 1: Rolling inside KPK Jail
      if (wasInJail) {
        if (isDoubles) {
          p.inJail = false;
          p.jailTurns = 0;
          MP.Audio.doubles();
          this.addLog(`🎲 <b>${p.name}</b> melempar kembar <b>${d1}+${d2}</b>! Bebas dari KPK tanpa bayar.`, "jail");
          this._toast("Dadu Kembar! Bebas KPK!", `${p.name} melangkah ${sum} petak.`, "jade");
          await this._moveSteps(p, sum);
          if (token !== this.sessionToken || this.state.gameOver) return;
          await this._resolveLanding(p);
          return;
        }

        p.jailTurns++;
        if (p.jailTurns >= 3) {
          const bail = this.getTaxAmount(50);
          this.addLog(
            `⚖️ <b>${p.name}</b> melempar <b>${d1}+${d2}</b> (gagal ke-3). Wajib bayar jaminan <b>${formatMoney(bail)}</b> dan keluar KPK.`,
            "jail"
          );
          const survived = await this._chargePlayer(p, bail, null, { toPot: true });
          if (token !== this.sessionToken || this.state.gameOver) return;
          if (!survived) return;
          if (this.state.phase === "DEBT_RESCUE") {
            p.inJail = false;
            p.jailTurns = 0;
            this.state.pendingDebt.resumeMove = sum;
            this._notify();
            return;
          }
          p.inJail = false;
          p.jailTurns = 0;
          await this._moveSteps(p, sum);
          if (token !== this.sessionToken || this.state.gameOver) return;
          await this._resolveLanding(p);
          return;
        }

        this.addLog(
          `🕴️ <b>${p.name}</b> melempar <b>${d1}+${d2}</b> (bukan kembar). Masih diperiksa KPK (${p.jailTurns}/3).`,
          "jail"
        );
        this._enterPostRoll(p);
        return;
      }

      // Case 2: Normal Roll
      if (isDoubles) {
        p.doublesStreak++;
        MP.Audio.doubles();
        if (p.doublesStreak >= 3) {
          this.addLog(
            `🚨 <b>${p.name}</b> melempar kembar <b>${d1}+${d2}</b> 3× berturut-turut! Dicurigai main curang, langsung dipanggil KPK!`,
            "jail"
          );
          this._toast("3× Dadu Kembar!", `${p.name} diciduk KPK!`, "crimson");
          await this._sendToJail(p);
          if (token !== this.sessionToken || this.state.gameOver) return;
          this._enterPostRoll(p);
          return;
        }
        this.state.rolledDoubles = true;
        this._toast(`Dadu Kembar ${d1}+${d2}!`, `${p.name} dapat bonus 1× lemparan lagi.`, "gold");
      }

      this.addLog(
        `${p.emoji} <b>${p.name}</b> melempar <b>${d1} + ${d2} = ${sum}</b>${isDoubles ? " (Kembar!)" : ""}.`,
        "roll"
      );

      await this._moveSteps(p, sum);
      if (token !== this.sessionToken || this.state.gameOver) return;
      await this._resolveLanding(p);
    }

    async _moveSteps(player, steps) {
      const token = this.sessionToken;
      const dir = steps >= 0 ? 1 : -1;
      const count = Math.abs(steps);
      const totalP = this.state.players.length;
      const slotIdx = this.state.players.indexOf(player);

      for (let k = 0; k < count; k++) {
        const nextPos = (player.pos + dir + 40) % 40;
        const [ax, ay] = pawnOffset(slotIdx, player.pos, totalP);
        const [bx, by] = pawnOffset(slotIdx, nextPos, totalP);

        const ok = await this._tween(155, (t) => {
          player.animPos = {
            x: ax + (bx - ax) * t,
            y: ay + (by - ay) * t,
            z: Math.sin(t * Math.PI) * 44
          };
        });
        if (!ok || token !== this.sessionToken) return;

        player.animPos = null;
        player.pos = nextPos;
        MP.Audio.step(k);
        if (this.board) this.board.spawnLandingRing(nextPos, player.color);

        if (dir > 0 && nextPos === 0) {
          const goAmt = this.getGoBonus();
          this._creditPlayer(player, goAmt);
          MP.Audio.cashIn();
          this.addLog(
            `🏁 <b>${player.name}</b> melewati <b>GAJI UMR</b> +${formatMoney(goAmt)}.`,
            "income"
          );
          this._toast("Gaji UMR Cair!", `${player.name} +${formatMoney(goAmt)}`, "jade");
          this._notify();
        }
      }
      this._notify();
    }

    async _jumpToTile(player, targetTile, collectGo) {
      const token = this.sessionToken;
      const passedGo = collectGo && targetTile <= player.pos && player.pos !== targetTile;
      const totalP = this.state.players.length;
      const slotIdx = this.state.players.indexOf(player);
      const [ax, ay] = pawnOffset(slotIdx, player.pos, totalP);
      const [bx, by] = pawnOffset(slotIdx, targetTile, totalP);

      MP.Audio.jump();
      const ok = await this._tween(560, (t) => {
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        player.animPos = {
          x: ax + (bx - ax) * ease,
          y: ay + (by - ay) * ease,
          z: Math.sin(t * Math.PI) * 145
        };
      });
      if (!ok || token !== this.sessionToken) return;

      player.animPos = null;
      player.pos = targetTile;
      if (this.board) this.board.spawnLandingRing(targetTile, player.color);

      if (passedGo || (collectGo && targetTile === 0)) {
        const goAmt = this.getGoBonus();
        this._creditPlayer(player, goAmt);
        MP.Audio.cashIn();
        this.addLog(
          `🏁 <b>${player.name}</b> mengklaim <b>GAJI UMR</b> +${formatMoney(goAmt)}.`,
          "income"
        );
      }
      this._notify();
    }

    async _sendToJail(player) {
      this.state.rolledDoubles = false;
      player.doublesStreak = 0;
      player.inJail = true;
      player.jailTurns = 0;
      player.stats.jailVisits++;
      MP.Audio.jail();
      if (this.board) {
        this.board.shake(0.28);
        this.board.triggerSiren(3.5);
        this.board.focusTile(10, 1900);
      }
      this._banner("🚨", "DIPANGGIL KPK!", `${player.name} langsung digiring ke ruang pemeriksaan`, "crimson");
      await this._jumpToTile(player, 10, false);
      if (player.isBot && this.board) {
        this.board.spawnSpeech(pick(MP.Data.BOT_BANTER.jail), player.color, 10);
      }
      this._notify();
    }

    // ---------- Tile Landing Resolution ----------

    async _resolveLanding(player, opts) {
      const token = this.sessionToken;
      const tile = TILES[player.pos];
      if (!tile || player.bankrupt || this.state.gameOver) return;

      if (tile.type === "prop" || tile.type === "rail" || tile.type === "util") {
        const ps = this.state.properties[tile.id];

        // 1. Unowned property
        if (ps.ownerId === null) {
          this.state.pendingBuyTile = tile.id;
          this.state.phase = "AWAIT_BUY";
          this.state.statusText = `${player.name} mendarat di ${tile.name} (${formatMoney(tile.price)}).`;
          this._notify({ type: "landUnowned", tileId: tile.id });

          if (player.isBot) {
            const ok = await this._sleep(560);
            if (!ok || token !== this.sessionToken) return;
            if (MP.AI.shouldBuy(this, player, tile.id)) {
              this.buyPendingProperty();
            } else {
              this.skipPendingProperty();
            }
          }
          return;
        }

        // 2. Owned by someone else
        if (ps.ownerId !== player.id) {
          const owner = this.getPlayer(ps.ownerId);
          if (ps.mortgaged) {
            this.addLog(
              `🏷️ <b>${tile.name}</b> sedang digadai oleh ${owner.name} — <b>${player.name}</b> bebas sewa!`,
              "info"
            );
            this._enterPostRoll(player);
            return;
          }

          const rent = this.calcRent(tile.id, this.state.lastDice[0] + this.state.lastDice[1], opts);
          this.addLog(
            `💸 <b>${player.name}</b> bayar sewa <b>${formatMoney(rent)}</b> ke <b>${owner.name}</b> (${tile.name}). ${pick(QUIPS.rent)}`,
            "expense"
          );
          if (rent >= 140) {
            this._toast(`Sewa Sultan! -${formatMoney(rent)}`, `${player.name} bayar ke ${owner.name}`, "crimson");
            if (this.board) {
              this.board.shake(0.18);
              this.board.focusTile(player.pos, 1500);
              if (player.isBot) this.board.spawnSpeech(pick(MP.Data.BOT_BANTER.bigRentPaid), player.color, player.pos);
              else if (owner.isBot) this.board.spawnSpeech(pick(MP.Data.BOT_BANTER.bigRentGot), owner.color, owner.pos);
            }
          }

          player.stats.rentPaid += rent;
          owner.stats.rentCollected += rent;
          const survived = await this._chargePlayer(player, rent, owner.id, { bigSound: rent >= 120 });
          if (token !== this.sessionToken || this.state.gameOver) return;
          if (!survived || this.state.phase === "DEBT_RESCUE") return;
          this._enterPostRoll(player);
          return;
        }

        // 3. Own property
        this.addLog(`🏡 <b>${player.name}</b> meninjau aset sendiri di <b>${tile.name}</b>.`, "info");
        this._enterPostRoll(player);
        return;
      }

      if (tile.type === "tax") {
        const amt = this.getTaxAmount(tile.price);
        player.stats.taxPaid += amt;
        this.addLog(
          `🧾 <b>${player.name}</b> kena <b>${tile.name}</b> sebesar <b>${formatMoney(amt)}</b>.${this.state.rules.freeParkingPot ? " Masuk ke Dana Rebahan!" : ""}`,
          "expense"
        );
        this._toast(tile.name, `${player.name} bayar ${formatMoney(amt)}`, "crimson");
        const survived = await this._chargePlayer(player, amt, null, { toPot: true, bigSound: true });
        if (token !== this.sessionToken || this.state.gameOver) return;
        if (!survived || this.state.phase === "DEBT_RESCUE") return;
        this._enterPostRoll(player);
        return;
      }

      if (tile.type === "chance" || tile.type === "chest") {
        await this._drawCard(player, tile.type);
        return;
      }

      if (tile.type === "gojail") {
        this.addLog(
          `👮 Razia mendadak! <b>${player.name}</b> terjaring di <b>${tile.name}</b> dan langsung digiring ke Gedung KPK!`,
          "jail"
        );
        this._toast("Razia KPK!", `${player.name} langsung ditahan tanpa lewat GAJI.`, "crimson");
        await this._sendToJail(player);
        if (token !== this.sessionToken || this.state.gameOver) return;
        this._enterPostRoll(player);
        return;
      }

      if (tile.type === "free") {
        if (this.state.rules.freeParkingPot && this.state.freeParkingPot > 0) {
          const prize = this.state.freeParkingPot;
          this.state.freeParkingPot = 0;
          this._creditPlayer(player, prize);
          MP.Audio.jackpot();
          if (this.board) {
            this.board.spawnConfetti(60);
            this.board.shake(0.14);
            this.board.focusTile(20, 1700);
          }
          if (!player.isBot && this.isPlayerLocallyControlled(player) && prize >= 250) {
            this.unlockAchievement("jackpot_win");
          }
          this.addLog(
            `🎉 JACKPOT REBAHAN! <b>${player.name}</b> memborong Dana Rebahan sebesar <b>${formatMoney(prize)}</b>!`,
            "income"
          );
          this._banner("🎉", "JACKPOT REBAHAN!", `${player.name} memborong ${formatMoney(prize)}`, "gold");
          this._notify({ type: "confetti" });
        } else {
          this.addLog(`😴 <b>${player.name}</b> rebahan santai. Produktivitas nasional turun 0,1%.`, "info");
        }
        this._enterPostRoll(player);
        return;
      }

      // GO or Jail Just Visiting
      if (tile.type === "jail") {
        this.addLog(`👀 <b>${player.name}</b> cuma mampir ngopi di lobi KPK (bukan tahanan).`, "info");
      }
      this._enterPostRoll(player);
    }

    // ---------- Buying & Live Auction ----------

    buyPendingProperty() {
      const p = this.getCurrentPlayer();
      const tileId = this.state.pendingBuyTile;
      if (!p || this.state.phase !== "AWAIT_BUY" || tileId === null) return;

      const t = TILES[tileId];
      if (p.cash < t.price) {
        this._toast("Saldo Tidak Cukup", `Kamu butuh ${formatMoney(t.price)} untuk membeli ${t.name}.`, "crimson");
        return;
      }

      this._chargeDirect(p, t.price, null, { silentSound: true });
      this.state.properties[tileId].ownerId = p.id;
      this.state.pendingBuyTile = null;
      p.stats.propertiesBought++;

      const completedMonopoly = t.type === "prop" && this.hasMonopoly(p.id, t.group);
      if (completedMonopoly) {
        MP.Audio.monopoly();
        if (this.board) {
          this.board.spawnConfetti(52);
          this.board.focusTile(tileId, 1600);
          if (p.isBot) this.board.spawnSpeech(pick(MP.Data.BOT_BANTER.monopoly), p.color, tileId);
        }
        if (!p.isBot && this.isPlayerLocallyControlled(p)) this.unlockAchievement("first_monopoly");
        this.addLog(
          `👑 MONOPOLI KOMPLIT! <b>${p.name}</b> menguasai seluruh set <b>${GROUPS[t.group].name}</b>! Kini bisa bangun Ruko!`,
          "build"
        );
        this._banner("👑", "MONOPOLI KOMPLIT!", `${p.name} menguasai penuh set ${GROUPS[t.group].name}`, "gold");
      } else {
        MP.Audio.buy();
        this.addLog(
          `${t.icon} <b>${p.name}</b> membeli <b>${t.name}</b> seharga <b>${formatMoney(t.price)}</b>. ${pick(QUIPS.buy)}`,
          "buy"
        );
      }

      this._enterPostRoll(p);
    }

    skipPendingProperty() {
      const p = this.getCurrentPlayer();
      const tileId = this.state.pendingBuyTile;
      if (!p || this.state.phase !== "AWAIT_BUY" || tileId === null) return;

      const t = TILES[tileId];
      this.state.pendingBuyTile = null;
      this.addLog(`⏭️ <b>${p.name}</b> melewatkan <b>${t.name}</b>. ${pick(QUIPS.skip)}`, "info");

      const eligible = this.state.players.filter((q) => !q.bankrupt && q.cash >= 10);
      if (this.state.rules.auctions && eligible.length >= 2) {
        this._startAuction(tileId);
      } else {
        this._enterPostRoll(p);
      }
    }

    _startAuction(tileId) {
      this._clearAuctionTimer();
      const t = TILES[tileId];
      const eligible = this.state.players.filter((q) => !q.bankrupt && q.cash >= 10);

      const botMaxBids = {};
      eligible.forEach((p) => {
        if (p.isBot) botMaxBids[p.id] = MP.AI.calcAuctionMaxBid(this, p, tileId);
      });

      this.state.phase = "AUCTION";
      this.state.statusText = `Lelang Terbuka: ${t.name}!`;
      this.state.auction = {
        tileId,
        currentBid: 0,
        highestBidderId: null,
        activeIds: eligible.map((p) => p.id),
        passedIds: [],
        secondsLeft: 9,
        botMaxBids,
        lastBotTick: Date.now()
      };

      MP.Audio.gavel();
      this.addLog(`🔨 <b>LELANG TERBUKA</b> untuk <b>${t.name}</b> (harga pasar ${formatMoney(t.price)})!`, "buy");
      this._notify({ type: "auctionStart", tileId });

      this.auctionTimer = setInterval(() => this._tickAuction(), 250);
    }

    _clearAuctionTimer() {
      if (this.auctionTimer) {
        clearInterval(this.auctionTimer);
        this.auctionTimer = null;
      }
    }

    placeAuctionBid(playerId, amount) {
      const auc = this.state.auction;
      if (this.state.phase !== "AUCTION" || !auc) return false;
      const p = this.getPlayer(playerId);
      if (!p || p.bankrupt || !auc.activeIds.includes(playerId)) return false;

      const minBid = auc.highestBidderId === null ? 10 : auc.currentBid + 10;
      const bid = Math.max(minBid, Math.round(amount / 5) * 5);
      if (bid > p.cash) return false;
      if (auc.highestBidderId === playerId) return false;

      auc.currentBid = bid;
      auc.highestBidderId = playerId;
      auc.secondsLeft = 7;
      auc.lastBotTick = Date.now();
      MP.Audio.auctionBid();

      // Auto-remove active players who can no longer beat the bid
      auc.activeIds = auc.activeIds.filter((id) => {
        if (id === playerId) return true;
        const pl = this.getPlayer(id);
        if (!pl || pl.cash < bid + 10) {
          if (!auc.passedIds.includes(id)) auc.passedIds.push(id);
          return false;
        }
        return true;
      });

      this._notify({ type: "auctionBid" });
      if (auc.activeIds.length <= 1) {
        this._finishAuction();
      }
      return true;
    }

    passAuction(playerId) {
      const auc = this.state.auction;
      if (this.state.phase !== "AUCTION" || !auc) return;
      if (auc.highestBidderId === playerId) return; // Current leader cannot pass on themselves

      auc.activeIds = auc.activeIds.filter((id) => id !== playerId);
      if (!auc.passedIds.includes(playerId)) auc.passedIds.push(playerId);
      MP.Audio.uiClick();
      this._notify({ type: "auctionPass" });

      if (auc.activeIds.length === 0 || (auc.activeIds.length === 1 && auc.highestBidderId !== null)) {
        this._finishAuction();
      }
    }

    _tickAuction() {
      const auc = this.state.auction;
      if (this.state.phase !== "AUCTION" || !auc || this.state.gameOver) {
        this._clearAuctionTimer();
        return;
      }

      const now = Date.now();
      const humansStillActive = auc.activeIds.some((id) => {
        const pl = this.getPlayer(id);
        return pl && !pl.isBot && id !== auc.highestBidderId;
      });

      // Bot bidding AI step
      const botInterval = humansStillActive ? 1400 : 320;
      if (now - auc.lastBotTick >= botInterval) {
        auc.lastBotTick = now;
        const candidateBots = auc.activeIds
          .map((id) => this.getPlayer(id))
          .filter((p) => p && p.isBot && p.id !== auc.highestBidderId);

        if (candidateBots.length) {
          const minBid = auc.highestBidderId === null ? 10 : auc.currentBid + 10;
          const willing = candidateBots.filter((b) => (auc.botMaxBids[b.id] || 0) >= minBid && b.cash >= minBid);

          // Bots that can't/won't match pass cleanly
          candidateBots.forEach((b) => {
            if (!willing.includes(b)) {
              auc.activeIds = auc.activeIds.filter((id) => id !== b.id);
              if (!auc.passedIds.includes(b.id)) auc.passedIds.push(b.id);
            }
          });

          if (willing.length) {
            const bidder = pick(willing);
            const jump = auc.botMaxBids[bidder.id] - minBid >= 60 && Math.random() < 0.3 ? 20 : 0;
            this.placeAuctionBid(bidder.id, Math.min(bidder.cash, minBid + jump));
            return;
          }
        }
      }

      // Check early completion
      if (auc.activeIds.length === 0 || (auc.activeIds.length === 1 && auc.highestBidderId !== null)) {
        this._finishAuction();
        return;
      }

      // Countdown decrement
      const dec = humansStillActive ? 0.25 : 0.75;
      auc.secondsLeft = Math.max(0, +(auc.secondsLeft - dec).toFixed(2));
      if (auc.secondsLeft <= 0) {
        this._finishAuction();
        return;
      }

      if (this.hooks.onAuctionTick) this.hooks.onAuctionTick(auc);
    }

    _finishAuction() {
      this._clearAuctionTimer();
      const auc = this.state.auction;
      if (!auc) return;

      const t = TILES[auc.tileId];
      const winner = auc.highestBidderId !== null ? this.getPlayer(auc.highestBidderId) : null;
      this.state.auction = null;
      MP.Audio.gavel();

      if (winner && auc.currentBid > 0) {
        this._chargeDirect(winner, auc.currentBid, null, { silentSound: true });
        this.state.properties[auc.tileId].ownerId = winner.id;
        winner.stats.propertiesBought++;
        winner.stats.auctionsWon++;

        if (!winner.isBot && this.isPlayerLocallyControlled(winner) && auc.currentBid <= t.price * 0.75) {
          this.unlockAchievement("bargain_hunter");
        }

        const mono = t.type === "prop" && this.hasMonopoly(winner.id, t.group);
        if (mono) {
          MP.Audio.monopoly();
          if (this.board) this.board.spawnConfetti(48);
          if (!winner.isBot && this.isPlayerLocallyControlled(winner)) this.unlockAchievement("first_monopoly");
          this._banner("👑", "MONOPOLI LELANG!", `${winner.name} lengkapi set ${GROUPS[t.group].name}`, "gold");
        } else {
          MP.Audio.buy();
        }
        if (winner.isBot && this.board) {
          this.board.spawnSpeech(pick(MP.Data.BOT_BANTER.auctionWin), winner.color, winner.pos);
        }
        this.addLog(
          `🔨 TOK! <b>${winner.name}</b> memenangkan lelang <b>${t.name}</b> seharga <b>${formatMoney(auc.currentBid)}</b>!`,
          "buy"
        );
        this._toast("Lelang Dimenangkan!", `${winner.name} raih ${t.name} (${formatMoney(auc.currentBid)})`, "gold");
      } else {
        this.addLog(`🔨 Lelang <b>${t.name}</b> ditutup tanpa penawar. Tetap milik bank.`, "info");
      }

      this._enterPostRoll(this.getCurrentPlayer());
    }

    // ---------- Kartu Nasib & Dana Rakyat ----------

    async _drawCard(player, deckType) {
      const token = this.sessionToken;
      const isChest = deckType === "chest";
      const deckKey = isChest ? "chestDeck" : "chanceDeck";
      const sourceCards = isChest ? CHEST_CARDS : CHANCE_CARDS;

      if (!this.state[deckKey].length) {
        this.state[deckKey] = shuffle(sourceCards.map((c) => c.id));
      }
      const cardId = this.state[deckKey].shift();
      const card = sourceCards.find((c) => c.id === cardId) || sourceCards[0];

      MP.Audio.cardFlip();
      if (this.board) this.board.animateCardDraw(deckType);
      this.state.pendingCard = { deck: deckType, card, playerId: player.id };
      this.state.phase = "CARD_REVEAL";
      this.state.statusText = `${player.name} mengambil ${isChest ? "Dana Rakyat" : "Kartu Nasib"}!`;
      this._notify({ type: "card", deck: deckType, card });

      if (player.isBot) {
        const ok = await this._sleep(1450);
        if (ok && token === this.sessionToken && this.state.phase === "CARD_REVEAL") {
          await this.acknowledgeCard();
        }
      }
    }

    async acknowledgeCard() {
      if (this.state.phase !== "CARD_REVEAL" || !this.state.pendingCard) return;
      const token = this.sessionToken;
      const { deck, card, playerId } = this.state.pendingCard;
      const p = this.getPlayer(playerId);
      this.state.pendingCard = null;
      this.state.phase = "ANIMATING";

      const badge = deck === "chest" ? "📜" : "🃏";
      this.addLog(`${badge} <b>${card.title}:</b> <i>${card.text}</i>`, "card");
      this._notify();

      const ef = card.effect;
      if (!p || p.bankrupt) {
        this._enterPostRoll(this.getCurrentPlayer());
        return;
      }

      if (ef.type === "cash") {
        if (ef.amount >= 0) {
          this._creditPlayer(p, ef.amount);
          MP.Audio.cashIn();
          this._enterPostRoll(p);
        } else {
          const survived = await this._chargePlayer(p, -ef.amount, null, { toPot: !!ef.toPot, bigSound: -ef.amount >= 60 });
          if (token !== this.sessionToken || this.state.gameOver) return;
          if (!survived || this.state.phase === "DEBT_RESCUE") return;
          this._enterPostRoll(p);
        }
        return;
      }

      if (ef.type === "jailFree") {
        p.jailCards++;
        MP.Audio.buy();
        this._toast("Kartu Orang Dalam!", `${p.name} kini punya ${p.jailCards} kartu Bebas KPK.`, "jade");
        this._enterPostRoll(p);
        return;
      }

      if (ef.type === "jail") {
        await this._sendToJail(p);
        if (token !== this.sessionToken || this.state.gameOver) return;
        this._enterPostRoll(p);
        return;
      }

      if (ef.type === "moveTo") {
        await this._jumpToTile(p, ef.target, !!ef.collectGo);
        if (token !== this.sessionToken || this.state.gameOver) return;
        await this._resolveLanding(p);
        return;
      }

      if (ef.type === "moveRel") {
        await this._moveSteps(p, ef.steps);
        if (token !== this.sessionToken || this.state.gameOver) return;
        await this._resolveLanding(p);
        return;
      }

      if (ef.type === "nearest") {
        let target = (p.pos + 1) % 40;
        while (TILES[target].type !== ef.tileType) target = (target + 1) % 40;
        await this._jumpToTile(p, target, true);
        if (token !== this.sessionToken || this.state.gameOver) return;
        await this._resolveLanding(p, { railDouble: ef.tileType === "rail" });
        return;
      }

      if (ef.type === "repairs") {
        let houses = 0, hotels = 0;
        this.getOwnedTileIds(p.id).forEach((id) => {
          const h = this.state.properties[id].houses || 0;
          if (h >= 5) hotels++;
          else houses += h;
        });
        const totalCost = houses * ef.perHouse + hotels * ef.perHotel;
        if (totalCost > 0) {
          this.addLog(
            `🔧 <b>${p.name}</b> membayar biaya perbaikan <b>${formatMoney(totalCost)}</b> (${houses} Ruko, ${hotels} Menara).`,
            "expense"
          );
          const survived = await this._chargePlayer(p, totalCost, null, { toPot: true, bigSound: totalCost >= 100 });
          if (token !== this.sessionToken || this.state.gameOver) return;
          if (!survived || this.state.phase === "DEBT_RESCUE") return;
        } else {
          this.addLog(`😄 <b>${p.name}</b> belum punya bangunan, lolos dari biaya perbaikan!`, "info");
        }
        this._enterPostRoll(p);
        return;
      }

      if (ef.type === "payEach") {
        const others = this.state.players.filter((q) => !q.bankrupt && q.id !== p.id);
        const total = others.length * ef.amount;
        if (total > 0) {
          others.forEach((o) => this._creditPlayer(o, ef.amount));
          const survived = await this._chargePlayer(p, total, null, { bigSound: true });
          if (token !== this.sessionToken || this.state.gameOver) return;
          if (!survived || this.state.phase === "DEBT_RESCUE") return;
        }
        this._enterPostRoll(p);
        return;
      }

      if (ef.type === "collectEach") {
        const others = this.state.players.filter((q) => !q.bankrupt && q.id !== p.id);
        let collected = 0;
        others.forEach((o) => {
          const paid = Math.min(o.cash, ef.amount);
          if (paid > 0) {
            o.cash -= paid;
            this._fxCash(o, -paid);
            collected += paid;
          }
        });
        if (collected > 0) {
          this._creditPlayer(p, collected);
          MP.Audio.cashIn();
        }
        this._enterPostRoll(p);
        return;
      }

      this._enterPostRoll(p);
    }

    // ---------- Cash, Debt Rescue & Bankruptcy ----------

    _creditPlayer(player, amount) {
      if (!player || amount <= 0) return;
      player.cash += amount;
      if (player.cash > player.stats.peakCash) player.stats.peakCash = player.cash;
      this._fxCash(player, amount);
    }

    _chargeDirect(player, amount, creditorId, opts) {
      player.cash -= amount;
      this._fxCash(player, -amount);
      if (creditorId !== null && creditorId !== undefined) {
        const cred = this.getPlayer(creditorId);
        if (cred && !cred.bankrupt) this._creditPlayer(cred, amount);
      } else if (opts && opts.toPot && this.state.rules.freeParkingPot) {
        this.state.freeParkingPot += amount;
      }
      if (!opts || !opts.silentSound) {
        MP.Audio.cashOut(!!(opts && opts.bigSound));
      }
    }

    async _chargePlayer(player, amount, creditorId, opts) {
      if (amount <= 0) return true;
      const potential = player.cash + this.getMaxLiquidationValue(player);

      if (player.cash >= amount) {
        this._chargeDirect(player, amount, creditorId, opts);
        this._notify();
        return true;
      }

      // Insolvent even after liquidating everything -> immediate bankruptcy!
      if (potential < amount) {
        this._declareBankruptcy(player, creditorId, opts && opts.toPot);
        return false;
      }

      // Solvable debt: deduct and let player (or AI) liquidate assets
      this._chargeDirect(player, amount, creditorId, opts);

      if (player.isBot) {
        MP.AI.liquidateForDebt(this, player);
        if (player.cash < 0) {
          this._declareBankruptcy(player, creditorId, false);
          return false;
        }
        this.addLog(`🏦 <b>${player.name}</b> menggadai/menjual aset demi menutup hutang!`, "expense");
        this._notify();
        return true;
      }

      // Human player enters Debt Rescue mode
      this.state.phase = "DEBT_RESCUE";
      this.state.pendingDebt = { playerId: player.id, creditorId: creditorId ?? null, resumeMove: 0 };
      this.state.statusText = `⚠️ Kas ${player.name} minus (${formatMoney(player.cash)})! Jual Ruko atau gadai aset untuk selamat.`;
      this._toast("Awas Bangkrut!", `Cairkan aset minimal ${formatMoney(-player.cash)} agar selamat.`, "crimson");
      this._notify({ type: "debtRescue" });
      return true;
    }

    async resolveDebtRescue() {
      if (this.state.phase !== "DEBT_RESCUE" || !this.state.pendingDebt) return;
      const { playerId, resumeMove } = this.state.pendingDebt;
      const p = this.getPlayer(playerId);
      if (!p || p.cash < 0) {
        this._toast("Kas Masih Minus", `Masih butuh ${formatMoney(-p.cash)} lagi.`, "crimson");
        return;
      }

      this.state.pendingDebt = null;
      this._toast("Selamat dari Bangkrut!", `${p.name} berhasil melunasi hutang.`, "jade");
      MP.Audio.cashIn();

      if (resumeMove > 0) {
        const token = this.sessionToken;
        this.state.phase = "ANIMATING";
        this._notify();
        await this._moveSteps(p, resumeMove);
        if (token !== this.sessionToken || this.state.gameOver) return;
        await this._resolveLanding(p);
      } else {
        this._enterPostRoll(p);
      }
    }

    surrenderBankrupt() {
      if (this.state.phase !== "DEBT_RESCUE" || !this.state.pendingDebt) return;
      const { playerId, creditorId } = this.state.pendingDebt;
      const p = this.getPlayer(playerId);
      this.state.pendingDebt = null;
      if (p) this._declareBankruptcy(p, creditorId, false);
    }

    _declareBankruptcy(player, creditorId, toPot) {
      if (player.bankrupt) return;

      // Liquidate any buildings first into cash pool
      let salvage = Math.max(0, player.cash);
      const owned = this.getOwnedTileIds(player.id);
      owned.forEach((id) => {
        const ps = this.state.properties[id];
        if (ps.houses > 0) {
          salvage += ps.houses * Math.floor(GROUPS[TILES[id].group].houseCost / 2);
          ps.houses = 0;
        }
      });

      const creditor = creditorId !== null && creditorId !== undefined ? this.getPlayer(creditorId) : null;
      if (creditor && !creditor.bankrupt) {
        if (salvage > 0) this._creditPlayer(creditor, salvage);
        creditor.jailCards += player.jailCards;
        owned.forEach((id) => {
          this.state.properties[id].ownerId = creditor.id;
        });
        this.addLog(
          `💥 <b>${player.name}</b> BANGKRUT! Semua aset (${owned.length} properti) disita oleh <b>${creditor.name}</b>.`,
          "jail"
        );
      } else {
        if (toPot && this.state.rules.freeParkingPot && salvage > 0) {
          this.state.freeParkingPot += salvage;
        }
        owned.forEach((id) => {
          this.state.properties[id].ownerId = null;
          this.state.properties[id].houses = 0;
          this.state.properties[id].mortgaged = false;
        });
        this.addLog(
          `💥 <b>${player.name}</b> BANGKRUT ke Bank! Ditagih debt collector, dikira sedekah.`,
          "jail"
        );
      }

      player.cash = 0;
      player.jailCards = 0;
      player.bankrupt = true;
      player.inJail = false;
      this.state.rolledDoubles = false;

      MP.Audio.bankrupt();
      if (this.board) this.board.shake(0.35);
      this._toast(`${player.name} Bangkrut!`, "Satu saingan gugur dari papan.", "crimson");

      // Check victory condition
      const alive = this.state.players.filter((q) => !q.bankrupt);
      const humanAlive = alive.some((q) => !q.isBot);
      if (alive.length <= 1 || !humanAlive) {
        const winner = alive.sort((a, b) => this.calcNetWorth(b) - this.calcNetWorth(a))[0] || player;
        this._triggerVictory(winner);
        return;
      }

      this._advanceToNextPlayer();
    }

    _triggerVictory(winner) {
      this._clearAuctionTimer();
      this.state.gameOver = true;
      this.state.winnerId = winner.id;
      this.state.phase = "GAME_OVER";
      this.state.statusText = `🏆 ${winner.name} resmi jadi Sultan Nusantara!`;
      this._recordWealthSnapshot();
      GameEngine.clearSavedState();

      if (!winner.isBot && this.isPlayerLocallyControlled(winner)) {
        this.unlockAchievement("champion");
      }

      MP.Audio.victory();
      if (this.board) this.board.spawnConfetti(120);
      this._notify({ type: "confetti" });

      if (this.hooks.onVictory) this.hooks.onVictory(this.state);
    }

    // ---------- Post-Roll & Turn End ----------

    _enterPostRoll(player) {
      if (this.state.gameOver) return;
      if (!player || player.bankrupt) {
        this._advanceToNextPlayer();
        return;
      }

      this.state.phase = "POST_ROLL";
      if (this.state.rolledDoubles && !player.inJail) {
        this.state.statusText = `🎲 ${player.name} dapat dadu kembar! Lempar lagi atau kelola aset dulu.`;
      } else {
        this.state.statusText = this.isPlayerLocallyControlled(player)
          ? `Giliran ${player.name} selesai — kelola aset, tukar guling, atau akhiri giliran.`
          : `${player.name} meninjau portofolio aset…`;
      }

      this._notify();

      if (player.isBot) {
        this._botPostRoll();
      } else if (
        this.state.autoEndTurn &&
        !this.state.rolledDoubles &&
        !this.state.pendingTrade &&
        !this.hasAnyBuildableTile(player.id) &&
        this.isPlayerLocallyControlled(player)
      ) {
        const token = this.sessionToken;
        const turnSnap = this.state.turnNumber;
        this._sleep(920).then((ok) => {
          if (
            ok &&
            token === this.sessionToken &&
            !this.state.gameOver &&
            this.state.turnNumber === turnSnap &&
            this.state.phase === "POST_ROLL" &&
            !this.state.pendingTrade &&
            !this.state.rolledDoubles
          ) {
            this.endTurn();
          }
        });
      }
    }

    async _botPostRoll(skipTrade) {
      const token = this.sessionToken;
      const p = this.getCurrentPlayer();
      if (!p || !p.isBot || this.state.gameOver || this.state.phase !== "POST_ROLL") return;

      const actions = MP.AI.planDevelopment(this, p);
      for (const act of actions) {
        const ok = await this._sleep(420);
        if (!ok || token !== this.sessionToken || this.state.gameOver) return;
        if (act.type === "unmortgage") this.unmortgageProperty(p.id, act.tileId, true);
        else if (act.type === "build") this.buildOnProperty(p.id, act.tileId, true);
      }

      // Proactive AI negotiation offer (smart cooldown, pauses cleanly until human replies)
      if (!skipTrade && !this.state.pendingTrade && this.state.rules.mode !== "online") {
        const offer = MP.AI.considerProactiveTrade(this, p);
        if (offer) {
          this.state.pendingTrade = Object.assign({ id: Date.now(), resumeBotAfter: true }, offer);
          MP.Audio.tradeOffer();
          if (this.board) this.board.spawnSpeech(offer.botMessage, p.color, p.pos);
          this._notify({ type: "tradeOffer" });
          return;
        }
      }

      const ok = await this._sleep(520);
      if (!ok || token !== this.sessionToken || this.state.gameOver) return;

      if (this.state.rolledDoubles && !p.inJail) {
        await this.rollDice();
      } else {
        this.endTurn();
      }
    }

    endTurn() {
      if (this.state.gameOver) return;
      if (this.state.phase !== "POST_ROLL") return;
      const p = this.getCurrentPlayer();
      if (this.state.rolledDoubles && p && !p.inJail && !p.bankrupt) {
        return;
      }
      this._advanceToNextPlayer();
    }

    _advanceToNextPlayer() {
      const n = this.state.players.length;
      let next = (this.state.currentIdx + 1) % n;
      let guard = 0;
      while (this.state.players[next].bankrupt && guard < n) {
        next = (next + 1) % n;
        guard++;
      }
      if (next <= this.state.currentIdx) {
        this.state.roundNumber++;
        this._recordWealthSnapshot();
        this._maybeRotateWorldEvent();
      }
      this.state.currentIdx = next;
      this.state.turnNumber++;
      this.beginTurn();
    }

    // ---------- Property Management (Build / Sell / Mortgage / Unmortgage) ----------

    buildOnProperty(playerId, tileId, silentToast) {
      const check = this.canBuildOn(playerId, tileId);
      if (!check.ok) {
        if (!silentToast) this._toast("Belum Bisa Bangun", check.reason, "crimson");
        return false;
      }
      const p = this.getPlayer(playerId);
      const t = TILES[tileId];
      const ps = this.state.properties[tileId];

      p.cash -= check.cost;
      ps.houses = (ps.houses || 0) + 1;
      p.stats.buildingsBuilt++;

      const isHotel = ps.houses >= 5;
      MP.Audio.build(isHotel);
      this._fxCash(p, -check.cost);
      if (isHotel && this.board) {
        this.board.spawnConfetti(42);
        this.board.focusTile(tileId, 1600);
      }
      if (isHotel && !p.isBot && this.isPlayerLocallyControlled(p)) {
        this.unlockAchievement("first_hotel");
      }

      const label = isHotel ? "Menara Sultan 🏙️" : `Ruko Lv.${ps.houses} 🏠`;
      this.addLog(
        `🏗️ <b>${p.name}</b> membangun <b>${label}</b> di <b>${t.name}</b> (-${formatMoney(check.cost)}).`,
        "build"
      );
      if (isHotel) {
        this._banner("🏙️", "MENARA SULTAN BERDIRI!", `${p.name} bangun Menara megah di ${t.name}`, "gold");
      } else if (!silentToast) {
        this._toast("Ruko Dibangun!", `${t.name} → ${label}`, "gold");
      }
      this._notify();
      return true;
    }

    sellBuilding(playerId, tileId, silentToast) {
      const check = this.canSellBuildingOn(playerId, tileId);
      if (!check.ok) {
        if (!silentToast) this._toast("Tidak Bisa Jual", check.reason, "crimson");
        return false;
      }
      const p = this.getPlayer(playerId);
      const t = TILES[tileId];
      const ps = this.state.properties[tileId];

      ps.houses--;
      this._creditPlayer(p, check.refund);
      MP.Audio.sell();

      this.addLog(
        `🏚️ <b>${p.name}</b> menjual bangunan di <b>${t.name}</b> (+${formatMoney(check.refund)}).`,
        "info"
      );
      this._notify();
      return true;
    }

    mortgageProperty(playerId, tileId, silentToast) {
      const check = this.canMortgage(playerId, tileId);
      if (!check.ok) {
        if (!silentToast) this._toast("Tidak Bisa Gadai", check.reason, "crimson");
        return false;
      }
      const p = this.getPlayer(playerId);
      const t = TILES[tileId];
      this.state.properties[tileId].mortgaged = true;
      this._creditPlayer(p, check.value);
      MP.Audio.sell();

      this.addLog(
        `🏷️ <b>${p.name}</b> menggadai <b>${t.name}</b> ke Pegadaian (+${formatMoney(check.value)}).`,
        "info"
      );
      this._notify();
      return true;
    }

    unmortgageProperty(playerId, tileId, silentToast) {
      const check = this.canUnmortgage(playerId, tileId);
      if (!check.ok) {
        if (!silentToast) this._toast("Belum Bisa Tebus", check.reason, "crimson");
        return false;
      }
      const p = this.getPlayer(playerId);
      const t = TILES[tileId];
      p.cash -= check.cost;
      this.state.properties[tileId].mortgaged = false;
      MP.Audio.buy();
      this._fxCash(p, -check.cost);

      this.addLog(
        `✅ <b>${p.name}</b> menebus gadai <b>${t.name}</b> (-${formatMoney(check.cost)}).`,
        "buy"
      );
      this._notify();
      return true;
    }

    // ---------- Trading / Tukar Guling ----------

    validateTrade(offer) {
      const from = this.getPlayer(offer.fromId);
      const to = this.getPlayer(offer.toId);
      if (!from || !to || from.bankrupt || to.bankrupt || from.id === to.id) {
        return { ok: false, reason: "Target tukar guling tidak valid." };
      }
      if (offer.giveCash < 0 || offer.wantCash < 0) return { ok: false, reason: "Nominal kas tidak valid." };
      if (offer.giveCash > from.cash) return { ok: false, reason: "Kasmu tidak mencukupi." };
      if (offer.wantCash > to.cash) return { ok: false, reason: `Kas ${to.name} tidak mencukupi.` };
      if ((offer.giveJailCards || 0) > from.jailCards || (offer.wantJailCards || 0) > to.jailCards) {
        return { ok: false, reason: "Kartu Orang Dalam tidak mencukupi." };
      }

      const giveTiles = offer.giveTiles || [];
      const wantTiles = offer.wantTiles || [];
      const hasAnything =
        giveTiles.length + wantTiles.length + offer.giveCash + offer.wantCash + (offer.giveJailCards || 0) + (offer.wantJailCards || 0) > 0;
      if (!hasAnything) return { ok: false, reason: "Pilih minimal satu aset atau uang untuk ditukar." };

      for (const id of giveTiles) {
        const ps = this.state.properties[id];
        if (!ps || ps.ownerId !== from.id) return { ok: false, reason: "Properti bukan milikmu." };
        if (this._groupHasBuildings(id)) return { ok: false, reason: `Jual bangunan di set ${TILES[id].name} dulu.` };
      }
      for (const id of wantTiles) {
        const ps = this.state.properties[id];
        if (!ps || ps.ownerId !== to.id) return { ok: false, reason: `Properti bukan milik ${to.name}.` };
        if (this._groupHasBuildings(id)) return { ok: false, reason: `Set ${TILES[id].name} masih ada bangunan.` };
      }

      return { ok: true };
    }

    _groupHasBuildings(tileId) {
      const t = TILES[tileId];
      if (!t || t.type !== "prop") return false;
      return getGroupTileIds(t.group).some((id) => (this.state.properties[id]?.houses || 0) > 0);
    }

    proposeTrade(offer) {
      const v = this.validateTrade(offer);
      if (!v.ok) {
        this._toast("Tawaran Tidak Valid", v.reason, "crimson");
        return { ok: false, reason: v.reason };
      }

      const to = this.getPlayer(offer.toId);
      if (to.isBot) {
        const evalRes = MP.AI.evaluateTrade(this, offer);
        if (evalRes.accept) {
          this._executeTrade(offer);
          this._toast(`${to.name} Sepakat!`, evalRes.reason, "jade");
          if (offer.resumeBotAfter) this._botPostRoll(true);
          return { ok: true, accepted: true, reason: evalRes.reason };
        }
        MP.Audio.cashOut(false);
        this.addLog(`🤝 ${to.name} menolak tukar guling: “${evalRes.reason}”`, "info");
        this._toast(`${to.name} Menolak`, evalRes.reason, "crimson");
        this._notify();
        if (offer.resumeBotAfter) this._botPostRoll(true);
        return { ok: true, accepted: false, reason: evalRes.reason };
      }

      this.state.pendingTrade = Object.assign({ id: Date.now() }, offer);
      MP.Audio.tradeOffer();
      this._notify({ type: "tradeOffer" });
      return { ok: true, pending: true };
    }

    respondPendingTrade(accept, skipResume) {
      const offer = this.state.pendingTrade;
      if (!offer) return;
      this.state.pendingTrade = null;
      const to = this.getPlayer(offer.toId);

      if (accept && this.validateTrade(offer).ok) {
        this._executeTrade(offer);
        this._toast("Tukar Guling Sah!", `${to.name} menerima kesepakatan.`, "jade");
      } else if (!skipResume) {
        MP.Audio.cashOut(false);
        this.addLog(`🤝 <b>${to ? to.name : "Lawan"}</b> menolak penawaran tukar guling.`, "info");
        this._toast("Tawaran Ditolak", `${to ? to.name : "Lawan"} tidak sepakat.`, "crimson");
        this._notify();
      } else {
        this._notify();
      }

      if (offer.resumeBotAfter && !skipResume) {
        this._botPostRoll(true);
      }
    }

    _executeTrade(offer) {
      const from = this.getPlayer(offer.fromId);
      const to = this.getPlayer(offer.toId);

      from.cash -= offer.giveCash || 0;
      to.cash += offer.giveCash || 0;
      to.cash -= offer.wantCash || 0;
      from.cash += offer.wantCash || 0;

      if (from.cash > from.stats.peakCash) from.stats.peakCash = from.cash;
      if (to.cash > to.stats.peakCash) to.stats.peakCash = to.cash;

      from.jailCards -= offer.giveJailCards || 0;
      to.jailCards += offer.giveJailCards || 0;
      to.jailCards -= offer.wantJailCards || 0;
      from.jailCards += offer.wantJailCards || 0;

      (offer.giveTiles || []).forEach((id) => {
        this.state.properties[id].ownerId = to.id;
      });
      (offer.wantTiles || []).forEach((id) => {
        this.state.properties[id].ownerId = from.id;
      });

      from.stats.tradesCompleted++;
      to.stats.tradesCompleted++;

      if (
        (!from.isBot && this.isPlayerLocallyControlled(from)) ||
        (!to.isBot && this.isPlayerLocallyControlled(to))
      ) {
        this.unlockAchievement("master_trader");
      }

      MP.Audio.monopoly();
      const gNames = (offer.giveTiles || []).map((id) => TILES[id].short);
      if (offer.giveCash) gNames.push(formatMoney(offer.giveCash));
      if (offer.giveJailCards) gNames.push("Kartu KPK");

      const wNames = (offer.wantTiles || []).map((id) => TILES[id].short);
      if (offer.wantCash) wNames.push(formatMoney(offer.wantCash));
      if (offer.wantJailCards) wNames.push("Kartu KPK");

      this.addLog(
        `🤝 <b>TUKAR GULING SAH!</b> <b>${from.name}</b> (${gNames.join(" + ") || "—"}) ⇄ <b>${to.name}</b> (${wNames.join(" + ") || "—"}).`,
        "build"
      );
      this._notify();
    }

    // ---------- Remote Intent Router (for Online Host) ----------

    handleRemoteIntent(peerId, action, payload) {
      if (this.isRemoteGuest || this.state.gameOver) return;
      const actor = this.state.players.find((p) => p.peerId === peerId && !p.bankrupt);
      if (!actor) return;

      if (action === "auctionBid") {
        this.placeAuctionBid(actor.id, payload?.amount || 0);
        return;
      }
      if (action === "auctionPass") {
        this.passAuction(actor.id);
        return;
      }
      if (action === "tradeRespond" && this.state.pendingTrade?.toId === actor.id) {
        this.respondPendingTrade(!!payload?.accept);
        return;
      }

      const cur = this.getCurrentPlayer();
      const isTurnOwner = cur && cur.id === actor.id;
      if (!isTurnOwner) return;

      switch (action) {
        case "roll": this.rollDice(); break;
        case "jailPay": this.payJailBail(); break;
        case "jailCard": this.useJailCard(); break;
        case "buy": this.buyPendingProperty(); break;
        case "skip": this.skipPendingProperty(); break;
        case "cardAck": this.acknowledgeCard(); break;
        case "endTurn": this.endTurn(); break;
        case "build": this.buildOnProperty(actor.id, payload?.tileId); break;
        case "sell": this.sellBuilding(actor.id, payload?.tileId); break;
        case "mortgage": this.mortgageProperty(actor.id, payload?.tileId); break;
        case "unmortgage": this.unmortgageProperty(actor.id, payload?.tileId); break;
        case "debtResolve": this.resolveDebtRescue(); break;
        case "surrender": this.surrenderBankrupt(); break;
        case "tradePropose":
          this.proposeTrade(Object.assign({}, payload, { fromId: actor.id }));
          break;
      }
    }
  }

  // Persistent Lencana Sultan Achievements Store
  const ACH_KEY = "mn_achievements_v1";
  const Achievements = {
    _load() {
      try {
        const raw = localStorage.getItem(ACH_KEY);
        return raw ? JSON.parse(raw) : {};
      } catch (_) {
        return {};
      }
    },
    _save(map) {
      try {
        localStorage.setItem(ACH_KEY, JSON.stringify(map));
      } catch (_) {}
    },
    getUnlockedMap() {
      return this._load();
    },
    isUnlocked(id) {
      return !!this._load()[id];
    },
    unlock(id) {
      const def = (MP.Data.ACHIEVEMENTS || []).find((a) => a.id === id);
      if (!def) return null;
      const map = this._load();
      if (map[id]) return null;
      map[id] = Date.now();
      this._save(map);
      return def;
    },
    count() {
      const map = this._load();
      return (MP.Data.ACHIEVEMENTS || []).filter((a) => map[a.id]).length;
    }
  };

  MP.Achievements = Achievements;
  MP.GameEngine = GameEngine;
})(window);
