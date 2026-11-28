/* ==========================================================================
   MONOPOLI NUSANTARA – EDISI SAMBAT NASIONAL
   js/main.js — Application Bootstrap, Lobby, Theme & Online Wiring
   ========================================================================== */
(function (global) {
  "use strict";

  const MP = (global.Menacepoly = global.Menacepoly || {});
  const { TOKENS, PLAYER_COLORS, BOT_ROSTER, PRESETS, THEMES, cleanName } = MP.Data;
  const $ = (sel) => document.querySelector(sel);

  function initApp() {
    let currentMode = "solo";
    let soloToken = "monas";
    let soloColor = PLAYER_COLORS[0].hex;
    let onlineToken = "monas";
    let selectedPreset = "classic";
    let lastGameConfig = null;
    let network = null;

    // Pass & Play default seats (2 humans, expandable up to 4)
    let localSeats = [
      { name: "Pemain 1", token: "monas", color: PLAYER_COLORS[0].hex, isBot: false },
      { name: "Pemain 2", token: "ojol", color: PLAYER_COLORS[1].hex, isBot: false }
    ];

    // 1. Initialize 3D Tabletop Stage
    const canvas = $("#board-canvas");
    const stage = $("#stage");
    let ui = null;

    const board = new MP.Board3D(canvas, stage, {
      onHoverTile: (tileId) => ui && ui.onHoverTile(tileId),
      onClickTile: (tileId) => {
        if (!engine.state.started || !$("#lobby-screen").hidden) return;
        ui && ui.inspectTile(tileId, false);
      }
    });

    if (!board.ready) {
      $("#webgl-fallback").hidden = false;
    }

    function setLobbyVisible(visible) {
      const show = !!visible;
      $("#lobby-screen").hidden = !show;
      document.body.classList.toggle("in-lobby", show);
      board.setLobbyMode(show);
      requestAnimationFrame(() => board.resize());
    }

    // 2. Initialize Game Engine
    const engine = new MP.GameEngine(board, {
      onUpdate: (state, event) => {
        if (ui) ui.render(state, event);
      },
      onToast: (title, sub, tone) => {
        if (ui) ui.showToast(title, sub, tone);
      },
      onBanner: (icon, title, sub, tone) => {
        if (ui) ui.showBanner(icon, title, sub, tone);
      },
      onDiceResult: (d1, d2, isDoubles) => {
        if (ui) ui.showDiceCallout(d1, d2, isDoubles);
      },
      onAuctionTick: (auc) => {
        if (ui && engine.state.phase === "AUCTION") ui.renderAuctionModal(auc);
      },
      onVictory: (state) => {
        if (ui) ui.showVictoryModal(state);
      },
      onBroadcast: (snapshot, event) => {
        if (network && network.isHost && network.connected) {
          network.broadcast({ type: "snapshot", snapshot, event });
        }
      }
    });

    // 3. Initialize UI Controller
    ui = new MP.UIController(engine, board, () => network);
    MP._app = { engine, board, ui };

    // 4. 3-Theme System (Malam Jakarta / Siang Kertas / Senja Bali)
    const themeOrder = THEMES.map((t) => t.id);
    const themeMetaColors = { dark: "#09111a", light: "#e7decb", sunset: "#1a0e12" };
    let theme = "dark";
    try {
      const savedTheme = localStorage.getItem("mn_theme");
      if (themeOrder.includes(savedTheme)) theme = savedTheme;
    } catch (_) {}

    function applyTheme(next, announce) {
      theme = themeOrder.includes(next) ? next : "dark";
      const curDef = THEMES.find((t) => t.id === theme) || THEMES[0];
      const nextIdx = (themeOrder.indexOf(theme) + 1) % THEMES.length;
      const nextDef = THEMES[nextIdx];

      document.documentElement.classList.add("theme-switching");
      document.documentElement.setAttribute("data-theme", theme);
      void document.documentElement.offsetHeight;

      const tip = `Tema: ${curDef.name} (klik → ${nextDef.name})`;
      ["#btn-theme", "#lobby-theme-btn"].forEach((sel) => {
        const b = $(sel);
        if (b) {
          b.textContent = curDef.icon;
          b.title = tip;
          b.setAttribute("aria-label", tip);
        }
      });

      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", themeMetaColors[theme] || "#09111a");
      board.setTheme(theme);
      setTimeout(() => document.documentElement.classList.remove("theme-switching"), 60);
      try {
        localStorage.setItem("mn_theme", theme);
      } catch (_) {}

      if (announce && ui && $("#lobby-screen").hidden) {
        ui.showToast(`${curDef.icon} Tema ${curDef.name}`, "Pencahayaan & atmosfer papan diperbarui.", "gold");
      }
    }

    function cycleTheme() {
      MP.Audio.uiClick();
      const idx = (themeOrder.indexOf(theme) + 1) % themeOrder.length;
      applyTheme(themeOrder[idx], true);
    }

    $("#btn-theme").onclick = cycleTheme;
    $("#lobby-theme-btn").onclick = cycleTheme;
    applyTheme(theme, false);

    // 5. Lobby UI Builders
    function renderTokenPicker(containerSel, selectedId, onSelect) {
      const el = $(containerSel);
      el.innerHTML = TOKENS.map(
        (t) => `<button type="button" class="token-opt${t.id === selectedId ? " active" : ""}" data-tok="${t.id}" title="${t.name} — ${t.desc}">
          <span>${t.emoji}</span>
          <div>${t.name.split(" ")[0]}</div>
        </button>`
      ).join("");
      el.querySelectorAll(".token-opt").forEach((b) => {
        b.onclick = () => {
          MP.Audio.uiClick();
          onSelect(b.dataset.tok);
        };
      });
    }

    function renderColorPicker() {
      const el = $("#solo-color-row");
      el.innerHTML = PLAYER_COLORS.map(
        (c) => `<button type="button" class="color-dot${c.hex === soloColor ? " active" : ""}" style="background:${c.hex}" data-col="${c.hex}" title="${c.name}" aria-label="Warna ${c.name}"></button>`
      ).join("");
      el.querySelectorAll(".color-dot").forEach((b) => {
        b.onclick = () => {
          MP.Audio.uiClick();
          soloColor = b.dataset.col;
          renderColorPicker();
        };
      });
    }

    function renderPresets() {
      const el = $("#preset-grid");
      el.innerHTML = Object.values(PRESETS)
        .map(
          (pr) => `<button type="button" class="preset-btn${pr.id === selectedPreset ? " active" : ""}" data-preset="${pr.id}">
            <strong>${pr.name}</strong>
            <small>${pr.desc}</small>
          </button>`
        )
        .join("");
      el.querySelectorAll(".preset-btn").forEach((b) => {
        b.onclick = () => {
          MP.Audio.uiClick();
          selectPreset(b.dataset.preset);
        };
      });
    }

    function selectPreset(id) {
      selectedPreset = id;
      const pr = PRESETS[id] || PRESETS.classic;
      $("#rule-pot").checked = !!pr.freeParkingPot;
      $("#rule-auction").checked = !!pr.auctions;
      $("#rule-even").checked = !!pr.evenBuild;
      const evChk = $("#rule-events");
      if (evChk) evChk.checked = !!pr.worldEvents;
      renderPresets();
    }

    function renderLocalSeats() {
      const list = $("#local-seat-list");
      list.innerHTML = localSeats
        .map((seat, idx) => {
          const tok = MP.Data.getTokenById(seat.token);
          return `<div class="seat-row" data-sidx="${idx}">
            <button type="button" class="seat-token-btn" data-cycle-tok="${idx}" title="Klik untuk ganti pion 3D">${tok.emoji}</button>
            <input class="input" style="padding:7px 9px;font-size:13px;" type="text" maxlength="14" value="${seat.name}" data-seat-name="${idx}">
            <select class="select" style="padding:7px 6px;font-size:12px;" data-seat-type="${idx}">
              <option value="human" ${!seat.isBot ? "selected" : ""}>Manusia</option>
              <option value="bot" ${seat.isBot ? "selected" : ""}>Bot</option>
            </select>
            ${
              localSeats.length > 2
                ? `<button type="button" class="mini-btn" data-remove-seat="${idx}">Hapus</button>`
                : `<span style="width:14px;height:14px;border-radius:50%;background:${seat.color};justify-self:center;border:2px solid rgba(255,255,255,0.5);"></span>`
            }
          </div>`;
        })
        .join("");

      $("#btn-add-seat").disabled = localSeats.length >= 4;

      list.querySelectorAll("[data-cycle-tok]").forEach((b) => {
        b.onclick = () => {
          MP.Audio.uiClick();
          const idx = Number(b.dataset.cycleTok);
          const curIdx = TOKENS.findIndex((t) => t.id === localSeats[idx].token);
          localSeats[idx].token = TOKENS[(curIdx + 1) % TOKENS.length].id;
          renderLocalSeats();
        };
      });
      list.querySelectorAll("[data-seat-name]").forEach((inp) => {
        inp.oninput = () => {
          localSeats[Number(inp.dataset.seatName)].name = inp.value;
        };
      });
      list.querySelectorAll("[data-seat-type]").forEach((sel) => {
        sel.onchange = () => {
          const idx = Number(sel.dataset.seatType);
          localSeats[idx].isBot = sel.value === "bot";
        };
      });
      list.querySelectorAll("[data-remove-seat]").forEach((b) => {
        b.onclick = () => {
          MP.Audio.uiClick();
          localSeats.splice(Number(b.dataset.removeSeat), 1);
          renderLocalSeats();
        };
      });
    }

    $("#btn-add-seat").onclick = () => {
      if (localSeats.length >= 4) return;
      MP.Audio.uiClick();
      const idx = localSeats.length;
      localSeats.push({
        name: `Pemain ${idx + 1}`,
        token: TOKENS[idx % TOKENS.length].id,
        color: PLAYER_COLORS[idx % PLAYER_COLORS.length].hex,
        isBot: false
      });
      renderLocalSeats();
    };

    // 6. Mode Tabs Switching
    function switchMode(mode) {
      currentMode = mode;
      document.querySelectorAll("#lobby-screen .mode-tab[data-mode]").forEach((tab) => {
        const active = tab.dataset.mode === mode;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
      });
      $("#tab-solo").hidden = mode !== "solo";
      $("#tab-local").hidden = mode !== "local";
      $("#tab-online").hidden = mode !== "online";
      updateStartButtonState();
    }

    document.querySelectorAll("#lobby-screen .mode-tab[data-mode]").forEach((tab) => {
      tab.onclick = () => {
        MP.Audio.uiClick();
        switchMode(tab.dataset.mode);
      };
    });

    function updateStartButtonState() {
      const btn = $("#btn-start-game");
      const rulesWrap = $("#rules-config-wrap");

      if (currentMode !== "online") {
        btn.hidden = false;
        btn.disabled = false;
        btn.textContent = "🎲 Mulai Permainan";
        rulesWrap.hidden = false;
        return;
      }

      if (!network || !network.connected) {
        btn.hidden = true;
        rulesWrap.hidden = false;
      } else if (network.isHost) {
        btn.hidden = false;
        const canStart = network.roster.length >= 2 || $("#online-fill-bots").checked;
        btn.disabled = !canStart;
        btn.textContent = `🎲 Mulai Ruang (${network.roster.length} Pemain)`;
        rulesWrap.hidden = false;
      } else {
        btn.hidden = true;
        rulesWrap.hidden = true;
      }
    }

    // 7. Online P2P Room Setup
    function setOnlineHint(msg, isError) {
      const el = $("#online-hint");
      el.textContent = msg;
      el.classList.toggle("error", !!isError);
    }

    function createNetworkManager() {
      if (network) network.leave();
      network = new MP.NetworkRoom({
        onStatus: (msg, isErr) => setOnlineHint(msg, isErr),
        onRoster: (roster) => {
          $("#online-roster").innerHTML = roster
            .map((r) => {
              const tok = MP.Data.getTokenById(r.token);
              const meTag = r.peerId === network.myPeerId ? " (Kamu)" : "";
              const hostTag = r.isHost ? "👑 Host" : "Tamu";
              return `<div class="roster-item">
                <span>${tok.emoji} ${r.name}${meTag}</span>
                <span style="font-size:11px;color:var(--text-muted)">${hostTag}</span>
              </div>`;
            })
            .join("");
          updateStartButtonState();
        },
        onRemoteStart: (snapshot) => {
          setLobbyVisible(false);
          engine.localPeerId = network.myPeerId;
          engine.applyRemoteSnapshot(snapshot, { type: "start" });
          ui.showToast("Permainan Dimulai!", "Terhubung ke host ruang online.", "jade");
        },
        onRemoteSnapshot: (snapshot, event) => {
          engine.applyRemoteSnapshot(snapshot, event);
        },
        onRemoteIntent: (peerId, action, payload) => {
          engine.handleRemoteIntent(peerId, action, payload);
        },
        onPeerLeft: (peerId) => {
          if (engine.state.started && !engine.state.gameOver) {
            engine.convertPeerToBot(peerId);
          }
        },
        onHostDisconnected: () => {
          ui.showToast("Host Terputus", "Koneksi ruang online berakhir.", "crimson");
        },
        onEmote: (peerId, emoji) => {
          const p = engine.state.players.find((q) => q.peerId === peerId);
          if (p && board.ready) {
            board.spawnPopup(emoji, p.color, p.pos);
            MP.Audio.uiClick();
          }
        }
      });
      return network;
    }

    function showOnlineWaiting(code, isHost) {
      $("#online-connect-btns").hidden = true;
      $("#online-waiting").hidden = false;
      $("#active-room-code").textContent = code;
      $("#online-fill-wrap").hidden = !isHost;
      updateStartButtonState();
    }

    function resetOnlineWaiting() {
      if (network) network.leave();
      network = null;
      $("#online-connect-btns").hidden = false;
      $("#online-waiting").hidden = true;
      $("#online-roster").innerHTML = "";
      setOnlineHint("Main langsung via WebRTC P2P — tanpa registrasi akun.", false);
      updateStartButtonState();
    }

    $("#btn-host-room").onclick = async () => {
      MP.Audio.unlock();
      MP.Audio.uiClick();
      const net = createNetworkManager();
      const profile = {
        name: cleanName($("#online-name").value, "Host"),
        token: onlineToken,
        color: PLAYER_COLORS[0].hex
      };
      const customCode = $("#online-code").value.trim();
      $("#btn-host-room").disabled = true;
      $("#btn-join-room").disabled = true;
      try {
        const code = await net.hostRoom(profile, customCode);
        showOnlineWaiting(code, true);
      } catch (err) {
        setOnlineHint(err.message || "Gagal membuat ruang.", true);
      } finally {
        $("#btn-host-room").disabled = false;
        $("#btn-join-room").disabled = false;
      }
    };

    $("#btn-join-room").onclick = async () => {
      MP.Audio.unlock();
      MP.Audio.uiClick();
      const code = $("#online-code").value.trim();
      if (!code) {
        setOnlineHint("Masukkan kode ruang terlebih dahulu (mis: SMB42).", true);
        return;
      }
      const net = createNetworkManager();
      const profile = {
        name: cleanName($("#online-name").value, "Pemain"),
        token: onlineToken,
        color: PLAYER_COLORS[1].hex
      };
      $("#btn-host-room").disabled = true;
      $("#btn-join-room").disabled = true;
      try {
        const joined = await net.joinRoom(code, profile);
        showOnlineWaiting(joined, false);
      } catch (err) {
        setOnlineHint(err.message || "Gagal gabung ruang.", true);
      } finally {
        $("#btn-host-room").disabled = false;
        $("#btn-join-room").disabled = false;
      }
    };

    $("#btn-copy-link").onclick = async () => {
      if (!network) return;
      MP.Audio.uiClick();
      const url = network.getInviteUrl();
      try {
        await navigator.clipboard.writeText(url);
        ui.showToast("Tautan Disalin!", `Bagikan ke teman untuk gabung ruang ${network.roomCode}.`, "jade");
      } catch (_) {
        ui.showToast("Kode Ruang", `Bagikan kode: ${network.roomCode}`, "gold");
      }
    };

    $("#btn-leave-room").onclick = () => {
      MP.Audio.uiClick();
      resetOnlineWaiting();
    };
    $("#online-fill-bots").onchange = () => updateStartButtonState();

    // 8. Start Game Construction
    function buildAndLaunchGame() {
      MP.Audio.unlock();
      MP.Audio.uiClick();

      const evChk = $("#rule-events");
      const commonRules = {
        presetId: selectedPreset,
        aiLevel: $("#ai-level").value || "licik",
        freeParkingPot: $("#rule-pot").checked,
        auctions: $("#rule-auction").checked,
        evenBuild: $("#rule-even").checked,
        worldEvents: evChk ? evChk.checked : false
      };

      let players = [];
      let localPeerId = null;

      if (currentMode === "solo") {
        const humanName = cleanName($("#solo-name").value, "Pemain");
        players.push({
          name: humanName,
          token: soloToken,
          color: soloColor,
          isBot: false,
          peerId: null
        });

        const botCount = Math.min(3, Math.max(1, parseInt($("#solo-bots").value, 10) || 3));
        const usedColors = new Set([soloColor]);
        const usedTokens = new Set([soloToken]);
        const availColors = PLAYER_COLORS.map((c) => c.hex).filter((h) => !usedColors.has(h));
        const availTokens = TOKENS.map((t) => t.id).filter((t) => !usedTokens.has(t));

        for (let i = 0; i < botCount; i++) {
          const bot = BOT_ROSTER[i % BOT_ROSTER.length];
          const color = availColors.shift() || PLAYER_COLORS[(i + 1) % PLAYER_COLORS.length].hex;
          const token = !usedTokens.has(bot.token) ? bot.token : availTokens.shift() || "ojol";
          usedTokens.add(token);
          players.push({
            name: bot.name,
            token,
            color,
            isBot: true,
            peerId: null
          });
        }
      } else if (currentMode === "local") {
        // Ensure at least 1 human
        if (!localSeats.some((s) => !s.isBot)) {
          localSeats[0].isBot = false;
        }
        players = localSeats.map((s, idx) => ({
          name: cleanName(s.name, `Pemain ${idx + 1}`),
          token: s.token,
          color: PLAYER_COLORS[idx % PLAYER_COLORS.length].hex,
          isBot: !!s.isBot,
          peerId: null
        }));
      } else if (currentMode === "online" && network && network.isHost) {
        localPeerId = network.myPeerId;
        players = network.roster.slice(0, 4).map((r, idx) => ({
          name: cleanName(r.name, `Pemain ${idx + 1}`),
          token: r.token || TOKENS[idx % TOKENS.length].id,
          color: PLAYER_COLORS[idx % PLAYER_COLORS.length].hex,
          isBot: false,
          peerId: r.peerId
        }));

        if ($("#online-fill-bots").checked) {
          let bi = 0;
          while (players.length < 4) {
            const bot = BOT_ROSTER[bi % BOT_ROSTER.length];
            const idx = players.length;
            players.push({
              name: bot.name,
              token: TOKENS[idx % TOKENS.length].id,
              color: PLAYER_COLORS[idx % PLAYER_COLORS.length].hex,
              isBot: true,
              peerId: null
            });
            bi++;
          }
        }
        if (players.length < 2) {
          setOnlineHint("Minimal butuh 2 pemain (atau centang isi kursi dengan Bot).", true);
          return;
        }
      } else {
        return;
      }

      const config = Object.assign({ mode: currentMode, players, localPeerId }, commonRules);
      lastGameConfig = config;

      $("#victory-modal").hidden = true;
      setLobbyVisible(false);
      engine.startNewGame(config);

      if (currentMode === "online" && network && network.isHost) {
        network.broadcast({ type: "start", snapshot: engine.exportSnapshot() });
      }
    }

    $("#btn-start-game").onclick = () => buildAndLaunchGame();

    // 9. Auto-save Resume Banner
    function refreshResumeBanner() {
      const saved = MP.GameEngine.loadSavedState();
      const banner = $("#resume-banner");
      if (!saved) {
        banner.hidden = true;
        return;
      }
      const presetName = PRESETS[saved.rules?.presetId]?.name || "Klasik";
      $("#resume-summary").textContent = `Putaran #${saved.roundNumber} · ${saved.players.length} Pemain · ${presetName}`;
      banner.hidden = false;
    }

    $("#btn-resume").onclick = () => {
      MP.Audio.unlock();
      MP.Audio.uiClick();
      if (engine.resumeSavedGame()) {
        setLobbyVisible(false);
        ui.showToast("Permainan Dilanjutkan!", `Putaran #${engine.state.roundNumber}`, "jade");
      }
    };

    $("#btn-discard-save").onclick = () => {
      MP.Audio.uiClick();
      MP.GameEngine.clearSavedState();
      refreshResumeBanner();
    };

    // 10. Menu & Victory Buttons
    $("#btn-menu").onclick = () => {
      MP.Audio.uiClick();
      refreshResumeBanner();
      setLobbyVisible(true);
    };

    $("#btn-victory-lobby").onclick = () => {
      MP.Audio.uiClick();
      $("#victory-modal").hidden = true;
      refreshResumeBanner();
      setLobbyVisible(true);
    };

    $("#btn-victory-rematch").onclick = () => {
      MP.Audio.uiClick();
      $("#victory-modal").hidden = true;
      if (lastGameConfig && lastGameConfig.mode !== "online") {
        setLobbyVisible(false);
        engine.startNewGame(lastGameConfig);
      } else {
        refreshResumeBanner();
        setLobbyVisible(true);
      }
    };

    // Initial lobby renders
    function bindSoloTokens() {
      renderTokenPicker("#solo-token-grid", soloToken, (id) => {
        soloToken = id;
        bindSoloTokens();
      });
    }
    function bindOnlineTokens() {
      renderTokenPicker("#online-token-grid", onlineToken, (id) => {
        onlineToken = id;
        bindOnlineTokens();
      });
    }
    bindSoloTokens();
    bindOnlineTokens();
    renderColorPicker();
    selectPreset("classic");
    renderLocalSeats();
    refreshResumeBanner();

    // Check URL deep link (?room=XXXXX)
    try {
      const params = new URLSearchParams(global.location.search);
      const roomParam = params.get("room");
      if (roomParam) {
        $("#online-code").value = roomParam.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
        switchMode("online");
        setOnlineHint(`Kode ruang ${$("#online-code").value} terdeteksi! Masukkan namamu lalu klik Gabung Ruang.`, false);
      }
    } catch (_) {}

    // Put 3D board into live split-screen ambient lobby orbit immediately!
    setLobbyVisible(true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }
})(window);
