/* ==========================================================================
   MONOPOLI NUSANTARA – EDISI SAMBAT NASIONAL
   js/ui.js — Reactive HUD, Modals, Deed Inspector, Trade & Auction UI
   ========================================================================== */
(function (global) {
  "use strict";

  const MP = (global.Menacepoly = global.Menacepoly || {});
  const { GROUPS, TILES, TOKENS, formatMoney, getGroupTileIds } = MP.Data;

  const $ = (sel) => document.querySelector(sel);

  class UIController {
    constructor(engine, board, getNetwork) {
      this.engine = engine;
      this.board = board;
      this.getNetwork = getNetwork;

      this.inspectedTileId = null;
      this.deedAutoOpened = false;
      this.lastCash = {};
      this.cashDeltas = {};
      this.lastLogCount = -1;
      this.lastLogTopId = null;
      this.lastPhase = null;
      this.tradeDraft = null;
      this.activeIntelTab = "log";
      this.logFilter = "all";
      this.diceCalloutTimer = null;

      this._bindControls();
      this._bindKeyboard();
    }

    // Unified local + online action dispatcher
    dispatch(action, payload) {
      MP.Audio.unlock();
      if (this.engine.isRemoteGuest) {
        const net = this.getNetwork ? this.getNetwork() : null;
        if (net) net.sendIntent(action, payload);
        return;
      }

      const cur = this.engine.getCurrentPlayer();
      const actorId = payload && typeof payload.playerId === "number" ? payload.playerId : cur?.id;

      switch (action) {
        case "roll": this.engine.rollDice(); break;
        case "jailPay": this.engine.payJailBail(); break;
        case "jailCard": this.engine.useJailCard(); break;
        case "buy": this.engine.buyPendingProperty(); break;
        case "skip": this.engine.skipPendingProperty(); break;
        case "cardAck": this.engine.acknowledgeCard(); break;
        case "endTurn": this.engine.endTurn(); break;
        case "build": this.engine.buildOnProperty(actorId, payload.tileId); break;
        case "sell": this.engine.sellBuilding(actorId, payload.tileId); break;
        case "mortgage": this.engine.mortgageProperty(actorId, payload.tileId); break;
        case "unmortgage": this.engine.unmortgageProperty(actorId, payload.tileId); break;
        case "debtResolve": this.engine.resolveDebtRescue(); break;
        case "surrender": this.engine.surrenderBankrupt(); break;
        case "auctionBid": this.engine.placeAuctionBid(payload.playerId, payload.amount); break;
        case "auctionPass": this.engine.passAuction(payload.playerId); break;
        case "tradePropose": this.engine.proposeTrade(payload); break;
        case "tradeRespond": this.engine.respondPendingTrade(!!payload.accept, !!payload.skipResume); break;
      }
    }

    getActiveLocalActor() {
      const st = this.engine.state;
      if (!st || !st.started) return null;
      if (st.rules.mode === "online") {
        return st.players.find((p) => p.peerId === this.engine.localPeerId && !p.bankrupt) || null;
      }
      const cur = this.engine.getCurrentPlayer();
      if (cur && !cur.isBot && !cur.bankrupt) return cur;
      return st.players.find((p) => !p.isBot && !p.bankrupt) || null;
    }

    canManageNow(player) {
      const st = this.engine.state;
      if (!player || player.bankrupt || st.gameOver) return false;
      const cur = this.engine.getCurrentPlayer();
      if (!cur || cur.id !== player.id) return false;
      if (!this.engine.isPlayerLocallyControlled(player)) return false;
      return ["AWAIT_ROLL", "AWAIT_JAIL", "AWAIT_BUY", "POST_ROLL", "DEBT_RESCUE"].includes(st.phase);
    }

    _bindControls() {
      // Top HUD utility controls
      $("#btn-speed").onclick = () => {
        MP.Audio.uiClick();
        const next = this.engine.state.speedMult === 1 ? 2 : 1;
        this.engine.setSpeedMult(next);
        $("#btn-speed").textContent = next + "×";
        $("#btn-speed").classList.toggle("active", next === 2);
        this.showToast(`Kecepatan ${next}×`, next === 2 ? "Animasi dice & langkah dipercepat." : "Kecepatan normal.", "gold");
      };

      const btnAutoEnd = $("#btn-auto-end");
      if (btnAutoEnd) {
        btnAutoEnd.onclick = () => {
          MP.Audio.uiClick();
          const next = !this.engine.state.autoEndTurn;
          this.engine.setAutoEndTurn(next);
          btnAutoEnd.classList.toggle("active", next);
          this.showToast(
            next ? "Auto-Lanjut Aktif" : "Auto-Lanjut Nonaktif",
            next ? "Giliran lanjut otomatis bila tak ada aksi bangun." : "Kendali akhiri giliran kembali manual.",
            "gold"
          );
        };
      }

      const btnMusic = $("#btn-music");
      if (btnMusic) {
        btnMusic.onclick = () => {
          const on = MP.Audio.toggleMusic();
          btnMusic.classList.toggle("active", on);
          $("#btn-mute").textContent = MP.Audio.isMuted() ? "🔇" : "🔊";
          this.showToast(on ? "🎵 Ambience Nusantara Aktif" : "🎵 Musik Dimatikan", on ? "Alunan pelog lembut menyala." : "", "gold");
        };
      }

      const newsPill = $("#news-pill");
      if (newsPill) {
        newsPill.onclick = () => {
          MP.Audio.uiClick();
          const ev = this.engine.state.worldEvent;
          if (ev) this.showToast(`${ev.icon} ${ev.title}`, `${ev.desc} (Sisa ${ev.roundsLeft} putaran)`, "gold");
        };
      }

      $("#btn-mute").onclick = () => {
        const muted = MP.Audio.toggleMute();
        $("#btn-mute").textContent = muted ? "🔇" : "🔊";
        $("#btn-mute").classList.toggle("active", muted);
      };
      $("#btn-mute").textContent = MP.Audio.isMuted() ? "🔇" : "🔊";

      $("#btn-fullscreen").onclick = () => {
        MP.Audio.uiClick();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      };

      const openRulesModal = (tab) => {
        MP.Audio.uiClick();
        this._renderAchievements();
        this._switchRulesTab(tab || "guide");
        $("#rules-modal").hidden = false;
      };
      $("#btn-rules").onclick = () => openRulesModal("guide");
      $("#lobby-rules-btn").onclick = () => openRulesModal("guide");
      $("#btn-rules-close").onclick = () => ($("#rules-modal").hidden = true);
      $("#btn-rules-ok").onclick = () => ($("#rules-modal").hidden = true);

      document.querySelectorAll("[data-rtab]").forEach((btn) => {
        btn.onclick = () => {
          MP.Audio.uiClick();
          this._switchRulesTab(btn.dataset.rtab);
        };
      });

      // Sidebar 3-tab Intelligence Switcher (Riwayat / Peta Set / Statistik)
      document.querySelectorAll(".intel-tab").forEach((btn) => {
        btn.onclick = () => {
          MP.Audio.uiClick();
          this.activeIntelTab = btn.dataset.intel;
          document.querySelectorAll(".intel-tab").forEach((b) => {
            const on = b.dataset.intel === this.activeIntelTab;
            b.classList.toggle("active", on);
            b.setAttribute("aria-selected", on ? "true" : "false");
          });
          $("#intel-log-pane").hidden = this.activeIntelTab !== "log";
          $("#intel-matrix-pane").hidden = this.activeIntelTab !== "matrix";
          $("#intel-stats-pane").hidden = this.activeIntelTab !== "stats";
          if (this.activeIntelTab === "matrix") this._renderMonopolyMatrix(this.engine.state);
          if (this.activeIntelTab === "stats") this._renderWealthChart(this.engine.state);
        };
      });

      // Log category filter chips
      document.querySelectorAll("[data-lfilt]").forEach((btn) => {
        btn.onclick = () => {
          MP.Audio.uiClick();
          this.logFilter = btn.dataset.lfilt;
          document.querySelectorAll("[data-lfilt]").forEach((b) =>
            b.classList.toggle("active", b.dataset.lfilt === this.logFilter)
          );
          this.lastLogCount = -1;
          this._renderLog(this.engine.state);
        };
      });

      // Camera preset chips
      document.querySelectorAll(".cam-chip").forEach((btn) => {
        btn.onclick = () => {
          MP.Audio.uiClick();
          const mode = btn.dataset.cam;
          if (mode === "reset") {
            this.board.resetCamera();
            this._highlightCamChip("iso");
          } else {
            this.board.setCameraPreset(mode);
            this._highlightCamChip(mode);
          }
        };
      });

      // Deed inspector close
      $("#deed-close").onclick = () => {
        MP.Audio.uiClick();
        this.inspectedTileId = null;
        this.deedAutoOpened = false;
        $("#deed-panel").hidden = true;
        if (this.board) this.board.selectedIndex = -1;
      };

      // Primary action dock buttons
      $("#btn-roll").onclick = () => this.dispatch("roll");
      $("#btn-buy").onclick = () => this.dispatch("buy");
      $("#btn-skip").onclick = () => this.dispatch("skip");
      $("#btn-end-turn").onclick = () => this.dispatch("endTurn");
      $("#btn-jail-opts").onclick = () => this.openJailModal();
      $("#btn-debt-rescue").onclick = () => this.openManageModal(true);

      // Secondary action dock buttons
      $("#btn-manage").onclick = () => {
        MP.Audio.uiClick();
        this.openManageModal(false);
      };
      $("#btn-trade").onclick = () => {
        MP.Audio.uiClick();
        this.openTradeModal();
      };

      // Card reveal button
      $("#btn-card-ack").onclick = () => this.dispatch("cardAck");

      // Modal close buttons
      $("#btn-manage-close").onclick = () => {
        if (this.engine.state.phase === "DEBT_RESCUE") return; // Keep visible until resolved or minimize via button
        $("#manage-modal").hidden = true;
      };
      $("#btn-trade-close").onclick = () => this._cancelTradeModal();
      $("#btn-jail-close").onclick = () => ($("#jail-modal").hidden = true);
      $("#btn-player-close").onclick = () => ($("#player-modal").hidden = true);

      // Backdrop click closes non-mandatory modals
      ["rules-modal", "player-modal", "jail-modal"].forEach((id) => {
        $("#" + id).addEventListener("click", (e) => {
          if (e.target.id === id) e.target.hidden = true;
        });
      });
      $("#manage-modal").addEventListener("click", (e) => {
        if (e.target.id === "manage-modal" && this.engine.state.phase !== "DEBT_RESCUE") {
          e.target.hidden = true;
        }
      });

      // Online Emotes
      document.querySelectorAll(".emote-btn").forEach((btn) => {
        btn.onclick = () => {
          MP.Audio.uiClick();
          const net = this.getNetwork ? this.getNetwork() : null;
          if (net && net.connected) net.sendEmote(btn.dataset.emote);
        };
      });
    }

    _highlightCamChip(mode) {
      document.querySelectorAll(".cam-chip").forEach((c) => {
        c.classList.toggle("active", c.dataset.cam === mode);
      });
    }

    _bindKeyboard() {
      global.addEventListener("keydown", (e) => {
        const tag = (e.target && e.target.tagName) || "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (!$("#lobby-screen").hidden) return;

        const key = e.key.toLowerCase();

        if (key === "escape") {
          if (!$("#rules-modal").hidden) { $("#rules-modal").hidden = true; return; }
          if (!$("#player-modal").hidden) { $("#player-modal").hidden = true; return; }
          if (!$("#jail-modal").hidden) { $("#jail-modal").hidden = true; return; }
          if (!$("#trade-modal").hidden && !this.engine.state.pendingTrade) { this._cancelTradeModal(); return; }
          if (!$("#manage-modal").hidden && this.engine.state.phase !== "DEBT_RESCUE") { $("#manage-modal").hidden = true; return; }
          if (!$("#deed-panel").hidden) {
            this.inspectedTileId = null;
            this.deedAutoOpened = false;
            $("#deed-panel").hidden = true;
            if (this.board) this.board.selectedIndex = -1;
          }
          return;
        }

        // Camera hotkeys
        if (key === "1") { this.board.setCameraPreset("iso"); this._highlightCamChip("iso"); return; }
        if (key === "2") { this.board.setCameraPreset("top"); this._highlightCamChip("top"); return; }
        if (key === "3") { this.board.setCameraPreset("cinematic"); this._highlightCamChip("cinematic"); return; }
        if (key === "r") { this.board.resetCamera(); this._highlightCamChip("iso"); return; }

        // Card modal space confirm
        if (!$("#card-modal").hidden && (key === " " || key === "enter")) {
          e.preventDefault();
          const pc = this.engine.state.pendingCard;
          if (pc && this.engine.isPlayerLocallyControlled(this.engine.getPlayer(pc.playerId))) {
            this.dispatch("cardAck");
          }
          return;
        }

        // Ignore game shortcuts if another modal is open
        if (
          !$("#auction-modal").hidden ||
          !$("#manage-modal").hidden ||
          !$("#trade-modal").hidden ||
          !$("#victory-modal").hidden
        ) {
          return;
        }

        const st = this.engine.state;
        const cur = this.engine.getCurrentPlayer();
        const localTurn = cur && this.engine.isPlayerLocallyControlled(cur);

        if (key === "m") {
          e.preventDefault();
          this.openManageModal(false);
          return;
        }
        if (key === "t") {
          e.preventDefault();
          this.openTradeModal();
          return;
        }

        if (!localTurn) return;

        if (key === " " || key === "enter") {
          e.preventDefault();
          if (st.phase === "AWAIT_ROLL") this.dispatch("roll");
          else if (st.phase === "AWAIT_JAIL") this.openJailModal();
          else if (st.phase === "POST_ROLL") {
            if (st.rolledDoubles && !cur.inJail) this.dispatch("roll");
            else this.dispatch("endTurn");
          }
        } else if (key === "b" && st.phase === "AWAIT_BUY") {
          e.preventDefault();
          this.dispatch("buy");
        } else if (key === "s" && st.phase === "AWAIT_BUY") {
          e.preventDefault();
          this.dispatch("skip");
        }
      });
    }

    // ---------- Hover & Tile Inspection ----------

    onHoverTile(tileId) {
      const tip = $("#board-tip");
      if (tileId < 0) {
        tip.textContent = "Seret papan untuk memutar · Gulir untuk zoom · Klik petak untuk detail sertifikat";
        return;
      }
      const t = TILES[tileId];
      const ps = this.engine.state.properties[tileId];
      let detail = "";
      if (t.type === "prop" || t.type === "rail" || t.type === "util") {
        if (ps && ps.ownerId !== null) {
          const owner = this.engine.getPlayer(ps.ownerId);
          const bLabel =
            ps.houses >= 5 ? " · 🏙️ Menara" : ps.houses > 0 ? ` · 🏠 ${ps.houses} Ruko` : "";
          detail = ps.mortgaged
            ? `Milik ${owner?.name} · DIGADAI (bebas sewa)`
            : `Milik ${owner?.name}${bLabel} · Sewa ${formatMoney(this.engine.calcRent(tileId))}`;
        } else {
          detail = `Tersedia · Harga ${formatMoney(t.price)}`;
        }
      } else if (t.type === "tax") {
        detail = `Pajak ${formatMoney(t.price)}`;
      } else if (t.type === "free") {
        detail = this.engine.state.rules.freeParkingPot
          ? `Dana Rebahan: ${formatMoney(this.engine.state.freeParkingPot)}`
          : "Rebahan gratis";
      } else if (t.type === "go") {
        detail = `Lewat sini dapat ${formatMoney(this.engine.state.rules.goBonus)}`;
      } else {
        detail = t.flavor;
      }
      tip.textContent = `${t.icon} ${t.name} — ${detail}`;
    }

    inspectTile(tileId, autoOpened) {
      this.inspectedTileId = tileId;
      this.deedAutoOpened = !!autoOpened;
      if (this.board) this.board.selectedIndex = tileId;
      this._renderDeedPanel();
    }

    // ---------- Toast Notification ----------

    showToast(title, subtitle, tone) {
      const layer = $("#toast-layer");
      const el = document.createElement("div");
      el.className = `toast tone-${tone || "gold"}`;
      el.innerHTML = `<div><div class="toast-title">${this._esc(title)}</div>${
        subtitle ? `<div class="toast-sub">${this._esc(subtitle)}</div>` : ""
      }</div>`;
      layer.appendChild(el);
      while (layer.children.length > 3) layer.firstChild.remove();

      setTimeout(() => {
        el.classList.add("out");
        setTimeout(() => el.remove(), 260);
      }, 3100);
    }

    showBanner(icon, title, subtitle, tone) {
      const layer = $("#stinger-layer");
      if (!layer) return;
      const el = document.createElement("div");
      el.className = `stinger-ribbon tone-${tone || "gold"}`;
      el.innerHTML = `<span class="stinger-icon">${icon}</span>
        <div>
          <div class="stinger-title">${this._esc(title)}</div>
          <div class="stinger-sub">${this._esc(subtitle)}</div>
        </div>`;
      layer.innerHTML = "";
      layer.appendChild(el);
      setTimeout(() => {
        el.classList.add("out");
        setTimeout(() => el.remove(), 280);
      }, 2800);
    }

    showDiceCallout(d1, d2, isDoubles) {
      const el = $("#dice-callout");
      if (!el) return;
      clearTimeout(this.diceCalloutTimer);
      el.className = isDoubles ? "doubles" : "";
      el.innerHTML = isDoubles
        ? `✨ ${d1} + ${d2} = ${d1 + d2} · KEMBAR!`
        : `🎲 ${d1} + ${d2} = ${d1 + d2}`;
      el.hidden = false;
      this.diceCalloutTimer = setTimeout(() => {
        el.hidden = true;
      }, 1350);
    }

    _switchRulesTab(tab) {
      document.querySelectorAll("[data-rtab]").forEach((b) =>
        b.classList.toggle("active", b.dataset.rtab === tab)
      );
      $("#rtab-guide").hidden = tab !== "guide";
      $("#rtab-badges").hidden = tab !== "badges";
    }

    _renderAchievements() {
      const grid = $("#ach-grid");
      if (!grid || !MP.Achievements) return;
      const unlocked = MP.Achievements.getUnlockedMap();
      const list = MP.Data.ACHIEVEMENTS || [];
      const count = list.filter((a) => unlocked[a.id]).length;
      const cntEl = $("#ach-count-tab");
      if (cntEl) cntEl.textContent = `${count}/${list.length}`;

      grid.innerHTML = list
        .map((a) => {
          const ok = !!unlocked[a.id];
          return `<div class="ach-card${ok ? " unlocked" : ""}">
            <span class="ach-icon">${a.icon}</span>
            <div>
              <strong>${this._esc(a.title)}</strong>
              <small>${this._esc(a.desc)}</small>
            </div>
          </div>`;
        })
        .join("");
    }

    // ---------- Main Reactive State Renderer ----------

    render(state, event) {
      if (!state || !state.started) return;

      const cur = this.engine.getCurrentPlayer();
      const localTurn = cur && this.engine.isPlayerLocallyControlled(cur);

      // Top HUD Turn Pill, Jackpot Pill & Berita Nasional Pill
      const turnPill = $("#turn-pill");
      if (cur && !state.gameOver) {
        turnPill.hidden = false;
        $("#turn-swatch").style.background = cur.color;
        $("#turn-pill-text").textContent = `${cur.emoji} Giliran ${cur.name}`;
        $("#doubles-tag").hidden = !state.rolledDoubles;
      } else {
        turnPill.hidden = true;
      }

      const potPill = $("#pot-pill");
      potPill.hidden = !state.rules.freeParkingPot;
      $("#pot-val").textContent = formatMoney(state.freeParkingPot);

      const newsPill = $("#news-pill");
      if (newsPill) {
        if (state.worldEvent) {
          newsPill.hidden = false;
          $("#news-icon").textContent = state.worldEvent.icon;
          $("#news-badge").textContent = `${state.worldEvent.badge} (${state.worldEvent.roundsLeft}p)`;
          newsPill.title = `${state.worldEvent.title} — ${state.worldEvent.desc}`;
        } else {
          newsPill.hidden = true;
        }
      }

      const btnAutoEnd = $("#btn-auto-end");
      if (btnAutoEnd) btnAutoEnd.classList.toggle("active", !!state.autoEndTurn);

      // Online Emote bar
      $("#emote-bar").hidden = state.rules.mode !== "online";

      // Sidebar Round Badge & Status Text
      $("#round-badge").textContent = `Putaran #${state.roundNumber}`;
      $("#status-text").textContent = state.statusText;

      // Dice readout chips
      const diceReadout = $("#dice-readout");
      diceReadout.hidden = false;
      const dA = $("#die-a");
      const dB = $("#die-b");
      dA.textContent = state.lastDice[0];
      dB.textContent = state.lastDice[1];
      dA.classList.toggle("one", state.lastDice[0] === 1);
      dB.classList.toggle("one", state.lastDice[1] === 1);

      // Speed button state
      $("#btn-speed").textContent = (state.speedMult || 1) + "×";
      $("#btn-speed").classList.toggle("active", state.speedMult === 2);

      // Render Player Roster
      this._renderPlayers(state, cur);

      // Render Action Dock Buttons
      this._renderActionDock(state, cur, localTurn);

      // Render Active Sidebar Intelligence Tab
      this._renderLog(state);
      if (this.activeIntelTab === "matrix") this._renderMonopolyMatrix(state);
      if (this.activeIntelTab === "stats") this._renderWealthChart(state);

      // Auto-open / update Deed Panel on unowned landing
      if (state.phase === "AWAIT_BUY" && state.pendingBuyTile !== null && localTurn) {
        if (this.inspectedTileId !== state.pendingBuyTile || $("#deed-panel").hidden) {
          this.inspectTile(state.pendingBuyTile, true);
        } else {
          this._renderDeedPanel();
        }
      } else {
        if (this.deedAutoOpened && state.phase !== "AWAIT_BUY") {
          this.deedAutoOpened = false;
          this.inspectedTileId = null;
          $("#deed-panel").hidden = true;
          if (this.board) this.board.selectedIndex = -1;
        } else if (this.inspectedTileId !== null && !$("#deed-panel").hidden) {
          this._renderDeedPanel();
        }
      }

      // Sync Card Reveal Modal
      if (state.phase === "CARD_REVEAL" && state.pendingCard) {
        this._renderCardModal(state.pendingCard);
      } else {
        $("#card-modal").hidden = true;
      }

      // Sync Live Auction Modal
      if (state.phase === "AUCTION" && state.auction) {
        this.renderAuctionModal(state.auction);
      } else {
        this.lastAuctionKey = "";
        $("#auction-modal").hidden = true;
      }

      // Auto-open Jail Modal when human turn begins in Jail
      if (state.phase === "AWAIT_JAIL" && localTurn && this.lastPhase !== "AWAIT_JAIL") {
        this.openJailModal();
      } else if (state.phase !== "AWAIT_JAIL") {
        $("#jail-modal").hidden = true;
      }

      // Auto-open Debt Rescue Modal
      if (state.phase === "DEBT_RESCUE" && localTurn) {
        this.openManageModal(true);
      } else if (!$("#manage-modal").hidden) {
        this._renderManageModalBody();
      }

      // Auto-open Incoming Human Trade Review
      if (state.pendingTrade) {
        const target = this.engine.getPlayer(state.pendingTrade.toId);
        if (target && this.engine.isPlayerLocallyControlled(target)) {
          this._renderIncomingTradeModal(state.pendingTrade);
        }
      }

      this.lastPhase = state.phase;
    }

    _renderPlayers(state, cur) {
      const container = $("#player-list");
      const now = Date.now();
      const leaderId = this.board ? this.board.leaderId : -1;

      container.innerHTML = state.players
        .map((p) => {
          const isCur = cur && cur.id === p.id && !state.gameOver;
          const prevCash = this.lastCash[p.id];
          let flashCls = "";
          if (typeof prevCash === "number" && prevCash !== p.cash) {
            const diff = p.cash - prevCash;
            flashCls = diff > 0 ? " flash-up" : " flash-down";
            this.cashDeltas[p.id] = { diff, until: now + 2600 };
          }
          this.lastCash[p.id] = p.cash;

          const dObj = this.cashDeltas[p.id];
          const deltaHtml =
            dObj && dObj.until > now
              ? `<span class="p-delta ${dObj.diff > 0 ? "up" : "down"}">${dObj.diff > 0 ? "+" : ""}${dObj.diff}jt</span>`
              : "";

          const ownedIds = this.engine.getOwnedTileIds(p.id);
          const pipsHtml = ownedIds
            .map((id) => {
              const t = TILES[id];
              const ps = state.properties[id];
              const col = (t.group && GROUPS[t.group]?.color) || "#777";
              const isMono = t.type === "prop" && this.engine.hasMonopoly(p.id, t.group);
              return `<span class="p-pip${ps.mortgaged ? " mort" : ""}${isMono ? " mono" : ""}" style="--gcol:${col}" title="${t.name}"></span>`;
            })
            .join("");

          const statusTag = p.bankrupt
            ? `<span class="p-tag jail">OUT</span>`
            : p.inJail
              ? `<span class="p-tag jail">KPK</span>`
              : p.isBot
                ? `<span class="p-tag">BOT</span>`
                : "";

          const crown = !p.bankrupt && p.id === leaderId && state.turnNumber >= 2 ? "👑 " : "";
          const netW = this.engine.calcNetWorth(p);
          return `
            <button class="p-card${isCur ? " active" : ""}${p.bankrupt ? " bankrupt" : ""}" style="--pc:${p.color}" data-pid="${p.id}" title="Klik untuk lihat portofolio ${this._esc(p.name)}">
              <div class="p-top">
                <span class="p-name">${crown}${p.emoji} ${this._esc(p.name)}</span>
                ${statusTag}
              </div>
              <div class="p-cash-row">
                <span class="p-cash${flashCls}">${formatMoney(p.cash)}</span>
                ${deltaHtml}
              </div>
              <div class="p-meta">
                <span>${ownedIds.length} aset${p.jailCards ? ` · 🪪${p.jailCards}` : ""}</span>
                <span>NW ${Math.round(netW)}jt</span>
              </div>
              <div class="p-pips">${pipsHtml}</div>
            </button>
          `;
        })
        .join("");

      container.querySelectorAll(".p-card").forEach((el) => {
        el.onclick = () => {
          MP.Audio.uiClick();
          this.openPlayerModal(Number(el.dataset.pid));
        };
      });
    }

    _renderActionDock(state, cur, localTurn) {
      const btnRoll = $("#btn-roll");
      const btnBuy = $("#btn-buy");
      const btnSkip = $("#btn-skip");
      const btnEnd = $("#btn-end-turn");
      const btnJail = $("#btn-jail-opts");
      const btnDebt = $("#btn-debt-rescue");
      const btnManage = $("#btn-manage");
      const btnTrade = $("#btn-trade");
      const badge = $("#buildable-badge");

      [btnRoll, btnBuy, btnSkip, btnEnd, btnJail, btnDebt].forEach((b) => (b.hidden = true));

      if (!state.gameOver && localTurn) {
        if (state.phase === "AWAIT_ROLL") {
          btnRoll.hidden = false;
          btnRoll.innerHTML = `🎲 Lempar Dadu <span class="kbd">Space</span>`;
        } else if (state.phase === "AWAIT_JAIL") {
          btnJail.hidden = false;
        } else if (state.phase === "AWAIT_BUY" && state.pendingBuyTile !== null) {
          const t = TILES[state.pendingBuyTile];
          btnBuy.hidden = false;
          btnBuy.disabled = cur.cash < t.price;
          btnBuy.innerHTML = `💰 Beli ${formatMoney(t.price)} <span class="kbd">B</span>`;
          btnSkip.hidden = false;
          btnSkip.innerHTML = `${state.rules.auctions ? "🔨 Lelang" : "⏭️ Lewati"} <span class="kbd">S</span>`;
        } else if (state.phase === "POST_ROLL") {
          if (state.rolledDoubles && !cur.inJail) {
            btnRoll.hidden = false;
            btnRoll.innerHTML = `🎲 Lempar Lagi (Kembar!) <span class="kbd">Space</span>`;
          } else {
            btnEnd.hidden = false;
          }
        } else if (state.phase === "DEBT_RESCUE") {
          btnDebt.hidden = false;
        }
      }

      const actor = this.getActiveLocalActor();
      const canAct = actor && this.canManageNow(actor);
      btnManage.disabled = !actor;
      const aliveOthers = state.players.filter((p) => !p.bankrupt && actor && p.id !== actor.id);
      btnTrade.disabled = !canAct || aliveOthers.length === 0 || state.phase === "DEBT_RESCUE";

      const hasBuildable = canAct && this.engine.hasAnyBuildableTile(actor.id);
      badge.hidden = !hasBuildable;
    }

    _renderLog(state) {
      const topId = state.logs[0]?.id || null;
      if (state.logs.length === this.lastLogCount && topId === this.lastLogTopId) return;
      this.lastLogCount = state.logs.length;
      this.lastLogTopId = topId;

      const filtered = state.logs.filter((e) => {
        if (this.logFilter === "money") return e.category === "income" || e.category === "expense";
        if (this.logFilter === "asset") return e.category === "buy" || e.category === "build" || e.category === "card" || e.category === "jail";
        return true;
      });

      $("#log-count").textContent = `${filtered.length}`;
      $("#event-log").innerHTML = filtered
        .map((entry) => `<div class="log-item cat-${entry.category}">${entry.html}</div>`)
        .join("");
    }

    _renderMonopolyMatrix(state) {
      const wrap = $("#monopoly-matrix");
      if (!wrap || !state) return;

      wrap.innerHTML = Object.keys(GROUPS)
        .map((groupId) => {
          const grp = GROUPS[groupId];
          const ids = getGroupTileIds(groupId);
          const cells = ids
            .map((id) => {
              const t = TILES[id];
              const ps = state.properties[id];
              const owner = ps && ps.ownerId !== null ? this.engine.getPlayer(ps.ownerId) : null;
              const bMark = ps && ps.houses >= 5 ? "🏙️" : ps && ps.houses > 0 ? `🏠${ps.houses}` : "";
              const style = owner ? `style="background:${owner.color}"` : "";
              const lbl = owner ? `${owner.emoji}${bMark}` : t.short;
              return `<button type="button" class="matrix-cell${owner ? " owned" : ""}${ps?.mortgaged ? " mort" : ""}" ${style} data-mtid="${id}" title="${this._esc(t.name)} — ${owner ? owner.name : "Tersedia"}">${lbl}</button>`;
            })
            .join("");

          return `<div class="matrix-row">
            <div class="matrix-grp" title="${grp.name}">
              <span class="asset-swatch" style="background:${grp.color}"></span>
              <span>${grp.name}</span>
            </div>
            <div class="matrix-tiles">${cells}</div>
          </div>`;
        })
        .join("");

      wrap.querySelectorAll("[data-mtid]").forEach((btn) => {
        btn.onclick = () => {
          MP.Audio.uiClick();
          const tid = Number(btn.dataset.mtid);
          this.inspectTile(tid, false);
          if (this.board) this.board.focusTile(tid, 1300);
        };
      });
    }

    _renderWealthChart(state) {
      const wrap = $("#wealth-chart-wrap");
      if (!wrap || !state || !state.players.length) return;

      const hist = state.wealthHistory && state.wealthHistory.length
        ? state.wealthHistory.slice()
        : [{ round: state.roundNumber, values: {} }];

      // Append live current snapshot as final point
      const liveVals = {};
      state.players.forEach((p) => {
        liveVals[p.id] = p.bankrupt ? 0 : this.engine.calcNetWorth(p);
      });
      if (hist.length === 1) {
        hist.push({ round: state.roundNumber + 0.1, values: liveVals });
      } else {
        hist[hist.length - 1] = { round: state.roundNumber, values: liveVals };
      }

      let maxV = 2000;
      hist.forEach((pt) => {
        Object.values(pt.values).forEach((v) => {
          if (v > maxV) maxV = v;
        });
      });
      maxV = Math.ceil(maxV / 500) * 500;

      const W = 310;
      const H = 118;
      const pad = 12;

      const gridLines = [0.25, 0.5, 0.75]
        .map((f) => {
          const y = pad + (H - pad * 2) * f;
          return `<line x1="${pad}" y1="${y}" x2="${W - pad}" y2="${y}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 3"/>`;
        })
        .join("");

      const paths = state.players
        .map((p) => {
          const pts = hist
            .map((pt, idx) => {
              const x = pad + (idx / Math.max(1, hist.length - 1)) * (W - pad * 2);
              const val = pt.values[p.id] ?? 0;
              const y = H - pad - (Math.max(0, val) / maxV) * (H - pad * 2);
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(" ");
          return `<polyline fill="none" stroke="${p.color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/>`;
        })
        .join("");

      const legend = state.players
        .slice()
        .sort((a, b) => this.engine.calcNetWorth(b) - this.engine.calcNetWorth(a))
        .map((p) => {
          const nw = this.engine.calcNetWorth(p);
          return `<span class="chart-leg-item"><span class="chart-leg-dot" style="background:${p.color}"></span>${p.emoji} ${this._esc(p.name)}: <b style="font-family:var(--font-mono)">${formatMoney(nw)}</b></span>`;
        })
        .join("");

      wrap.innerHTML = `
        <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:800;color:var(--text-muted);">
          <span>GRAFIK NET WORTH</span>
          <span>Puncak Skala ${formatMoney(maxV)}</span>
        </div>
        <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${gridLines}${paths}</svg>
        <div class="chart-legend">${legend}</div>
      `;
    }

    // ---------- Slide-in Title Deed Card ----------

    _renderDeedPanel() {
      const panel = $("#deed-panel");
      const id = this.inspectedTileId;
      if (id === null || id < 0 || id >= TILES.length) {
        panel.hidden = true;
        return;
      }

      const st = this.engine.state;
      const t = TILES[id];
      const ps = st.properties[id];
      const grp = t.group ? GROUPS[t.group] : null;
      const owner = ps && ps.ownerId !== null ? this.engine.getPlayer(ps.ownerId) : null;

      panel.hidden = false;
      const header = $("#deed-header");
      header.style.background = grp ? grp.color : t.type === "tax" ? "#9c1d28" : "#22394a";

      $("#deed-kicker").textContent =
        t.type === "prop"
          ? `Sertifikat · Set ${grp.name}`
          : t.type === "rail"
            ? "Sertifikat Transportasi"
            : t.type === "util"
              ? "Sertifikat Utilitas"
              : "Petak Khusus Nusantara";
      $("#deed-title").textContent = `${t.icon} ${t.name}`;

      let html = `<p class="deed-flavor">“${this._esc(t.flavor)}”</p>`;

      if (t.type === "prop" || t.type === "rail" || t.type === "util") {
        const ownerBadge = owner
          ? `<span style="color:${owner.color}">${owner.emoji} ${this._esc(owner.name)}</span>`
          : `<span style="color:var(--jade)">Tersedia Dijual</span>`;
        const statusLabel = ps.mortgaged
          ? "DIGADAI"
          : owner && t.type === "prop"
            ? ps.houses >= 5
              ? "🏙️ Menara Sultan"
              : ps.houses > 0
                ? `🏠 ${ps.houses} Ruko`
                : this.engine.hasMonopoly(owner.id, t.group)
                  ? "👑 Monopoli (2×)"
                  : "Sewa Dasar"
            : formatMoney(t.price);

        html += `<div class="deed-owner-bar"><span>Pemilik: ${ownerBadge}</span><span>${statusLabel}</span></div>`;

        if (t.type === "prop") {
          const curTier = owner && !ps.mortgaged ? ps.houses : -1;
          const isMonoBase = owner && !ps.mortgaged && ps.houses === 0 && this.engine.hasMonopoly(owner.id, t.group);
          const houseCostNow = this.engine.getHouseCost(t.group);
          html += `<table class="deed-rents">
            <tr class="${curTier === 0 && !isMonoBase ? "active-tier" : ""}"><td>Sewa Dasar</td><td>${formatMoney(t.rents[0])}</td></tr>
            <tr class="${isMonoBase ? "active-tier" : ""}"><td>Sewa Monopoli (1 Set)</td><td>${formatMoney(t.rents[0] * 2)}</td></tr>
            <tr class="${curTier === 1 ? "active-tier" : ""}"><td>1 Ruko 🏠</td><td>${formatMoney(t.rents[1])}</td></tr>
            <tr class="${curTier === 2 ? "active-tier" : ""}"><td>2 Ruko 🏠🏠</td><td>${formatMoney(t.rents[2])}</td></tr>
            <tr class="${curTier === 3 ? "active-tier" : ""}"><td>3 Ruko 🏠🏠🏠</td><td>${formatMoney(t.rents[3])}</td></tr>
            <tr class="${curTier === 4 ? "active-tier" : ""}"><td>4 Ruko</td><td>${formatMoney(t.rents[4])}</td></tr>
            <tr class="${curTier === 5 ? "active-tier" : ""}"><td>Menara Sultan 🏙️</td><td>${formatMoney(t.rents[5])}</td></tr>
          </table>`;
          html += `<div class="deed-meta-row"><span>Biaya Ruko: ${formatMoney(houseCostNow)}${houseCostNow < grp.houseCost ? " 🔥" : ""}</span><span>Gadai: ${formatMoney(t.mortgage)}</span></div>`;
        } else if (t.type === "rail") {
          const ownedCnt = owner && !ps.mortgaged ? this.engine.countOwnedInGroup(owner.id, "rail") : 0;
          html += `<table class="deed-rents">
            <tr class="${ownedCnt === 1 ? "active-tier" : ""}"><td>1 Transportasi</td><td>Rp25 jt</td></tr>
            <tr class="${ownedCnt === 2 ? "active-tier" : ""}"><td>2 Transportasi</td><td>Rp50 jt</td></tr>
            <tr class="${ownedCnt === 3 ? "active-tier" : ""}"><td>3 Transportasi</td><td>Rp100 jt</td></tr>
            <tr class="${ownedCnt === 4 ? "active-tier" : ""}"><td>4 Transportasi</td><td>Rp200 jt</td></tr>
          </table>`;
          html += `<div class="deed-meta-row"><span>Harga: ${formatMoney(t.price)}</span><span>Gadai: ${formatMoney(t.mortgage)}</span></div>`;
        } else if (t.type === "util") {
          const ownedCnt = owner && !ps.mortgaged ? this.engine.countOwnedInGroup(owner.id, "util") : 0;
          html += `<table class="deed-rents">
            <tr class="${ownedCnt === 1 ? "active-tier" : ""}"><td>1 Utilitas</td><td>4× total dadu</td></tr>
            <tr class="${ownedCnt === 2 ? "active-tier" : ""}"><td>2 Utilitas (Lengkap)</td><td>10× total dadu</td></tr>
          </table>`;
          html += `<div class="deed-meta-row"><span>Harga: ${formatMoney(t.price)}</span><span>Gadai: ${formatMoney(t.mortgage)}</span></div>`;
        }

        // Contextual Quick Actions inside Deed Card
        const cur = this.engine.getCurrentPlayer();
        const isLocalCur = cur && this.engine.isPlayerLocallyControlled(cur);

        if (st.phase === "AWAIT_BUY" && st.pendingBuyTile === id && isLocalCur) {
          const groupCount = t.group ? this.engine.countOwnedInGroup(cur.id, t.group) : 0;
          const setTotal = grp ? grp.size : 0;
          if (groupCount > 0 && setTotal > 0) {
            html += `<div style="font-size:12px;font-weight:700;color:var(--gold);">✨ Kamu sudah punya ${groupCount}/${setTotal} di set ${grp.name}!</div>`;
          }
          html += `<div class="deed-actions">
            <button id="deed-buy-btn" class="btn btn-jade btn-sm" ${cur.cash < t.price ? "disabled" : ""}>💰 Beli ${formatMoney(t.price)}</button>
            <button id="deed-skip-btn" class="btn btn-ghost btn-sm">${st.rules.auctions ? "🔨 Lelang" : "Lewati"}</button>
          </div>`;
        } else if (owner && this.canManageNow(owner)) {
          const bCheck = this.engine.canBuildOn(owner.id, id);
          const sCheck = this.engine.canSellBuildingOn(owner.id, id);
          const mCheck = this.engine.canMortgage(owner.id, id);
          const uCheck = this.engine.canUnmortgage(owner.id, id);
          const btns = [];
          if (bCheck.ok) {
            btns.push(
              `<button class="btn btn-jade btn-sm" data-deed-act="build">+ Ruko (${formatMoney(bCheck.cost)} → Sewa ${formatMoney(bCheck.nextRent)})</button>`
            );
          }
          if (sCheck.ok) btns.push(`<button class="btn btn-ghost btn-sm" data-deed-act="sell">- Jual (+${formatMoney(sCheck.refund)})</button>`);
          if (uCheck.ok) btns.push(`<button class="btn btn-gold btn-sm" data-deed-act="unmortgage">Tebus (${formatMoney(uCheck.cost)})</button>`);
          else if (mCheck.ok) btns.push(`<button class="btn btn-ghost btn-sm" data-deed-act="mortgage">Gadai (+${formatMoney(mCheck.value)})</button>`);

          if (btns.length) {
            html += `<div class="deed-actions">${btns.join("")}</div>`;
          }
        } else if (owner && cur && owner.id !== cur.id && this.canManageNow(cur) && !this.engine._groupHasBuildings(id) && st.phase !== "DEBT_RESCUE") {
          html += `<div class="deed-actions">
            <button id="deed-trade-btn" class="btn btn-gold btn-sm">🤝 Tawar Aset Ini dari ${this._esc(owner.name)}</button>
          </div>`;
        }
      } else if (t.type === "free" && st.rules.freeParkingPot) {
        html += `<div class="deed-owner-bar"><span>Pot Saat Ini</span><span style="color:var(--gold)">${formatMoney(st.freeParkingPot)}</span></div>`;
      } else if (t.type === "tax") {
        html += `<div class="deed-owner-bar"><span>Tarif Pajak</span><span style="color:var(--crimson)">${formatMoney(this.engine.getTaxAmount(t.price))}</span></div>`;
      }

      const body = $("#deed-body");
      body.innerHTML = html;

      const buyBtn = $("#deed-buy-btn");
      if (buyBtn) buyBtn.onclick = () => this.dispatch("buy");
      const skipBtn = $("#deed-skip-btn");
      if (skipBtn) skipBtn.onclick = () => this.dispatch("skip");
      const tradeBtn = $("#deed-trade-btn");
      if (tradeBtn && owner) {
        tradeBtn.onclick = () => {
          MP.Audio.uiClick();
          this.openTradeModal({ toId: owner.id, wantTiles: [id] });
        };
      }

      body.querySelectorAll("[data-deed-act]").forEach((btn) => {
        btn.onclick = () => {
          this.dispatch(btn.dataset.deedAct, { tileId: id, playerId: owner.id });
        };
      });
    }

    // ---------- Card Reveal Modal ----------

    _renderCardModal(pending) {
      const modal = $("#card-modal");
      const box = $("#drawn-card-box");
      const isChest = pending.deck === "chest";
      const player = this.engine.getPlayer(pending.playerId);
      const isLocal = player && this.engine.isPlayerLocallyControlled(player);

      box.className = `drawn-card ${isChest ? "deck-chest" : "deck-chance"}`;
      $("#card-deck-label").textContent = isChest ? "DANA RAKYAT" : "KARTU NASIB";
      $("#card-icon").textContent = isChest ? "📜" : "🃏";
      $("#card-title").textContent = pending.card.title;
      $("#card-text").textContent = pending.card.text;
      $("#card-tag").textContent = pending.card.tag || "Efek Khusus";

      const ackBtn = $("#btn-card-ack");
      ackBtn.hidden = !isLocal;
      modal.hidden = false;
    }

    // ---------- Jail Choice Modal ----------

    openJailModal() {
      const cur = this.engine.getCurrentPlayer();
      if (!cur || !cur.inJail || this.engine.state.phase !== "AWAIT_JAIL") return;
      if (!this.engine.isPlayerLocallyControlled(cur)) return;

      const bail = this.engine.getTaxAmount(50);
      const body = $("#jail-body");
      body.innerHTML = `
        <p style="margin:0;color:var(--text-soft);">
          <b>${cur.emoji} ${this._esc(cur.name)}</b> sedang diperiksa di Gedung KPK (percobaan ke-<b>${cur.jailTurns + 1} dari 3</b>). Pilih cara keluar:
        </p>
        <button id="jail-roll-btn" class="btn btn-gold">🎲 Coba Lempar Dadu Kembar (Gratis)</button>
        <button id="jail-pay-btn" class="btn btn-crimson" ${cur.cash < bail ? "disabled" : ""}>💼 Bayar Uang Jaminan ${formatMoney(bail)}${bail > 50 ? " (Operasi KPK)" : ""}</button>
        ${
          cur.jailCards > 0
            ? `<button id="jail-card-btn" class="btn btn-jade">🪪 Pakai Kartu Orang Dalam (${cur.jailCards})</button>`
            : ""
        }
      `;

      $("#jail-roll-btn").onclick = () => {
        $("#jail-modal").hidden = true;
        this.dispatch("roll");
      };
      $("#jail-pay-btn").onclick = () => {
        $("#jail-modal").hidden = true;
        this.dispatch("jailPay");
      };
      const cardBtn = $("#jail-card-btn");
      if (cardBtn) {
        cardBtn.onclick = () => {
          $("#jail-modal").hidden = true;
          this.dispatch("jailCard");
        };
      }

      $("#jail-modal").hidden = false;
    }

    // ---------- Asset Manager & Debt Rescue Modal ----------

    openManageModal(isDebtRescue) {
      this._manageDebtMode = !!isDebtRescue;
      this._renderManageModalBody();
      $("#manage-modal").hidden = false;
    }

    _renderManageModalBody() {
      const st = this.engine.state;
      const isDebt = st.phase === "DEBT_RESCUE" && st.pendingDebt;
      const actor = isDebt ? this.engine.getPlayer(st.pendingDebt.playerId) : this.getActiveLocalActor();
      if (!actor) return;

      const canAct = this.canManageNow(actor);
      const discountOn = st.worldEvent && st.worldEvent.id === "diskon_bangun";
      $("#manage-title").textContent = isDebt
        ? `⚠️ Awas Bangkrut — Cairkan Aset (${actor.name})`
        : `🏗️ Kelola Aset · ${actor.emoji} ${actor.name}`;
      $("#btn-manage-close").hidden = !!isDebt;

      const body = $("#manage-body");
      const foot = $("#manage-foot");
      let html = "";

      if (isDebt) {
        const needed = Math.max(0, -actor.cash);
        html += `<div class="debt-alert">
          <span>${needed > 0 ? `Kas minus! Cairkan minimal ${formatMoney(needed)} lagi.` : "✅ Kas sudah aman! Klik Lanjutkan di bawah."}</span>
          <span style="font-family:var(--font-mono)">Kas: ${formatMoney(actor.cash)}</span>
        </div>`;
      } else {
        html += `<div class="deed-owner-bar">
          <span>Kas Tersedia: <strong style="color:var(--gold);font-family:var(--font-mono)">${formatMoney(actor.cash)}</strong></span>
          <span>${discountOn ? "🔥 Subsidi Bangun -30%" : canAct ? "Mode Kelola Aktif" : "Mode Lihat (Tunggu giliranmu)"}</span>
        </div>`;
      }

      const ownedIds = this.engine.getOwnedTileIds(actor.id);
      if (!ownedIds.length) {
        html += `<p style="text-align:center;color:var(--text-muted);padding:18px 0;">Belum memiliki properti. Lempar dadu dan borong aset Nusantara!</p>`;
      } else {
        // Group owned tiles by color group
        const byGroup = {};
        ownedIds.forEach((id) => {
          const g = TILES[id].group || "other";
          (byGroup[g] = byGroup[g] || []).push(id);
        });

        for (const groupId of Object.keys(GROUPS)) {
          const ids = byGroup[groupId];
          if (!ids || !ids.length) continue;
          const grp = GROUPS[groupId];
          const isMono = groupId !== "rail" && groupId !== "util" && this.engine.hasMonopoly(actor.id, groupId);
          const curBuildCost = this.engine.getHouseCost(groupId);

          html += `<div class="asset-group-title">
            <span class="asset-swatch" style="background:${grp.color}"></span>
            <span>${grp.name} (${ids.length}/${grp.size})</span>
            ${isMono ? `<span style="color:var(--gold)">👑 MONOPOLI · Ruko ${formatMoney(curBuildCost)}${discountOn ? " 🔥" : ""}</span>` : ""}
          </div>`;

          ids.forEach((id) => {
            const t = TILES[id];
            const ps = st.properties[id];
            const bCheck = this.engine.canBuildOn(actor.id, id);
            const sCheck = this.engine.canSellBuildingOn(actor.id, id);
            const mCheck = this.engine.canMortgage(actor.id, id);
            const uCheck = this.engine.canUnmortgage(actor.id, id);

            const bStr = ps.mortgaged
              ? "DIGADAI"
              : ps.houses >= 5
                ? "🏙️ Menara Sultan"
                : ps.houses > 0
                  ? `${"🏠".repeat(ps.houses)} · Sewa ${formatMoney(this.engine.calcRent(id))}`
                  : `Sewa ${formatMoney(this.engine.calcRent(id))}`;

            const buildTip = bCheck.ok
              ? `Bangun ${ps.houses === 4 ? "Menara Sultan" : "Ruko"} (${formatMoney(bCheck.cost)} → Sewa ${formatMoney(bCheck.nextRent)})`
              : bCheck.reason;

            html += `<div class="asset-row${ps.mortgaged ? " mortgaged" : ""}">
              <div class="asset-info">
                <div class="asset-name">${t.icon} ${this._esc(t.name)}</div>
                <div class="asset-sub">${bStr} · Gadai ${formatMoney(t.mortgage)}</div>
              </div>
              <div class="asset-btns">
                ${
                  t.type === "prop"
                    ? `<button class="mini-btn jade" data-mact="build" data-tid="${id}" ${!canAct || !bCheck.ok ? "disabled" : ""} title="${this._esc(buildTip)}">${ps.houses === 4 ? "+Menara" : "+Ruko"}</button>
                       <button class="mini-btn" data-mact="sell" data-tid="${id}" ${!canAct || !sCheck.ok ? "disabled" : ""} title="${this._esc(sCheck.reason || `Jual (+${formatMoney(sCheck.refund)})`)}">-Jual</button>`
                    : ""
                }
                ${
                  ps.mortgaged
                    ? `<button class="mini-btn jade" data-mact="unmortgage" data-tid="${id}" ${!canAct || !uCheck.ok ? "disabled" : ""} title="${this._esc(uCheck.reason || `Tebus (${formatMoney(uCheck.cost)})`)}">Tebus</button>`
                    : `<button class="mini-btn" data-mact="mortgage" data-tid="${id}" ${!canAct || !mCheck.ok ? "disabled" : ""} title="${this._esc(mCheck.reason || `Gadai (+${formatMoney(mCheck.value)})`)}">Gadai</button>`
                }
              </div>
            </div>`;
          });
        }
      }

      body.innerHTML = html;
      body.querySelectorAll("[data-mact]").forEach((btn) => {
        btn.onclick = () => {
          this.dispatch(btn.dataset.mact, { tileId: Number(btn.dataset.tid), playerId: actor.id });
        };
      });

      if (isDebt) {
        foot.innerHTML = `
          <button id="btn-debt-surrender" class="btn btn-crimson btn-sm">Menyerah Bangkrut</button>
          <button id="btn-debt-done" class="btn btn-jade" ${actor.cash < 0 ? "disabled" : ""}>✅ Hutang Lunas &amp; Lanjut</button>
        `;
        $("#btn-debt-done").onclick = () => {
          $("#manage-modal").hidden = true;
          this.dispatch("debtResolve");
        };
        $("#btn-debt-surrender").onclick = () => {
          $("#manage-modal").hidden = true;
          this.dispatch("surrender");
        };
      } else {
        foot.innerHTML = `<button id="btn-manage-ok" class="btn btn-gold btn-sm" style="flex:0 0 auto;padding:9px 20px;">Selesai</button>`;
        $("#btn-manage-ok").onclick = () => ($("#manage-modal").hidden = true);
      }
    }

    // ---------- Live Auction Modal ----------

    renderAuctionModal(auc) {
      const modal = $("#auction-modal");
      const t = TILES[auc.tileId];
      const grp = t.group ? GROUPS[t.group] : null;
      const leader = auc.highestBidderId !== null ? this.engine.getPlayer(auc.highestBidderId) : null;
      const minNext = auc.highestBidderId === null ? 10 : auc.currentBid + 10;

      const pct = Math.max(0, Math.min(100, (auc.secondsLeft / 9) * 100));
      $("#auction-timer-text").textContent = `${Math.ceil(auc.secondsLeft)} dtk`;

      const stateKey = `${auc.tileId}|${auc.currentBid}|${auc.highestBidderId}|${auc.activeIds.join(",")}|${auc.passedIds.join(",")}`;
      if (!modal.hidden && this.lastAuctionKey === stateKey) {
        const fill = modal.querySelector(".auction-timer-fill");
        if (fill) fill.style.width = `${pct}%`;
        return;
      }
      this.lastAuctionKey = stateKey;

      $("#auction-title").textContent = `🔨 Lelang: ${t.icon} ${t.name}`;

      const chips = this.engine.state.players
        .filter((p) => !p.bankrupt)
        .map((p) => {
          const isLeader = leader && leader.id === p.id;
          const passed = auc.passedIds.includes(p.id);
          return `<span class="bidder-chip${isLeader ? " leader" : ""}${passed ? " passed" : ""}">${p.emoji} ${this._esc(p.name)}${isLeader ? " ★" : ""}</span>`;
        })
        .join("");

      $("#auction-body").innerHTML = `
        <div class="auction-banner" style="border-left:5px solid ${grp ? grp.color : "var(--gold)"}">
          <div>
            <div style="font-size:11.5px;color:var(--text-muted);font-weight:700;">HARGA PASAR ${formatMoney(t.price)}</div>
            <div style="font-size:13px;font-weight:700;margin-top:2px;">
              ${leader ? `Tertinggi: <span style="color:${leader.color}">${leader.emoji} ${this._esc(leader.name)}</span>` : "Belum ada penawar"}
            </div>
          </div>
          <div class="auction-bid-val">${auc.currentBid > 0 ? formatMoney(auc.currentBid) : "Rp0"}</div>
        </div>
        <div class="auction-timer-bar"><div class="auction-timer-fill" style="width:${pct}%"></div></div>
        <div class="bidder-chips">${chips}</div>
      `;

      // Bid controls for all locally controlled active bidders
      const localActiveBidders = auc.activeIds
        .map((id) => this.engine.getPlayer(id))
        .filter((p) => p && this.engine.isPlayerLocallyControlled(p));

      const foot = $("#auction-foot");
      if (!localActiveBidders.length) {
        foot.innerHTML = `<div style="width:100%;text-align:center;font-size:12.5px;color:var(--text-muted);padding:4px 0;">Menunggu penawar lain menyelesaikan lelang…</div>`;
      } else {
        foot.innerHTML = localActiveBidders
          .map((p) => {
            const isLeader = leader && leader.id === p.id;
            return `<div style="width:100%;display:flex;flex-direction:column;gap:6px;">
              ${localActiveBidders.length > 1 ? `<div style="font-size:11.5px;font-weight:800;color:${p.color}">${p.emoji} ${this._esc(p.name)} (${formatMoney(p.cash)})</div>` : ""}
              <div style="display:flex;gap:6px;">
                <button class="btn btn-gold btn-sm" data-abid="${p.id}" data-amt="${minNext}" ${isLeader || p.cash < minNext ? "disabled" : ""}>${auc.highestBidderId === null ? "Tawar Rp10 jt" : "+Rp10 jt"}</button>
                <button class="btn btn-gold btn-sm" data-abid="${p.id}" data-amt="${minNext + 15}" ${isLeader || p.cash < minNext + 15 ? "disabled" : ""}>+Rp25 jt</button>
                <button class="btn btn-gold btn-sm" data-abid="${p.id}" data-amt="${minNext + 40}" ${isLeader || p.cash < minNext + 40 ? "disabled" : ""}>+Rp50 jt</button>
                <button class="btn btn-ghost btn-sm" data-apass="${p.id}" ${isLeader ? "disabled" : ""}>Mundur</button>
              </div>
            </div>`;
          })
          .join("");

        foot.querySelectorAll("[data-abid]").forEach((btn) => {
          btn.onclick = () =>
            this.dispatch("auctionBid", {
              playerId: Number(btn.dataset.abid),
              amount: Number(btn.dataset.amt)
            });
        });
        foot.querySelectorAll("[data-apass]").forEach((btn) => {
          btn.onclick = () => this.dispatch("auctionPass", { playerId: Number(btn.dataset.apass) });
        });
      }

      modal.hidden = false;
    }

    // ---------- Trade / Tukar Guling Modal ----------

    _cancelTradeModal() {
      const pt = this.engine.state.pendingTrade;
      if (pt && this.engine.isPlayerLocallyControlled(this.engine.getPlayer(pt.toId))) {
        return;
      }
      const shouldResume = !!(this.tradeDraft && this.tradeDraft.resumeBotAfter);
      this.tradeDraft = null;
      $("#trade-modal").hidden = true;
      if (shouldResume) {
        this.engine.addLog("🤝 Negosiasi balik dibatalkan.", "info");
        this.engine._botPostRoll(true);
      }
    }

    openTradeModal(prefill) {
      const isCounter = !!(prefill && prefill.isCounterOffer);
      const from =
        prefill && typeof prefill.fromId === "number"
          ? this.engine.getPlayer(prefill.fromId)
          : this.getActiveLocalActor();
      if (!from || from.bankrupt) return;
      if (!isCounter && !this.canManageNow(from)) return;

      const partners = this.engine.state.players.filter((p) => !p.bankrupt && p.id !== from.id);
      if (!partners.length) return;

      const targetPartner =
        prefill && typeof prefill.toId === "number" && partners.some((p) => p.id === prefill.toId)
          ? prefill.toId
          : partners[0].id;

      this.tradeDraft = {
        fromId: from.id,
        toId: targetPartner,
        giveTiles: new Set(prefill?.giveTiles || []),
        wantTiles: new Set(prefill?.wantTiles || []),
        giveCash: Math.max(0, Math.min(from.cash, prefill?.giveCash || 0)),
        wantCash: Math.max(0, prefill?.wantCash || 0),
        giveJailCards: prefill?.giveJailCards ? 1 : 0,
        wantJailCards: prefill?.wantJailCards ? 1 : 0,
        resumeBotAfter: !!prefill?.resumeBotAfter,
        isCounterOffer: isCounter
      };

      const partnerObj = this.engine.getPlayer(targetPartner);
      if (partnerObj) {
        this.tradeDraft.wantCash = Math.min(partnerObj.cash, this.tradeDraft.wantCash);
      }

      this._renderTradeBuilder();
      $("#trade-modal").hidden = false;
    }

    _updateFairnessMeter() {
      const d = this.tradeDraft;
      if (!d) return;
      const lbl = $("#trade-fairness-label");
      const vals = $("#trade-fairness-vals");
      const leftBar = $("#trade-fairness-left");
      const rightBar = $("#trade-fairness-right");
      if (!lbl || !vals || !leftBar || !rightBar) return;

      const offer = {
        fromId: d.fromId,
        toId: d.toId,
        giveTiles: [...d.giveTiles],
        wantTiles: [...d.wantTiles],
        giveCash: d.giveCash,
        wantCash: d.wantCash,
        giveJailCards: d.giveJailCards,
        wantJailCards: d.wantJailCards
      };
      const { giveVal, wantVal } = MP.AI.estimateOfferValues(this.engine, offer);
      const total = giveVal + wantVal;
      const leftPct = total > 0 ? Math.max(8, Math.min(92, Math.round((giveVal / total) * 100))) : 50;

      let verdict = "Pilih aset atau kas untuk mulai menawar";
      let tone = "var(--text-muted)";
      if (total > 0) {
        if (giveVal >= wantVal * 1.12) {
          verdict = "🔥 Sangat Menarik bagi Lawan (Peluang Tinggi)";
          tone = "var(--jade)";
        } else if (giveVal >= wantVal * 0.94) {
          verdict = "⚖️ Tawaran Seimbang & Adil";
          tone = "var(--gold)";
        } else if (giveVal >= wantVal * 0.76) {
          verdict = "🤔 Agak Tipis — Tambah Sedikit Kas";
          tone = "var(--amber)";
        } else {
          verdict = "⚠️ Berat Sebelah — Kemungkinan Besar Ditolak";
          tone = "#f0696f";
        }
      }

      lbl.textContent = verdict;
      lbl.style.color = tone;
      vals.textContent = `Kamu ${formatMoney(giveVal)} ⇄ Lawan ${formatMoney(wantVal)}`;
      leftBar.style.width = `${leftPct}%`;
      rightBar.style.width = `${100 - leftPct}%`;
    }

    _renderTradeBuilder() {
      const d = this.tradeDraft;
      const from = this.engine.getPlayer(d.fromId);
      const partners = this.engine.state.players.filter((p) => !p.bankrupt && p.id !== from.id);
      const to = this.engine.getPlayer(d.toId) || partners[0];
      d.toId = to.id;

      $("#trade-title").textContent = d.isCounterOffer
        ? `🔄 Nego Balik dengan ${to.name}`
        : "🤝 Tukar Guling Aset";
      $("#btn-trade-close").hidden = false;

      const renderProps = (player, selectedSet, sideKey) => {
        const ids = this.engine.getOwnedTileIds(player.id);
        if (!ids.length) return `<div style="font-size:12px;color:var(--text-muted);padding:8px 0;">Belum punya properti.</div>`;
        return ids
          .map((id) => {
            const t = TILES[id];
            const grp = t.group ? GROUPS[t.group] : null;
            const hasB = this.engine._groupHasBuildings(id);
            const sel = selectedSet.has(id);
            return `<div class="trade-prop-item${sel ? " selected" : ""}${hasB ? " disabled" : ""}" data-tside="${sideKey}" data-tid="${id}" title="${hasB ? "Jual bangunan di set warna ini dulu" : t.name}">
              <span class="asset-swatch" style="background:${grp ? grp.color : "#666"}"></span>
              <span style="flex:1">${t.icon} ${this._esc(t.short)}</span>
              <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted)">${formatMoney(t.price)}</span>
            </div>`;
          })
          .join("");
      };

      const partnerOpts = partners
        .map((p) => `<option value="${p.id}" ${p.id === to.id ? "selected" : ""}>${p.emoji} ${this._esc(p.name)} (${formatMoney(p.cash)})</option>`)
        .join("");

      $("#trade-body").innerHTML = `
        <div class="field-group">
          <label class="field-label" for="trade-partner-sel">${d.isCounterOffer ? "Lawan Negosiasi (Nego Balik)" : "Pilih Lawan Negosiasi"}</label>
          <select id="trade-partner-sel" class="select" ${d.isCounterOffer ? "disabled" : ""}>${partnerOpts}</select>
        </div>

        <div class="fairness-box">
          <div class="fairness-head">
            <span id="trade-fairness-label">Menghitung neraca nilai…</span>
            <span id="trade-fairness-vals" style="font-family:var(--font-mono);color:var(--text-muted);"></span>
          </div>
          <div class="fairness-bar">
            <div id="trade-fairness-left" class="fairness-left" style="width:50%"></div>
            <div id="trade-fairness-right" class="fairness-right" style="width:50%"></div>
          </div>
        </div>

        <div class="trade-cols">
          <div class="trade-col">
            <h4><span>${from.emoji} Tawaran Kamu</span><span style="color:var(--gold);font-family:var(--font-mono)">${formatMoney(from.cash)}</span></h4>
            <div class="trade-prop-list">${renderProps(from, d.giveTiles, "give")}</div>
            <div class="field-group">
              <label class="field-label">Tambah Uang Tunai (jt)</label>
              <input id="trade-give-cash" class="input" type="number" min="0" max="${Math.max(0, from.cash)}" step="10" value="${d.giveCash}">
              <div class="quick-cash-row">
                <button type="button" class="quick-cash-chip" data-qside="give" data-qdelta="50">+50</button>
                <button type="button" class="quick-cash-chip" data-qside="give" data-qdelta="100">+100</button>
                <button type="button" class="quick-cash-chip" data-qside="give" data-qdelta="250">+250</button>
                <button type="button" class="quick-cash-chip" data-qside="give" data-qdelta="0">Reset</button>
              </div>
            </div>
            ${
              from.jailCards > 0
                ? `<label class="rule-check"><input id="trade-give-jail" type="checkbox" ${d.giveJailCards ? "checked" : ""}> 🪪 Sertakan Kartu Bebas KPK</label>`
                : ""
            }
          </div>
          <div class="trade-col">
            <h4><span>${to.emoji} Minta dari ${this._esc(to.name)}</span><span style="color:var(--gold);font-family:var(--font-mono)">${formatMoney(to.cash)}</span></h4>
            <div class="trade-prop-list">${renderProps(to, d.wantTiles, "want")}</div>
            <div class="field-group">
              <label class="field-label">Minta Uang Tunai (jt)</label>
              <input id="trade-want-cash" class="input" type="number" min="0" max="${Math.max(0, to.cash)}" step="10" value="${d.wantCash}">
              <div class="quick-cash-row">
                <button type="button" class="quick-cash-chip" data-qside="want" data-qdelta="50">+50</button>
                <button type="button" class="quick-cash-chip" data-qside="want" data-qdelta="100">+100</button>
                <button type="button" class="quick-cash-chip" data-qside="want" data-qdelta="250">+250</button>
                <button type="button" class="quick-cash-chip" data-qside="want" data-qdelta="0">Reset</button>
              </div>
            </div>
            ${
              to.jailCards > 0
                ? `<label class="rule-check"><input id="trade-want-jail" type="checkbox" ${d.wantJailCards ? "checked" : ""}> 🪪 Minta Kartu Bebas KPK</label>`
                : ""
            }
          </div>
        </div>
      `;

      $("#trade-partner-sel").onchange = (e) => {
        d.toId = Number(e.target.value);
        d.wantTiles.clear();
        d.wantCash = 0;
        d.wantJailCards = 0;
        this._renderTradeBuilder();
      };

      $("#trade-body").querySelectorAll("[data-tside]").forEach((el) => {
        if (el.classList.contains("disabled")) return;
        el.onclick = () => {
          MP.Audio.uiClick();
          const tid = Number(el.dataset.tid);
          const set = el.dataset.tside === "give" ? d.giveTiles : d.wantTiles;
          if (set.has(tid)) set.delete(tid);
          else set.add(tid);
          this._renderTradeBuilder();
        };
      });

      $("#trade-body").querySelectorAll("[data-qside]").forEach((btn) => {
        btn.onclick = () => {
          MP.Audio.uiClick();
          const side = btn.dataset.qside;
          const delta = Number(btn.dataset.qdelta);
          if (side === "give") {
            d.giveCash = delta === 0 ? 0 : Math.min(Math.max(0, from.cash), d.giveCash + delta);
            $("#trade-give-cash").value = d.giveCash;
          } else {
            d.wantCash = delta === 0 ? 0 : Math.min(Math.max(0, to.cash), d.wantCash + delta);
            $("#trade-want-cash").value = d.wantCash;
          }
          this._updateFairnessMeter();
        };
      });

      $("#trade-give-cash").oninput = (e) => {
        d.giveCash = Math.max(0, Math.min(from.cash, parseInt(e.target.value, 10) || 0));
        this._updateFairnessMeter();
      };
      $("#trade-want-cash").oninput = (e) => {
        d.wantCash = Math.max(0, Math.min(to.cash, parseInt(e.target.value, 10) || 0));
        this._updateFairnessMeter();
      };
      const gj = $("#trade-give-jail");
      if (gj) {
        gj.onchange = (e) => {
          d.giveJailCards = e.target.checked ? 1 : 0;
          this._updateFairnessMeter();
        };
      }
      const wj = $("#trade-want-jail");
      if (wj) {
        wj.onchange = (e) => {
          d.wantJailCards = e.target.checked ? 1 : 0;
          this._updateFairnessMeter();
        };
      }

      this._updateFairnessMeter();

      $("#trade-foot").innerHTML = `
        <button id="trade-cancel-btn" class="btn btn-ghost btn-sm" style="flex:0 0 auto;">Batal</button>
        <button id="trade-send-btn" class="btn btn-gold" style="flex:0 0 auto;padding:10px 22px;">${d.isCounterOffer ? "🔄 Kirim Nego Balik" : "🤝 Kirim Penawaran"}</button>
      `;
      $("#trade-cancel-btn").onclick = () => this._cancelTradeModal();
      $("#trade-send-btn").onclick = () => {
        const offer = {
          fromId: d.fromId,
          toId: d.toId,
          giveTiles: [...d.giveTiles],
          wantTiles: [...d.wantTiles],
          giveCash: d.giveCash,
          wantCash: d.wantCash,
          giveJailCards: d.giveJailCards,
          wantJailCards: d.wantJailCards,
          resumeBotAfter: !!d.resumeBotAfter
        };
        const check = this.engine.validateTrade(offer);
        if (!check.ok) {
          this.showToast("Tawaran Tidak Valid", check.reason, "crimson");
          return;
        }
        this.tradeDraft = null;
        $("#trade-modal").hidden = true;
        this.dispatch("tradePropose", offer);
      };
    }

    _renderIncomingTradeModal(offer) {
      const from = this.engine.getPlayer(offer.fromId);
      const to = this.engine.getPlayer(offer.toId);
      if (!from || !to) return;

      $("#trade-title").textContent = `📩 Penawaran Tukar Guling untuk ${to.name}`;
      $("#btn-trade-close").hidden = true;

      const listStr = (tiles, cash, jail) => {
        const items = [];
        (tiles || []).forEach((id) => {
          const t = TILES[id];
          const grp = t.group ? GROUPS[t.group] : null;
          items.push(
            `<div style="display:flex;align-items:center;gap:6px;"><span class="asset-swatch" style="background:${grp ? grp.color : "#666"}"></span><span>${t.icon} <b>${this._esc(t.name)}</b></span></div>`
          );
        });
        if (cash > 0) items.push(`<div>💵 <b>${formatMoney(cash)}</b></div>`);
        if (jail > 0) items.push(`<div>🪪 <b>Kartu Bebas KPK</b></div>`);
        return items.length ? items.join("") : `<div style="color:var(--text-muted)">Tidak ada</div>`;
      };

      const quoteHtml = offer.botMessage
        ? `<div class="deed-owner-bar" style="border-left:3px solid ${from.color};font-style:italic;">
            <span>“${this._esc(offer.botMessage)}”</span>
            <span style="color:${from.color}">${from.emoji} ${this._esc(from.name)}</span>
          </div>`
        : "";

      $("#trade-body").innerHTML = `
        <p style="margin:0;color:var(--text-soft);"><b>${from.emoji} ${this._esc(from.name)}</b> mengajukan kesepakatan kepada <b>${to.emoji} ${this._esc(to.name)}</b>:</p>
        ${quoteHtml}
        <div class="trade-cols">
          <div class="trade-col">
            <h4>Kamu Terima</h4>
            ${listStr(offer.giveTiles, offer.giveCash, offer.giveJailCards)}
          </div>
          <div class="trade-col">
            <h4>Kamu Berikan</h4>
            ${listStr(offer.wantTiles, offer.wantCash, offer.wantJailCards)}
          </div>
        </div>
      `;

      $("#trade-foot").innerHTML = `
        <button id="trade-reject-btn" class="btn btn-crimson btn-sm">Tolak</button>
        <button id="trade-counter-btn" class="btn btn-ghost btn-sm">🔄 Nego Balik</button>
        <button id="trade-accept-btn" class="btn btn-jade">✅ Terima</button>
      `;

      $("#trade-reject-btn").onclick = () => {
        $("#trade-modal").hidden = true;
        this.dispatch("tradeRespond", { accept: false });
      };
      $("#trade-counter-btn").onclick = () => {
        MP.Audio.uiClick();
        const counterPayload = {
          fromId: offer.toId,
          toId: offer.fromId,
          giveTiles: offer.wantTiles || [],
          wantTiles: offer.giveTiles || [],
          giveCash: offer.wantCash || 0,
          wantCash: offer.giveCash || 0,
          giveJailCards: offer.wantJailCards || 0,
          wantJailCards: offer.giveJailCards || 0,
          resumeBotAfter: !!offer.resumeBotAfter,
          isCounterOffer: true
        };
        this.dispatch("tradeRespond", { accept: false, skipResume: true });
        this.openTradeModal(counterPayload);
      };
      $("#trade-accept-btn").onclick = () => {
        $("#trade-modal").hidden = true;
        this.dispatch("tradeRespond", { accept: true });
      };

      $("#trade-modal").hidden = false;
    }

    // ---------- Player Portfolio Inspector ----------

    openPlayerModal(playerId) {
      const p = this.engine.getPlayer(playerId);
      if (!p) return;

      $("#player-modal-title").textContent = `${p.emoji} Portofolio ${p.name}`;
      const owned = this.engine.getOwnedTileIds(p.id);
      const nw = this.engine.calcNetWorth(p);

      const propsHtml = owned.length
        ? owned
            .map((id) => {
              const t = TILES[id];
              const ps = this.engine.state.properties[id];
              const grp = t.group ? GROUPS[t.group] : null;
              const badge = ps.mortgaged
                ? "DIGADAI"
                : ps.houses >= 5
                  ? "🏙️ Menara"
                  : ps.houses > 0
                    ? "🏠".repeat(ps.houses)
                    : `Sewa ${formatMoney(this.engine.calcRent(id))}`;
              return `<div class="asset-row${ps.mortgaged ? " mortgaged" : ""}">
                <div class="asset-name"><span class="asset-swatch" style="background:${grp ? grp.color : "#666"}"></span> ${t.icon} ${this._esc(t.name)}</div>
                <span class="asset-sub">${badge}</span>
              </div>`;
            })
            .join("")
        : `<div style="color:var(--text-muted);text-align:center;padding:12px;">Belum memiliki properti.</div>`;

      $("#player-modal-body").innerHTML = `
        <div class="rules-grid">
          <div class="rule-block"><h4>Kas Tunai</h4><p style="font-family:var(--font-mono);font-size:16px;font-weight:800;color:var(--gold)">${formatMoney(p.cash)}</p></div>
          <div class="rule-block"><h4>Total Kekayaan (Net Worth)</h4><p style="font-family:var(--font-mono);font-size:16px;font-weight:800;">${formatMoney(nw)}</p></div>
          <div class="rule-block"><h4>Sewa Diterima / Dibayar</h4><p style="font-family:var(--font-mono);">+${formatMoney(p.stats.rentCollected)} / -${formatMoney(p.stats.rentPaid)}</p></div>
          <div class="rule-block"><h4>Pajak &amp; Kunjungan KPK</h4><p>Pajak ${formatMoney(p.stats.taxPaid)} · KPK ${p.stats.jailVisits}×</p></div>
        </div>
        <div class="field-label" style="margin-top:4px;">Daftar Aset (${owned.length})</div>
        <div style="display:flex;flex-direction:column;gap:6px;">${propsHtml}</div>
      `;

      $("#player-modal").hidden = false;
    }

    // ---------- Victory & Satirical Analytics Modal ----------

    showVictoryModal(state) {
      const winner = this.engine.getPlayer(state.winnerId) || state.players[0];
      const ranked = state.players
        .slice()
        .sort((a, b) => {
          if (a.id === winner.id) return -1;
          if (b.id === winner.id) return 1;
          if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
          return this.engine.calcNetWorth(b) - this.engine.calcNetWorth(a);
        });

      const isHumanWin = !winner.isBot;
      const topRent = state.players.slice().sort((a, b) => b.stats.rentCollected - a.stats.rentCollected)[0];
      const topTax = state.players.slice().sort((a, b) => b.stats.taxPaid - a.stats.taxPaid)[0];
      const topKpk = state.players.slice().sort((a, b) => b.stats.jailVisits - a.stats.jailVisits)[0];
      const topBuilder = state.players
        .slice()
        .sort((a, b) => b.stats.buildingsBuilt - a.stats.buildingsBuilt || b.stats.propertiesBought - a.stats.propertiesBought)[0];

      const rows = ranked
        .map((p, idx) => {
          const nw = this.engine.calcNetWorth(p);
          return `<tr>
            <td><b>#${idx + 1}</b> ${p.emoji} ${this._esc(p.name)}${p.bankrupt ? " (Bangkrut)" : ""}</td>
            <td class="num">${formatMoney(p.cash)}</td>
            <td class="num">${formatMoney(nw)}</td>
          </tr>`;
        })
        .join("");

      $("#victory-body").innerHTML = `
        <div class="victory-hero">
          <div class="victory-trophy">🏆</div>
          <h2>${isHumanWin ? `${this._esc(winner.name)} Juara!` : `${this._esc(winner.name)} Menang!`}</h2>
          <p>${
            isHumanWin
              ? "Kaya raya di papan Monopoli, besok tetap cek saldo rekening di dunia nyata."
              : "Yang kaya makin kaya, yang sambat tetap sambat. Realistis, bukan?"
          }</p>
        </div>

        <table class="standings-table">
          <thead><tr><th>Pemain</th><th style="text-align:right">Kas</th><th style="text-align:right">Net Worth</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>

        <div class="awards-grid">
          <div class="award-item"><strong>👑 Juragan Sewa</strong>${topRent.emoji} ${this._esc(topRent.name)} (${formatMoney(topRent.stats.rentCollected)})</div>
          <div class="award-item"><strong>🧾 Tumbal Pajak</strong>${topTax.emoji} ${this._esc(topTax.name)} (${formatMoney(topTax.stats.taxPaid)})</div>
          <div class="award-item"><strong>🕴️ Tamu Tetap KPK</strong>${topKpk.emoji} ${this._esc(topKpk.name)} (${topKpk.stats.jailVisits}× dipanggil)</div>
          <div class="award-item"><strong>🏗️ Kontraktor Sultan</strong>${topBuilder.emoji} ${this._esc(topBuilder.name)} (${topBuilder.stats.buildingsBuilt} bangunan · ${topBuilder.stats.propertiesBought} aset)</div>
        </div>
      `;

      $("#victory-modal").hidden = false;
    }

    _esc(str) {
      return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }
  }

  MP.UIController = UIController;
})(window);
