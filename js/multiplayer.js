/* ==========================================================================
   MONOPOLI NUSANTARA – EDISI SAMBAT NASIONAL
   js/multiplayer.js — Lazy WebRTC P2P Room Manager (PeerJS)
   ========================================================================== */
(function (global) {
  "use strict";

  const MP = (global.Menacepoly = global.Menacepoly || {});
  const PEERJS_CDN = "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js";
  const ROOM_PREFIX = "menacepoly-v2-";

  let peerScriptPromise = null;

  function loadPeerJS() {
    if (global.Peer) return Promise.resolve(global.Peer);
    if (peerScriptPromise) return peerScriptPromise;
    peerScriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = PEERJS_CDN;
      s.async = true;
      s.onload = () => (global.Peer ? resolve(global.Peer) : reject(new Error("PeerJS gagal inisialisasi")));
      s.onerror = () => {
        peerScriptPromise = null;
        reject(new Error("Tidak dapat terhubung ke server P2P (PeerJS)."));
      };
      document.head.appendChild(s);
    });
    return peerScriptPromise;
  }

  function randomRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "";
    for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  class NetworkRoom {
    constructor(handlers) {
      this.handlers = handlers || {};
      this.peer = null;
      this.isHost = false;
      this.roomCode = "";
      this.myPeerId = "";
      this.conns = new Map(); // host: peerId -> DataConnection; guest: "host" -> DataConnection
      this.roster = []; // [{ peerId, name, token, color, isHost }]
      this.connected = false;
      this.destroyed = false;
    }

    _emitStatus(msg, isError) {
      if (this.handlers.onStatus) this.handlers.onStatus(msg, !!isError);
    }

    _emitRoster() {
      if (this.handlers.onRoster) this.handlers.onRoster(this.roster.slice());
    }

    async hostRoom(profile, customCode) {
      this.leave();
      this.destroyed = false;
      this.isHost = true;
      const code = (customCode || randomRoomCode()).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || randomRoomCode();
      this.roomCode = code;
      this._emitStatus("Membuka ruang online…");

      const Peer = await loadPeerJS();
      const hostPeerId = ROOM_PREFIX + code;

      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            this.leave();
            reject(new Error("Timeout menyambung ke server ruang P2P."));
          }
        }, 12000);

        const peer = new Peer(hostPeerId, { debug: 0 });
        this.peer = peer;

        peer.on("open", (id) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.myPeerId = id;
          this.connected = true;
          this.roster = [
            {
              peerId: id,
              name: profile.name,
              token: profile.token,
              color: profile.color,
              isHost: true
            }
          ];
          this._emitRoster();
          this._emitStatus(`Ruang ${code} aktif! Bagikan kode atau tautan ke temanmu.`);
          resolve(code);
        });

        peer.on("connection", (conn) => {
          this._attachHostConn(conn);
        });

        peer.on("error", (err) => {
          const msg =
            err.type === "unavailable-id"
              ? `Kode ruang ${code} sedang dipakai. Coba kode lain.`
              : `Koneksi P2P bermasalah (${err.type || err.message}).`;
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            this.leave();
            reject(new Error(msg));
          } else {
            this._emitStatus(msg, true);
          }
        });
      });
    }

    _attachHostConn(conn) {
      conn.on("open", () => {
        this.conns.set(conn.peer, conn);
      });

      conn.on("data", (msg) => {
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "hello") {
          if (this.roster.length >= 4) {
            conn.send({ type: "full" });
            setTimeout(() => conn.close(), 200);
            return;
          }
          const exists = this.roster.find((r) => r.peerId === conn.peer);
          if (!exists) {
            this.roster.push({
              peerId: conn.peer,
              name: MP.Data.cleanName(msg.profile?.name, "Tamu"),
              token: msg.profile?.token || "ojol",
              color: msg.profile?.color || "#2d9cdb",
              isHost: false
            });
          }
          this._emitRoster();
          this.broadcast({ type: "roster", roster: this.roster });
        } else if (msg.type === "intent") {
          if (this.handlers.onRemoteIntent) {
            this.handlers.onRemoteIntent(conn.peer, msg.action, msg.payload);
          }
        } else if (msg.type === "emote") {
          this.broadcast({ type: "emote", peerId: conn.peer, emoji: msg.emoji });
          if (this.handlers.onEmote) this.handlers.onEmote(conn.peer, msg.emoji);
        }
      });

      const handleDrop = () => {
        this.conns.delete(conn.peer);
        this.roster = this.roster.filter((r) => r.peerId !== conn.peer);
        this._emitRoster();
        this.broadcast({ type: "roster", roster: this.roster });
        if (this.handlers.onPeerLeft) this.handlers.onPeerLeft(conn.peer);
      };

      conn.on("close", handleDrop);
      conn.on("error", handleDrop);
    }

    async joinRoom(code, profile) {
      this.leave();
      this.destroyed = false;
      this.isHost = false;
      const cleanCode = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (!cleanCode) throw new Error("Masukkan kode ruang terlebih dahulu.");
      this.roomCode = cleanCode;
      this._emitStatus(`Menyambung ke ruang ${cleanCode}…`);

      const Peer = await loadPeerJS();

      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            this.leave();
            reject(new Error(`Ruang ${cleanCode} tidak ditemukan atau tidak merespons.`));
          }
        }, 12000);

        const peer = new Peer(undefined, { debug: 0 });
        this.peer = peer;

        peer.on("open", (id) => {
          this.myPeerId = id;
          const conn = peer.connect(ROOM_PREFIX + cleanCode, { reliable: true });
          this.conns.set("host", conn);

          conn.on("open", () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            this.connected = true;
            conn.send({ type: "hello", profile });
            this._emitStatus(`Terhubung ke ruang ${cleanCode}! Menunggu host memulai permainan…`);
            resolve(cleanCode);
          });

          conn.on("data", (msg) => {
            if (!msg || typeof msg !== "object") return;
            if (msg.type === "full") {
              this._emitStatus("Ruang sudah penuh (maksimal 4 pemain).", true);
              this.leave();
            } else if (msg.type === "roster" && Array.isArray(msg.roster)) {
              this.roster = msg.roster;
              this._emitRoster();
            } else if (msg.type === "start" && this.handlers.onRemoteStart) {
              this.handlers.onRemoteStart(msg.snapshot);
            } else if (msg.type === "snapshot" && this.handlers.onRemoteSnapshot) {
              this.handlers.onRemoteSnapshot(msg.snapshot, msg.event);
            } else if (msg.type === "emote" && this.handlers.onEmote) {
              this.handlers.onEmote(msg.peerId, msg.emoji);
            }
          });

          conn.on("close", () => {
            if (!this.destroyed) {
              this._emitStatus("Koneksi ke host terputus.", true);
              if (this.handlers.onHostDisconnected) this.handlers.onHostDisconnected();
            }
          });
        });

        peer.on("error", (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            this.leave();
            reject(new Error(`Gagal gabung ruang ${cleanCode} (${err.type || "error"}).`));
          } else {
            this._emitStatus(`Koneksi bermasalah (${err.type || "error"}).`, true);
          }
        });
      });
    }

    broadcast(payload) {
      if (!this.isHost) return;
      for (const conn of this.conns.values()) {
        if (conn && conn.open) {
          try {
            conn.send(payload);
          } catch (_) {}
        }
      }
    }

    sendIntent(action, payload) {
      if (this.isHost) return;
      const conn = this.conns.get("host");
      if (conn && conn.open) {
        try {
          conn.send({ type: "intent", action, payload });
        } catch (_) {}
      }
    }

    sendEmote(emoji) {
      if (this.isHost) {
        this.broadcast({ type: "emote", peerId: this.myPeerId, emoji });
        if (this.handlers.onEmote) this.handlers.onEmote(this.myPeerId, emoji);
      } else {
        const conn = this.conns.get("host");
        if (conn && conn.open) {
          try {
            conn.send({ type: "emote", emoji });
          } catch (_) {}
        }
      }
    }

    getInviteUrl() {
      try {
        const url = new URL(global.location.href);
        url.searchParams.set("room", this.roomCode);
        return url.toString();
      } catch (_) {
        return "";
      }
    }

    leave() {
      this.destroyed = true;
      this.connected = false;
      for (const conn of this.conns.values()) {
        try {
          conn.close();
        } catch (_) {}
      }
      this.conns.clear();
      if (this.peer) {
        try {
          this.peer.destroy();
        } catch (_) {}
        this.peer = null;
      }
      this.roster = [];
      this.roomCode = "";
    }
  }

  MP.NetworkRoom = NetworkRoom;
  MP.randomRoomCode = randomRoomCode;
})(window);
