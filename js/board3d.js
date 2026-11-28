/* ==========================================================================
   MONOPOLI NUSANTARA – EDISI SAMBAT NASIONAL
   js/board3d.js — Three.js 3D Heirloom Tabletop Renderer
   ========================================================================== */
(function (global) {
  "use strict";

  const MP = (global.Menacepoly = global.Menacepoly || {});
  const { GROUPS, TILES, MOTTOS, CORNER, tileRect, tileCenter, pawnOffset, formatShortMoney } = MP.Data;

  const KW = 0.0108;
  const wx = (v) => (v - 500) * KW;
  const TOP = 0.16;
  const TILE_H = 0.48;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const EMO_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",serif';

  const CORNER_TINTS = {
    go:     "#cdeed6",
    jail:   "#f9dcb8",
    free:   "#cfe2f7",
    gojail: "#f6c8c6"
  };

  const PIP_LAYOUT = [
    [],
    [4],
    [0, 8],
    [0, 4, 8],
    [0, 2, 6, 8],
    [0, 2, 4, 6, 8],
    [0, 2, 3, 5, 6, 8]
  ];
  const DICE_FACE_ORDER = [3, 4, 1, 6, 2, 5]; // +X, -X, +Y, -Y, +Z, -Z
  const DICE_NORMALS = {
    1: [0, 1, 0],
    6: [0, -1, 0],
    3: [1, 0, 0],
    4: [-1, 0, 0],
    2: [0, 0, 1],
    5: [0, 0, -1]
  };

  const CAM_PRESETS = {
    iso:       { az: 0,     po: 0.76, zoom: 1.0,  label: "Isometrik" },
    top:       { az: 0,     po: 0.22, zoom: 0.94, label: "Atas" },
    cinematic: { az: 0.54,  po: 1.02, zoom: 0.86, label: "Sinematik" },
    angle:     { az: -0.54, po: 0.92, zoom: 0.92, label: "Sudut" }
  };
  const PRESET_ORDER = ["iso", "top", "cinematic", "angle"];

  function hexToRgb(c) {
    const h = c.replace("#", "");
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16)
    ];
  }

  function mixHex(a, b, t) {
    const A = hexToRgb(a);
    const B = hexToRgb(b);
    return (
      "#" +
      A.map((v, i) =>
        Math.round(v + (B[i] - v) * t)
          .toString(16)
          .padStart(2, "0")
      ).join("")
    );
  }

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  class Board3D {
    constructor(canvas, stageEl, callbacks) {
      this.canvas = canvas;
      this.stage = stageEl;
      this.cb = callbacks || {};

      this.ready = false;
      this.theme = "dark";
      this.vw = 800;
      this.vh = 600;
      this.anisotropy = 4;

      this.tileMeshes = [];
      this.tileTex = [];
      this.tileKey = Array(40).fill("");
      this.tileLift = Array(40).fill(0);
      this.tileVel = Array(40).fill(0);
      this.buildingGroups = [];

      this.pawnMeshes = new Map();
      this.diceMeshes = [];
      this.faceQuats = {};

      this.coins = [];
      this.popups = [];
      this.rings = [];
      this.confetti = [];
      this.potCoins = [];
      this.flyingCard = null;
      this.lanternFlames = [];
      this.pathMarkers = [];
      this.siblingGlows = [];
      this.leaderCrown = null;
      this.sirenBeacon = null;
      this.sirenTimer = 0;
      this.focusTarget = null;
      this.leaderId = -1;

      this.stateRef = null;
      this.hoverIndex = -1;
      this.selectedIndex = -1;
      this.lastHoverEmit = -2;
      this.introT0 = performance.now();
      this.mottoIndex = -1;
      this.lastPotPainted = -1;
      this.presetIdx = 0;
      this.shakeMag = 0;

      // Dice animation state
      this.diceState = {
        a: 3,
        b: 4,
        p: 1,
        v: [3, 4],
        bouncesFired: [0, 0],
        spin: [
          { ax: null, turns: 0, yaw: 0.35 },
          { ax: null, turns: 0, yaw: -0.45 }
        ]
      };

      // Camera spherical coordinates + spring target
      this.cam = {
        az: 0.52,
        po: 0.78,
        zoom: 1.24,
        taz: 0.52,
        tpo: 0.78,
        tz: 1.24,
        fx: 0,
        fz: 0,
        ambientOrbit: true
      };

      this.pointers = new Map();
      this.drag = null;
      this.pinchDist = 0;
      this.lastFrame = 0;
      this.rafId = 0;

      // Scratch objects (zero GC churn per frame)
      this._qy = null;
      this._qs = null;
      this._m4 = null;
      this._up = null;

      try {
        if (typeof global.THREE === "undefined") {
          throw new Error("Three.js tidak ditemukan");
        }
        this._initScene();
        this._bindEvents();
        this.resize();
        this.ready = true;
        this.rafId = requestAnimationFrame((n) => this._loop(n));
      } catch (err) {
        console.error("[Board3D]", err);
        this.ready = false;
      }
    }

    _lc(hex) {
      return new THREE.Color(hex).convertSRGBToLinear();
    }

    _makeTex(canvas) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = this.anisotropy;
      return tex;
    }

    _roundedBox(size, radius, segs) {
      const g = new THREE.BoxGeometry(size, size, size, segs, segs, segs);
      const pos = g.attributes.position;
      const nrm = g.attributes.normal;
      const v = new THREE.Vector3();
      const c = new THREE.Vector3();
      const h = size / 2 - radius;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        c.copy(v).clampScalar(-h, h);
        v.sub(c).normalize();
        nrm.setXYZ(i, v.x, v.y, v.z);
        v.multiplyScalar(radius).add(c);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      return g;
    }

    _initScene() {
      this._qy = new THREE.Quaternion();
      this._qs = new THREE.Quaternion();
      this._m4 = new THREE.Matrix4();
      this._up = new THREE.Vector3(0, 1, 0);
      this.diceState.spin.forEach((s) => (s.ax = new THREE.Vector3(0, 1, 0)));

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance"
      });
      this.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 1.75));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.18;
      this.renderer.setClearColor(0x000000, 0);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 180);
      this.raycaster = new THREE.Raycaster();

      // Studio lighting rig (tuned dynamically per theme)
      this.hemiLight = new THREE.HemisphereLight(0xfff4e0, 0x1b2636, 0.9);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.25);
      this.sunLight.position.set(-7, 15.5, 9);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      Object.assign(this.sunLight.shadow.camera, {
        left: -9,
        right: 9,
        top: 9,
        bottom: -9,
        near: 2,
        far: 42
      });
      this.sunLight.shadow.bias = -0.0004;
      this.scene.add(this.sunLight);

      this.rimLight = new THREE.PointLight(0x5ea3d6, 0.95, 42);
      this.rimLight.position.set(9, 7, -10);
      this.scene.add(this.rimLight);

      this.warmLight = new THREE.PointLight(0xffb55c, 0.72, 34);
      this.warmLight.position.set(-8.5, 5.5, 8.5);
      this.scene.add(this.warmLight);

      // Soft ground shadow plane
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(80, 80),
        new THREE.ShadowMaterial({ opacity: 0.44 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.7;
      ground.receiveShadow = true;
      this.scene.add(ground);

      // Heirloom Nusantara Teakwood Base Plinth (two-tier stepped craftsmanship)
      const woodMat = new THREE.MeshStandardMaterial({
        color: this._lc("#231912"),
        roughness: 0.42,
        metalness: 0.12
      });
      const darkWoodMat = new THREE.MeshStandardMaterial({
        color: this._lc("#17100b"),
        roughness: 0.52,
        metalness: 0.1
      });

      const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(11.95, 0.42, 11.95), darkWoodMat);
      basePlinth.position.y = -0.49;
      basePlinth.receiveShadow = true;
      basePlinth.castShadow = true;
      this.scene.add(basePlinth);

      const topSlab = new THREE.Mesh(new THREE.BoxGeometry(11.58, 0.36, 11.58), woodMat);
      topSlab.position.y = -0.18;
      topSlab.receiveShadow = true;
      topSlab.castShadow = true;
      this.scene.add(topSlab);

      // Brushed Brass Trim Frames (outer + inner + 4 corner brass medallions)
      const brassMat = new THREE.MeshStandardMaterial({
        color: this._lc("#d8a238"),
        roughness: 0.28,
        metalness: 0.72
      });
      this.brassMat = brassMat;

      // Outer brass rails
      [
        [0, 5.64, 11.54, 0.14],
        [0, -5.64, 11.54, 0.14],
        [5.64, 0, 0.14, 11.54],
        [-5.64, 0, 0.14, 11.54]
      ].forEach(([x, z, w, d]) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.11, d), brassMat);
        bar.position.set(x, 0.035, z);
        bar.castShadow = true;
        this.scene.add(bar);
      });

      // Inner brass border around center felt
      [
        [0, 3.99, 8.06, 0.07],
        [0, -3.99, 8.06, 0.07],
        [3.99, 0, 0.07, 8.06],
        [-3.99, 0, 0.07, 8.06]
      ].forEach(([x, z, w, d]) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), brassMat);
        bar.position.set(x, 0.028, z);
        this.scene.add(bar);
      });

      // Corner brass studs
      const studGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.08, 16);
      [
        [-5.64, -5.64],
        [5.64, -5.64],
        [-5.64, 5.64],
        [5.64, 5.64]
      ].forEach(([x, z]) => {
        const stud = new THREE.Mesh(studGeo, brassMat);
        stud.position.set(x, 0.06, z);
        this.scene.add(stud);
      });

      // Center Lacquered Batik Board
      this.centerCanvas = makeCanvas(1024, 1024);
      this.centerTex = this._makeTex(this.centerCanvas);
      this._paintCenter(0, 0, false);

      const centerPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(7.92, 7.92),
        new THREE.MeshStandardMaterial({ map: this.centerTex, roughness: 0.52, metalness: 0.08 })
      );
      centerPlane.rotation.x = -Math.PI / 2;
      centerPlane.position.y = 0.018;
      centerPlane.receiveShadow = true;
      this.scene.add(centerPlane);

      // 3D Physical Card Stacks on the Center Board
      this._initCardDecks();

      // 3D Jackpot Coin Tray (visible when Dana Rebahan Pot > 0)
      this._initPotTray();

      // 40 Interactive 3D Board Tiles
      for (let i = 0; i < 40; i++) {
        const r = tileRect(i);
        const sideMat = new THREE.MeshStandardMaterial({
          color: this._lc("#b5a688"),
          roughness: 0.56,
          metalness: 0.05
        });
        const topCanvas = makeCanvas(16, 16);
        const topTex = this._makeTex(topCanvas);
        this.tileTex[i] = topTex;
        this._paintTile(i, null, 0, false);

        const topMat = new THREE.MeshPhysicalMaterial({
          map: topTex,
          roughness: 0.44,
          clearcoat: 0.45,
          clearcoatRoughness: 0.35
        });

        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(r.w * KW - 0.026, TILE_H, r.h * KW - 0.026),
          [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
        );
        mesh.position.set(wx(r.x + r.w / 2), TOP - TILE_H / 2, wx(r.y + r.h / 2));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.tileId = i;
        mesh.visible = false;

        // Container for 3D Ruko / Menara Sultan buildings attached directly to the tile
        const bGroup = new THREE.Group();
        bGroup.position.y = TILE_H / 2;
        mesh.add(bGroup);
        this.buildingGroups[i] = bGroup;

        this.scene.add(mesh);
        this.tileMeshes[i] = mesh;
      }

      // Active tile subtle golden highlight frame
      this.activeGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          color: 0xe6ae32,
          transparent: true,
          opacity: 0.55,
          depthWrite: false
        })
      );
      this.activeGlow.rotation.x = -Math.PI / 2;
      this.activeGlow.position.y = 0.032;
      this.activeGlow.visible = false;
      this.scene.add(this.activeGlow);

      // Bevelled 3D Dice
      const diceGeo = this._roundedBox(0.76, 0.13, 10);
      for (let k = 0; k < 2; k++) {
        const mats = DICE_FACE_ORDER.map(
          (val) =>
            new THREE.MeshPhysicalMaterial({
              map: this._makePipTex(val),
              roughness: 0.3,
              clearcoat: 0.65,
              clearcoatRoughness: 0.18
            })
        );
        const dm = new THREE.Mesh(diceGeo, mats);
        dm.castShadow = true;
        dm.visible = false;
        this.scene.add(dm);
        this.diceMeshes.push(dm);
      }

      for (const val in DICE_NORMALS) {
        if (Number(val) === 6) {
          this.faceQuats[6] = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            Math.PI
          );
        } else {
          this.faceQuats[val] = new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(...DICE_NORMALS[val]),
            new THREE.Vector3(0, 1, 0)
          );
        }
      }

      // Shared Building Geometries & Materials
      this._initBuildingAssets();

      // Luxury Tabletop Diorama (textured walnut mat + 4 corner brass lantern bowls + dice arena brass ring)
      this._initTableDiorama();

      // 4 Miniature 3D Corner Landmarks (GAJI Arch, KPK Bars, Rebahan Parasol, Razia Siren Cone)
      this._initCornerLandmarks();

      // Orbiting 3D Golden Sultan Crown for #1 Net Worth leader
      this._initLeaderCrown();

      // Reachable Dice Path Preview (2..12) + Sibling Color-Group Highlight Pool
      this._initTacticalMarkers();

      // Subtle floating warm golden ambient motes
      const count = 90;
      const dp = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        dp[i * 3] = (Math.random() - 0.5) * 17;
        dp[i * 3 + 1] = Math.random() * 5.2 + 0.5;
        dp[i * 3 + 2] = (Math.random() - 0.5) * 17;
      }
      const dGeo = new THREE.BufferGeometry();
      dGeo.setAttribute("position", new THREE.BufferAttribute(dp, 3));
      this.dustMat = new THREE.PointsMaterial({
        color: 0xffd782,
        size: 0.06,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      this.dust = new THREE.Points(dGeo, this.dustMat);
      this.scene.add(this.dust);
    }

    _initTableDiorama() {
      // Radial-faded textured Nusantara walnut/teak tabletop mat underneath the plinth
      const c = makeCanvas(512, 512);
      const g = c.getContext("2d");
      const gr = g.createRadialGradient(256, 256, 70, 256, 256, 252);
      gr.addColorStop(0, "rgba(46, 33, 22, 0.88)");
      gr.addColorStop(0.58, "rgba(28, 20, 14, 0.65)");
      gr.addColorStop(0.84, "rgba(18, 13, 10, 0.22)");
      gr.addColorStop(1, "rgba(12, 9, 7, 0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 512, 512);

      // Subtle engraved concentric brass table inlay rings
      g.strokeStyle = "rgba(226, 179, 78, 0.14)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(256, 256, 194, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 1;
      g.beginPath();
      g.arc(256, 256, 206, 0, Math.PI * 2);
      g.stroke();

      this.tableMat = new THREE.MeshBasicMaterial({
        map: this._makeTex(c),
        transparent: true,
        depthWrite: false
      });
      const tablePlane = new THREE.Mesh(new THREE.PlaneGeometry(25, 25), this.tableMat);
      tablePlane.rotation.x = -Math.PI / 2;
      tablePlane.position.y = -0.708;
      this.scene.add(tablePlane);

      // Subtle gilded brass ring around the center dice arena
      const diceRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.48, 0.022, 8, 48),
        this.brassMat
      );
      diceRing.rotation.x = Math.PI / 2;
      diceRing.position.set(0, 0.026, 0.56);
      this.scene.add(diceRing);

      // 4 Ornamental Brass Corner Lantern Bowls on the table outside the board
      const bowlGeo = new THREE.CylinderGeometry(0.32, 0.22, 0.22, 16);
      const rimGeo = new THREE.TorusGeometry(0.32, 0.025, 8, 20);
      const flameGeo = new THREE.SphereGeometry(0.11, 12, 12);
      const bowlMat = new THREE.MeshStandardMaterial({
        color: this._lc("#3a2818"),
        roughness: 0.36,
        metalness: 0.55
      });

      [
        [-7.15, -7.15],
        [7.15, -7.15],
        [-7.15, 7.15],
        [7.15, 7.15]
      ].forEach(([lx, lz], idx) => {
        const grp = new THREE.Group();
        grp.position.set(lx, -0.6, lz);

        const bowl = new THREE.Mesh(bowlGeo, bowlMat);
        bowl.position.y = 0.11;
        bowl.castShadow = true;
        grp.add(bowl);

        const rim = new THREE.Mesh(rimGeo, this.brassMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.22;
        grp.add(rim);

        const flameMat = new THREE.MeshBasicMaterial({
          color: 0xffc75f,
          transparent: true,
          opacity: 0.92
        });
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.scale.set(0.9, 1.4, 0.9);
        flame.position.y = 0.27;
        grp.add(flame);

        const glowHalo = new THREE.Mesh(
          new THREE.CircleGeometry(0.48, 20),
          new THREE.MeshBasicMaterial({
            color: 0xffb84d,
            transparent: true,
            opacity: 0.16,
            depthWrite: false
          })
        );
        glowHalo.rotation.x = -Math.PI / 2;
        glowHalo.position.y = 0.02;
        grp.add(glowHalo);

        this.lanternFlames.push({ mesh: flame, mat: flameMat, phase: idx * 1.7 });
        this.scene.add(grp);
      });
    }

    _initCornerLandmarks() {
      const darkIron = new THREE.MeshStandardMaterial({
        color: this._lc("#272e3a"),
        roughness: 0.42,
        metalness: 0.65
      });
      const crimsonMat = new THREE.MeshStandardMaterial({
        color: this._lc("#c8102e"),
        roughness: 0.36
      });
      const whiteMat = new THREE.MeshStandardMaterial({
        color: this._lc("#f8f2e4"),
        roughness: 0.38
      });
      const orangeMat = new THREE.MeshStandardMaterial({
        color: this._lc("#eb7b24"),
        roughness: 0.38
      });
      const tealMat = new THREE.MeshStandardMaterial({
        color: this._lc("#218f8f"),
        roughness: 0.4
      });

      // Corner 0 (GAJI UMR): Golden Gateway Arch tucked cleanly on outer edge
      if (this.tileMeshes[0]) {
        const g0 = new THREE.Group();
        g0.position.set(0.46, TILE_H / 2, 0.46);
        g0.rotation.y = -Math.PI / 4;
        const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.4, 8), this.brassMat);
        pL.position.set(-0.16, 0.2, 0);
        const pR = pL.clone();
        pR.position.x = 0.16;
        const beamRed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.05), crimsonMat);
        beamRed.position.set(0, 0.41, 0);
        const beamWht = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.05), whiteMat);
        beamWht.position.set(0, 0.36, 0);
        g0.add(pL, pR, beamRed, beamWht);
        this.tileMeshes[0].add(g0);
      }

      // Corner 10 (Dipanggil KPK): Miniature KPK Open-Top Barred Interrogation Cage
      if (this.tileMeshes[10]) {
        const g10 = new THREE.Group();
        g10.position.set(-0.46, TILE_H / 2, 0.46);
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.36), darkIron);
        base.position.y = 0.015;
        g10.add(base);
        // Open top perimeter frame with KPK orange collar accent so iron bars are clearly visible from above
        [
          [0, 0.33, -0.15, 0.34, 0.032, 0.032],
          [0, 0.33, 0.15, 0.34, 0.032, 0.032],
          [-0.15, 0.33, 0, 0.032, 0.032, 0.34],
          [0.15, 0.33, 0, 0.032, 0.032, 0.34]
        ].forEach(([fx, fy, fz, fw, fh, fd]) => {
          const rim = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), orangeMat);
          rim.position.set(fx, fy, fz);
          g10.add(rim);
        });
        const barGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.32, 6);
        [
          [-0.14, -0.14], [0, -0.14], [0.14, -0.14],
          [-0.14, 0.14],  [0, 0.14],  [0.14, 0.14],
          [-0.14, 0],     [0.14, 0]
        ].forEach(([bx, bz]) => {
          const bar = new THREE.Mesh(barGeo, darkIron);
          bar.position.set(bx, 0.17, bz);
          g10.add(bar);
        });
        this.tileMeshes[10].add(g10);
      }

      // Corner 20 (Rebahan): Cozy Umbrella Parasol & Lounger Cushion
      if (this.tileMeshes[20]) {
        const g20 = new THREE.Group();
        g20.position.set(-0.46, TILE_H / 2, -0.46);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.38, 8), this.brassMat);
        pole.position.y = 0.19;
        const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.12, 8), tealMat);
        canopy.position.y = 0.39;
        const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.14), orangeMat);
        cushion.position.set(0.06, 0.03, 0.08);
        cushion.rotation.y = 0.5;
        g20.add(pole, canopy, cushion);
        this.tileMeshes[20].add(g20);
      }

      // Corner 30 (Damai di Tempat): Razia Traffic Cone + Animated Siren Beacon
      if (this.tileMeshes[30]) {
        const g30 = new THREE.Group();
        g30.position.set(0.46, TILE_H / 2, -0.46);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.25, 12), orangeMat);
        cone.position.set(-0.08, 0.125, 0.06);
        const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.078, 0.045, 12), whiteMat);
        stripe.position.set(-0.08, 0.13, 0.06);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.32, 10), darkIron);
        post.position.set(0.09, 0.16, -0.05);
        this.sirenMat = new THREE.MeshStandardMaterial({
          color: this._lc("#e02438"),
          emissive: this._lc("#ff1e38"),
          emissiveIntensity: 0.7,
          roughness: 0.2
        });
        this.sirenBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), this.sirenMat);
        this.sirenBeacon.position.set(0.09, 0.35, -0.05);
        g30.add(cone, stripe, post, this.sirenBeacon);
        this.tileMeshes[30].add(g30);
      }
    }

    _initLeaderCrown() {
      const crown = new THREE.Group();
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.024, 8, 20), this.brassMat);
      band.rotation.x = Math.PI / 2;
      crown.add(band);
      const spikeGeo = new THREE.ConeGeometry(0.028, 0.095, 6);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(spikeGeo, this.brassMat);
        sp.position.set(Math.cos(ang) * 0.11, 0.055, Math.sin(ang) * 0.11);
        crown.add(sp);
      }
      crown.visible = false;
      this.leaderCrown = crown;
      this.scene.add(crown);
    }

    _initTacticalMarkers() {
      // Pool of 11 subtle diamond pips showing reachable dice landing spots (2..12)
      const pipGeo = new THREE.OctahedronGeometry(0.095, 0);
      for (let k = 0; k < 11; k++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xe5ab31,
          transparent: true,
          opacity: 0.75,
          depthWrite: false
        });
        const m = new THREE.Mesh(pipGeo, mat);
        m.scale.set(1, 0.35, 1);
        m.visible = false;
        this.scene.add(m);
        this.pathMarkers.push(m);
      }

      // Pool of 4 sibling highlight frames when hovering any color-group property
      const glowGeo = new THREE.PlaneGeometry(1, 1);
      for (let k = 0; k < 4; k++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xffd15c,
          transparent: true,
          opacity: 0.28,
          depthWrite: false
        });
        const m = new THREE.Mesh(glowGeo, mat);
        m.rotation.x = -Math.PI / 2;
        m.visible = false;
        this.scene.add(m);
        this.siblingGlows.push(m);
      }
    }

    _initBuildingAssets() {
      // Ruko (Indonesian shophouse): cream body + pitched roof + glowing awning/windows
      this.rukoBodyGeo = new THREE.BoxGeometry(0.165, 0.16, 0.155);
      this.rukoRoofGeo = new THREE.ConeGeometry(0.135, 0.11, 4);
      this.rukoRoofGeo.rotateY(Math.PI / 4);
      this.rukoWinGeo = new THREE.BoxGeometry(0.172, 0.038, 0.092);

      this.rukoBodyMat = new THREE.MeshStandardMaterial({
        color: this._lc("#f4ebd7"),
        roughness: 0.44
      });
      this.rukoRoofMat = new THREE.MeshStandardMaterial({
        color: this._lc("#1f9860"),
        roughness: 0.34,
        metalness: 0.14
      });
      this.windowMat = new THREE.MeshStandardMaterial({
        color: this._lc("#ffe7a8"),
        emissive: this._lc("#ffbe3d"),
        emissiveIntensity: 0.65,
        roughness: 0.18
      });

      // Menara Sultan (Hotel skyscraper): stepped crimson-gold tower + spire
      this.hotelBaseGeo = new THREE.BoxGeometry(0.32, 0.22, 0.22);
      this.hotelMidGeo = new THREE.BoxGeometry(0.23, 0.24, 0.18);
      this.hotelCrownGeo = new THREE.CylinderGeometry(0.018, 0.075, 0.22, 8);

      this.hotelMat = new THREE.MeshPhysicalMaterial({
        color: this._lc("#cc1e30"),
        roughness: 0.26,
        metalness: 0.24,
        clearcoat: 0.7
      });
    }

    _makeDeckTexture(label, sub, bg1, bg2, badge) {
      const c = makeCanvas(256, 360);
      const g = c.getContext("2d");
      const gr = g.createLinearGradient(0, 0, 256, 360);
      gr.addColorStop(0, bg1);
      gr.addColorStop(1, bg2);
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 360);

      // Ornate gold double frame
      g.strokeStyle = "#e6b64c";
      g.lineWidth = 6;
      g.strokeRect(14, 14, 228, 332);
      g.lineWidth = 2;
      g.strokeRect(24, 24, 208, 312);

      // Corner diamonds
      g.fillStyle = "#e6b64c";
      [
        [34, 34],
        [222, 34],
        [34, 326],
        [222, 326]
      ].forEach(([x, y]) => {
        g.beginPath();
        g.moveTo(x, y - 7);
        g.lineTo(x + 7, y);
        g.lineTo(x, y + 7);
        g.lineTo(x - 7, y);
        g.fill();
      });

      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `76px ${EMO_FONT}`;
      g.fillText(badge, 128, 136);

      g.fillStyle = "#fff5dc";
      g.font = "900 28px Georgia,serif";
      g.fillText(label, 128, 228);

      g.fillStyle = "#f2c96b";
      g.font = "700 16px system-ui,sans-serif";
      g.fillText(sub, 128, 266);

      return this._makeTex(c);
    }

    _initCardDecks() {
      const edgeMat = new THREE.MeshStandardMaterial({ color: this._lc("#e9dfc9"), roughness: 0.7 });
      const chanceTop = new THREE.MeshStandardMaterial({
        map: this._makeDeckTexture("KARTU NASIB", "KESEMPATAN", "#a31428", "#5c0916", "🃏"),
        roughness: 0.38
      });
      const chestTop = new THREE.MeshStandardMaterial({
        map: this._makeDeckTexture("DANA RAKYAT", "DANA UMUM", "#146e48", "#0a3b27", "📜"),
        roughness: 0.38
      });

      const stackGeo = new THREE.BoxGeometry(1.18, 0.16, 1.66);

      this.chanceDeck = new THREE.Mesh(stackGeo, [edgeMat, edgeMat, chanceTop, edgeMat, edgeMat, edgeMat]);
      this.chanceDeck.position.set(-2.35, 0.1, 2.2);
      this.chanceDeck.rotation.y = Math.PI / 4;
      this.chanceDeck.castShadow = true;
      this.chanceDeck.receiveShadow = true;
      this.scene.add(this.chanceDeck);

      this.chestDeck = new THREE.Mesh(stackGeo, [edgeMat, edgeMat, chestTop, edgeMat, edgeMat, edgeMat]);
      this.chestDeck.position.set(2.35, 0.1, 2.2);
      this.chestDeck.rotation.y = -Math.PI / 4;
      this.chestDeck.castShadow = true;
      this.chestDeck.receiveShadow = true;
      this.scene.add(this.chestDeck);
    }

    _initPotTray() {
      this.potGroup = new THREE.Group();
      this.potGroup.position.set(0, 0.03, 2.92);
      this.potGroup.visible = false;

      const tray = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.54, 0.06, 28),
        new THREE.MeshStandardMaterial({
          color: this._lc("#271d14"),
          roughness: 0.4,
          metalness: 0.3
        })
      );
      tray.receiveShadow = true;
      this.potGroup.add(tray);

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.48, 0.028, 10, 32),
        this.brassMat
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.035;
      this.potGroup.add(rim);

      this.coinGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.026, 14);
      this.goldCoinMat = new THREE.MeshStandardMaterial({
        color: this._lc("#f4bd3a"),
        roughness: 0.25,
        metalness: 0.75,
        emissive: this._lc("#523600"),
        emissiveIntensity: 0.25
      });
      this.redCoinMat = new THREE.MeshStandardMaterial({
        color: this._lc("#e85858"),
        roughness: 0.35,
        metalness: 0.35,
        emissive: this._lc("#450808"),
        emissiveIntensity: 0.2
      });

      this.scene.add(this.potGroup);
    }

    _syncPotCoins(amount, enabled) {
      if (!this.potGroup) return;
      this.potGroup.visible = !!enabled && amount > 0;
      const targetCount = enabled ? Math.min(28, Math.max(0, Math.ceil(amount / 35))) : 0;

      while (this.potCoins.length < targetCount) {
        const idx = this.potCoins.length;
        const m = new THREE.Mesh(this.coinGeo, this.goldCoinMat);
        const layer = Math.floor(idx / 7);
        const slot = idx % 7;
        const rad = slot === 0 ? 0 : 0.19 + (layer % 2) * 0.04;
        const ang = (slot / 6) * Math.PI * 2 + layer * 0.5;
        m.position.set(
          Math.cos(ang) * rad,
          0.048 + layer * 0.03,
          Math.sin(ang) * rad
        );
        m.rotation.set((Math.random() - 0.5) * 0.12, Math.random() * Math.PI, (Math.random() - 0.5) * 0.12);
        m.castShadow = true;
        this.potGroup.add(m);
        this.potCoins.push(m);
      }
      while (this.potCoins.length > targetCount) {
        const m = this.potCoins.pop();
        this.potGroup.remove(m);
      }
    }

    _makePipTex(val) {
      const c = makeCanvas(256, 256);
      const g = c.getContext("2d");
      const gr = g.createLinearGradient(0, 0, 256, 256);
      gr.addColorStop(0, "#fffdf7");
      gr.addColorStop(1, "#e7dfd0");
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);

      // Subtle inner bevel frame
      g.strokeStyle = "rgba(130, 105, 70, 0.16)";
      g.lineWidth = 8;
      g.strokeRect(10, 10, 236, 236);

      PIP_LAYOUT[val].forEach((k) => {
        const px = 64 + (k % 3) * 64;
        const py = 64 + Math.floor(k / 3) * 64;
        const rad = val === 1 ? 33 : 21;

        // Subtle recessed pit shadow
        g.fillStyle = "rgba(0,0,0,0.18)";
        g.beginPath();
        g.arc(px + 2, py + 2.5, rad, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = val === 1 ? "#c8102e" : "#1c1f2b";
        g.beginPath();
        g.arc(px, py, rad, 0, Math.PI * 2);
        g.fill();
      });

      return this._makeTex(c);
    }

    _paintCenter(mottoIdx, potAmount, potEnabled) {
      const N = 1024;
      const cx = 512;
      const g = this.centerCanvas.getContext("2d");

      // Rich Nusantara lacquered felt tailored to theme
      const gr = g.createRadialGradient(cx, cx * 0.88, 60, cx, cx, 740);
      if (this.theme === "sunset") {
        gr.addColorStop(0, "#4e221d");
        gr.addColorStop(0.62, "#2c1312");
        gr.addColorStop(1, "#16090a");
      } else if (this.theme === "light") {
        gr.addColorStop(0, "#1c3847");
        gr.addColorStop(0.65, "#122633");
        gr.addColorStop(1, "#0b1822");
      } else {
        gr.addColorStop(0, "#1b3345");
        gr.addColorStop(0.62, "#10202d");
        gr.addColorStop(1, "#09121b");
      }
      g.fillStyle = gr;
      g.fillRect(0, 0, N, N);

      // Authentic Batik Kawung geometric subtle gold watermark
      g.save();
      g.strokeStyle = "rgba(226, 179, 78, 0.09)";
      g.lineWidth = 1.6;
      const step = 68;
      for (let y = 0; y <= N + step; y += step) {
        for (let x = 0; x <= N + step; x += step) {
          for (let a = 0; a < 4; a++) {
            const ang = (a * Math.PI) / 2 + Math.PI / 4;
            g.beginPath();
            g.ellipse(
              x + Math.cos(ang) * 16,
              y + Math.sin(ang) * 16,
              15,
              7,
              ang,
              0,
              Math.PI * 2
            );
            g.stroke();
          }
          g.beginPath();
          g.arc(x, y, 3, 0, Math.PI * 2);
          g.stroke();
        }
      }
      g.restore();

      // Elegant double-line gold architectural corner border
      g.strokeStyle = "rgba(226, 179, 78, 0.34)";
      g.lineWidth = 4;
      g.strokeRect(28, 28, N - 56, N - 56);
      g.lineWidth = 1.5;
      g.strokeRect(42, 42, N - 84, N - 84);

      // Subtle Nusantara Sunburst Crest behind title
      g.save();
      g.translate(cx, 175);
      g.strokeStyle = "rgba(226, 179, 78, 0.22)";
      g.lineWidth = 2;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        g.beginPath();
        g.moveTo(Math.cos(ang) * 40, Math.sin(ang) * 40);
        g.lineTo(Math.cos(ang) * 86, Math.sin(ang) * 86);
        g.stroke();
      }
      g.restore();

      // Main Title: MONOPOLI NUSANTARA
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      g.font = "900 132px Georgia,serif";
      g.fillStyle = "rgba(150, 14, 30, 0.85)";
      g.fillText("MONOPOLI", cx + 5, 224);
      g.fillStyle = "#f2c356";
      g.fillText("MONOPOLI", cx, 218);

      // Tracked NUSANTARA subtitle
      g.fillStyle = "#f7f1e3";
      g.font = "800 62px Georgia,serif";
      const subText = "N U S A N T A R A";
      g.fillText(subText, cx, 294);

      // Garuda Red-White Ribbon
      g.fillStyle = "#c8102e";
      g.fillRect(cx - 240, 316, 480, 9);
      g.fillStyle = "#f7f1e3";
      g.fillRect(cx - 240, 325, 480, 9);

      // Rotating Satirical Motto
      g.font = "italic 600 34px system-ui,sans-serif";
      g.fillStyle = "#d9cfa8";
      g.fillText("“" + MOTTOS[mottoIdx % MOTTOS.length] + "”", cx, 376);

      // Subtle Dice Arena Circle in the middle
      g.save();
      g.strokeStyle = "rgba(226, 179, 78, 0.16)";
      g.lineWidth = 3;
      g.setLineDash([12, 10]);
      g.beginPath();
      g.arc(cx, 572, 148, 0, Math.PI * 2);
      g.stroke();
      g.restore();

      // Dana Rebahan Jackpot Plaque if enabled
      if (potEnabled) {
        g.save();
        g.fillStyle = "rgba(10, 18, 28, 0.65)";
        g.strokeStyle = "rgba(226, 179, 78, 0.55)";
        g.lineWidth = 2.5;
        const bx = cx - 170;
        const by = 672;
        const bw = 340;
        const bh = 74;
        const br = 16;
        g.beginPath();
        if (typeof g.roundRect === "function") {
          g.roundRect(bx, by, bw, bh, br);
        } else {
          g.moveTo(bx + br, by);
          g.lineTo(bx + bw - br, by);
          g.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
          g.lineTo(bx + bw, by + bh - br);
          g.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
          g.lineTo(bx + br, by + bh);
          g.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
          g.lineTo(bx, by + br);
          g.quadraticCurveTo(bx, by, bx + br, by);
          g.closePath();
        }
        g.fill();
        g.stroke();

        g.fillStyle = "#d9c9a2";
        g.font = "700 18px system-ui,sans-serif";
        g.fillText("DANA REBAHAN JACKPOT", cx, by + 27);

        g.fillStyle = "#ffd15c";
        g.font = "900 30px Georgia,serif";
        g.fillText("Rp" + Math.round(potAmount || 0).toLocaleString("id-ID") + " jt", cx, by + 60);
        g.restore();
      }

      // Bottom Edition Stamp
      g.fillStyle = "rgba(232, 192, 102, 0.82)";
      g.font = "700 26px system-ui,sans-serif";
      g.fillText("E D I S I   S A M B A T   N A S I O N A L", cx, 956);

      if (this.centerTex) this.centerTex.needsUpdate = true;
    }

    _paintTile(i, owner, houses, mortgaged) {
      const t = TILES[i];
      const r = tileRect(i);
      const scale = 3.4;
      const cn = this.tileTex[i].image;
      cn.width = Math.round(r.w * scale);
      cn.height = Math.round(r.h * scale);

      const g = cn.getContext("2d");
      g.scale(scale, scale);

      // Warm parchment base
      let base = CORNER_TINTS[t.type] || "#f5eedc";
      if (t.type === "chance") base = "#fce3c6";
      else if (t.type === "chest") base = "#d6efe2";
      else if (t.type === "tax") base = "#f7dad7";

      const tileTint = owner ? mixHex(base, owner.color, 0.22) : base;
      const finalTint = mortgaged ? mixHex(tileTint, "#7e766b", 0.36) : tileTint;

      const gr = g.createLinearGradient(0, 0, 0, r.h);
      gr.addColorStop(0, mixHex(finalTint, "#ffffff", 0.38));
      gr.addColorStop(1, finalTint);
      g.fillStyle = gr;
      g.fillRect(0, 0, r.w, r.h);

      // Color group header strip for properties
      let x0 = 0, y0 = 0, cw = r.w, ch = r.h;
      const grp = t.group && GROUPS[t.group];
      const bandH = CORNER * 0.21;

      if (t.type === "prop" && grp) {
        const cTop = mixHex(grp.color, "#ffffff", 0.14);
        let bgr;
        if (r.side === 1) {
          bgr = g.createLinearGradient(0, 0, 0, bandH);
          bgr.addColorStop(0, cTop);
          bgr.addColorStop(1, grp.color);
          g.fillStyle = bgr;
          g.fillRect(0, 0, r.w, bandH);
          g.fillStyle = "rgba(0,0,0,0.22)";
          g.fillRect(0, bandH - 1.5, r.w, 1.5);
          y0 = bandH;
          ch -= bandH;
        } else if (r.side === 2) {
          bgr = g.createLinearGradient(r.w - bandH, 0, r.w, 0);
          bgr.addColorStop(0, grp.color);
          bgr.addColorStop(1, cTop);
          g.fillStyle = bgr;
          g.fillRect(r.w - bandH, 0, bandH, r.h);
          g.fillStyle = "rgba(0,0,0,0.22)";
          g.fillRect(r.w - bandH, 0, 1.5, r.h);
          cw -= bandH;
        } else if (r.side === 3) {
          bgr = g.createLinearGradient(0, r.h - bandH, 0, r.h);
          bgr.addColorStop(0, grp.color);
          bgr.addColorStop(1, cTop);
          g.fillStyle = bgr;
          g.fillRect(0, r.h - bandH, r.w, bandH);
          g.fillStyle = "rgba(0,0,0,0.22)";
          g.fillRect(0, r.h - bandH, r.w, 1.5);
          ch -= bandH;
        } else if (r.side === 4) {
          bgr = g.createLinearGradient(0, 0, bandH, 0);
          bgr.addColorStop(0, cTop);
          bgr.addColorStop(1, grp.color);
          g.fillStyle = bgr;
          g.fillRect(0, 0, bandH, r.h);
          g.fillStyle = "rgba(0,0,0,0.22)";
          g.fillRect(bandH - 1.5, 0, 1.5, r.h);
          x0 = bandH;
          cw -= bandH;
        }
      }

      // Typography & Icon layout
      const isCorner = r.side === 0;
      const maxW = cw - 10;
      let fs = isCorner ? 14.5 : 11.2;
      g.font = `800 ${fs}px "Plus Jakarta Sans","Segoe UI",system-ui,sans-serif`;

      const words = t.name.split(" ");
      const longestW = Math.max(...words.map((w) => g.measureText(w).width));
      if (longestW > maxW) fs *= maxW / longestW;
      const nameFont = `800 ${fs}px "Plus Jakarta Sans","Segoe UI",system-ui,sans-serif`;
      g.font = nameFont;

      const lines = [];
      let curLine = "";
      words.forEach((word) => {
        const test = curLine ? curLine + " " + word : word;
        if (curLine && g.measureText(test).width > maxW) {
          lines.push(curLine);
          curLine = word;
        } else {
          curLine = test;
        }
      });
      lines.push(curLine);

      const emojiSize = Math.min(cw * 0.3, ch * 0.26) * (isCorner ? 1.24 : 1.0);
      const cx = x0 + cw / 2;
      let y = y0 + (isCorner ? 10 : 5);

      g.textAlign = "center";
      g.textBaseline = "top";
      g.fillStyle = "#221a12";
      g.font = `${emojiSize}px ${EMO_FONT}`;
      g.fillText(t.icon, cx, y);
      y += emojiSize * 1.06;

      g.font = nameFont;
      lines.forEach((ln) => {
        g.fillText(ln, cx, y);
        y += fs * 1.08;
      });

      // Price or GO reward badge
      if (t.price) {
        g.fillStyle = t.type === "tax" ? "#a61c24" : "#5e4a22";
        g.font = `700 ${Math.max(9.5, fs * 0.92)}px "JetBrains Mono",monospace,sans-serif`;
        g.fillText((t.type === "tax" ? "-" : "Rp") + t.price + "jt", cx, y + 1);
      } else if (t.type === "go") {
        g.fillStyle = "#17693e";
        g.font = `800 11px "JetBrains Mono",monospace,sans-serif`;
        g.fillText("+Rp200jt", cx, y + 2);
      }

      // Owner Wax Seal Indicator
      if (owner) {
        const ox = x0 + cw - 10;
        const oy = y0 + 10;
        g.fillStyle = owner.color;
        g.strokeStyle = "#fffaf0";
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(ox, oy, 6.2, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }

      // Mortgaged Diagonal Stamp
      if (mortgaged) {
        g.save();
        g.translate(x0 + cw / 2, y0 + ch / 2);
        g.rotate(-0.34);
        g.fillStyle = "rgba(182, 22, 34, 0.88)";
        g.fillRect(-cw * 0.42, -9, cw * 0.84, 18);
        g.strokeStyle = "#fff5e6";
        g.lineWidth = 1;
        g.strokeRect(-cw * 0.42, -9, cw * 0.84, 18);
        g.fillStyle = "#ffffff";
        g.font = "900 10px system-ui,sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("DIGADAI", 0, 0.5);
        g.restore();
      }

      // Subtle crisp border
      g.strokeStyle = "rgba(65, 45, 20, 0.28)";
      g.lineWidth = 1.2;
      g.strokeRect(0.6, 0.6, r.w - 1.2, r.h - 1.2);

      this.tileTex[i].needsUpdate = true;
    }

    _syncBuildings(tileId, count) {
      const grp = this.buildingGroups[tileId];
      if (!grp) return;
      while (grp.children.length) grp.remove(grp.children[0]);
      if (!count || count <= 0) return;

      const r = tileRect(tileId);
      const bandH = CORNER * 0.21 * KW;
      const w3 = r.w * KW - 0.026;
      const h3 = r.h * KW - 0.026;

      // Compute anchor offset along the color band facing center
      let bx = 0, bz = 0, rotY = 0;
      if (r.side === 1) { bz = -h3 / 2 + bandH * 0.52; rotY = 0; }
      else if (r.side === 2) { bx = w3 / 2 - bandH * 0.52; rotY = Math.PI / 2; }
      else if (r.side === 3) { bz = h3 / 2 - bandH * 0.52; rotY = Math.PI; }
      else if (r.side === 4) { bx = -w3 / 2 + bandH * 0.52; rotY = -Math.PI / 2; }

      const holder = new THREE.Group();
      holder.position.set(bx, 0, bz);
      holder.rotation.y = rotY;
      holder.userData.popT = 0;

      if (count >= 5) {
        // Menara Sultan (Hotel)
        const hotel = new THREE.Group();
        const b1 = new THREE.Mesh(this.hotelBaseGeo, this.hotelMat);
        b1.position.y = 0.11;
        b1.castShadow = true;
        hotel.add(b1);

        const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.328, 0.045, 0.228), this.windowMat);
        w1.position.y = 0.13;
        hotel.add(w1);

        const b2 = new THREE.Mesh(this.hotelMidGeo, this.hotelMat);
        b2.position.y = 0.33;
        b2.castShadow = true;
        hotel.add(b2);

        const w2 = new THREE.Mesh(new THREE.BoxGeometry(0.238, 0.045, 0.188), this.windowMat);
        w2.position.y = 0.35;
        hotel.add(w2);

        const crown = new THREE.Mesh(this.hotelCrownGeo, this.brassMat);
        crown.position.y = 0.55;
        crown.castShadow = true;
        hotel.add(crown);

        holder.add(hotel);
      } else {
        // 1 to 4 Ruko shophouses spaced cleanly
        const span = Math.min(w3, h3) * 0.72;
        for (let k = 0; k < count; k++) {
          const frac = count === 1 ? 0 : (k / (count - 1) - 0.5);
          const ruko = new THREE.Group();
          ruko.position.x = frac * span;

          const body = new THREE.Mesh(this.rukoBodyGeo, this.rukoBodyMat);
          body.position.y = 0.08;
          body.castShadow = true;
          ruko.add(body);

          const win = new THREE.Mesh(this.rukoWinGeo, this.windowMat);
          win.position.y = 0.095;
          ruko.add(win);

          const roof = new THREE.Mesh(this.rukoRoofGeo, this.rukoRoofMat);
          roof.position.y = 0.21;
          roof.castShadow = true;
          ruko.add(roof);

          holder.add(ruko);
        }
      }

      grp.add(holder);
    }

    _createPawnMesh(player) {
      const root = new THREE.Group();
      const body = new THREE.Group();

      const mainMat = new THREE.MeshPhysicalMaterial({
        color: this._lc(player.color),
        roughness: 0.26,
        metalness: 0.22,
        clearcoat: 0.8,
        clearcoatRoughness: 0.15
      });
      const accentMat = this.brassMat;
      const darkMat = new THREE.MeshStandardMaterial({
        color: this._lc("#1a1e29"),
        roughness: 0.35,
        metalness: 0.4
      });
      const whiteMat = new THREE.MeshStandardMaterial({
        color: this._lc("#f7f1e3"),
        roughness: 0.32
      });

      // Luxury brushed brass circular pedestal base for every pawn
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.065, 24), accentMat);
      ped.position.y = 0.0325;
      ped.castShadow = true;
      body.add(ped);

      const tok = player.token || "monas";
      if (tok === "monas") {
        // Iconic Monas obelisk + viewing cup + golden flame!
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.085, 0.1, 4), whiteMat);
        cup.rotation.y = Math.PI / 4;
        cup.position.y = 0.11;
        cup.castShadow = true;
        body.add(cup);

        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.062, 0.38, 4), mainMat);
        shaft.rotation.y = Math.PI / 4;
        shaft.position.y = 0.35;
        shaft.castShadow = true;
        body.add(shaft);

        const deck = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.11), whiteMat);
        deck.position.y = 0.55;
        body.add(deck);

        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.15, 10), accentMat);
        flame.position.y = 0.64;
        flame.castShadow = true;
        body.add(flame);
      } else if (tok === "ojol") {
        // Stylized Ojol Helmet with dark visor & top racing stripe
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 16), darkMat);
        neck.position.y = 0.13;
        body.add(neck);

        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.175, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.66), mainMat);
        dome.position.y = 0.27;
        dome.castShadow = true;
        body.add(dome);

        const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.182, 0.095, 18, 1, false, -0.8, 1.6), darkMat);
        visor.position.y = 0.25;
        body.add(visor);

        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.018, 8, 18, Math.PI), accentMat);
        stripe.rotation.y = Math.PI / 2;
        stripe.position.y = 0.27;
        body.add(stripe);
      } else if (tok === "peci") {
        // Nusantara Velvet Peci on pedestal with golden Garuda crest pin
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 0.18, 16), mainMat);
        col.position.y = 0.15;
        col.castShadow = true;
        body.add(col);

        const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.23, 22), darkMat);
        hat.scale.set(1.15, 1, 0.78);
        hat.position.y = 0.36;
        hat.castShadow = true;
        body.add(hat);

        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.166, 0.168, 0.045, 22), mainMat);
        band.scale.set(1.15, 1, 0.78);
        band.position.y = 0.27;
        body.add(band);

        const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), accentMat);
        pin.position.set(0.08, 0.4, 0.13);
        body.add(pin);
      } else if (tok === "kopi") {
        // Ceramic Kopi Gula Aren cup with handle & creamy swirl
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.115, 0.34, 22), mainMat);
        cup.position.y = 0.235;
        cup.castShadow = true;
        body.add(cup);

        const crema = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.03, 20), whiteMat);
        crema.position.y = 0.405;
        body.add(crema);

        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.024, 10, 18, Math.PI), accentMat);
        handle.rotation.z = -Math.PI / 2;
        handle.position.set(0.14, 0.25, 0);
        body.add(handle);
      } else if (tok === "roket") {
        // Startup Unicorn Retro Rocket
        const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.34, 18), mainMat);
        fus.position.y = 0.26;
        fus.castShadow = true;
        body.add(fus);

        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.2, 18), accentMat);
        nose.position.y = 0.53;
        nose.castShadow = true;
        body.add(nose);

        const win = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), whiteMat);
        win.position.set(0, 0.32, 0.085);
        body.add(win);

        for (let f = 0; f < 3; f++) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.15, 0.12), accentMat);
          const ang = (f / 3) * Math.PI * 2;
          fin.position.set(Math.sin(ang) * 0.11, 0.16, Math.cos(ang) * 0.11);
          fin.rotation.y = ang;
          body.add(fin);
        }
      } else {
        // Batu Akik / Royal Faceted Gem
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 0.22, 12), accentMat);
        stem.position.y = 0.17;
        body.add(stem);

        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), mainMat);
        gem.scale.set(1, 1.35, 1);
        gem.position.y = 0.44;
        gem.castShadow = true;
        body.add(gem);
      }

      root.add(body);

      // Clean floating emoji badge sprite
      const c = makeCanvas(128, 128);
      const q = c.getContext("2d");
      q.fillStyle = player.color;
      q.beginPath();
      q.arc(64, 64, 54, 0, Math.PI * 2);
      q.fill();
      q.lineWidth = 7;
      q.strokeStyle = "#fffaf0";
      q.stroke();
      q.font = `56px ${EMO_FONT}`;
      q.textAlign = "center";
      q.textBaseline = "middle";
      q.fillText(player.emoji, 64, 68);

      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this._makeTex(c), depthTest: false, transparent: true })
      );
      sprite.renderOrder = 10;
      sprite.position.y = 0.96;
      root.add(sprite);

      // Subtle active player halo ring at base
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.21, 0.27, 28),
        new THREE.MeshBasicMaterial({
          color: this._lc(player.color),
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.015;
      ring.visible = false;
      root.add(ring);

      root.userData = { body, sprite, ring };
      this.scene.add(root);
      return root;
    }

    // ---------- Public Control API ----------

    setTheme(theme) {
      this.theme = theme === "light" ? "light" : theme === "sunset" ? "sunset" : "dark";
      if (!this.ready) return;

      if (this.theme === "light") {
        this.hemiLight.color.setHex(0xffffff);
        this.hemiLight.groundColor.setHex(0x8a7961);
        this.hemiLight.intensity = 1.08;
        this.sunLight.color.setHex(0xfff7e6);
        this.sunLight.intensity = 1.25;
        this.rimLight.color.setHex(0x8ac4eb);
        this.rimLight.intensity = 0.32;
        this.warmLight.intensity = 0.32;
        this.dustMat.opacity = 0.12;
        this.lanternFlames.forEach((f) => (f.mesh.visible = false));
        if (this.tableMat) this.tableMat.opacity = 0.45;
      } else if (this.theme === "sunset") {
        this.hemiLight.color.setHex(0xffd4a8);
        this.hemiLight.groundColor.setHex(0x3a1c1a);
        this.hemiLight.intensity = 0.95;
        this.sunLight.color.setHex(0xffa75e);
        this.sunLight.intensity = 1.38;
        this.rimLight.color.setHex(0xe86b58);
        this.rimLight.intensity = 1.15;
        this.warmLight.intensity = 0.95;
        this.dustMat.opacity = 0.5;
        this.lanternFlames.forEach((f) => (f.mesh.visible = true));
        if (this.tableMat) this.tableMat.opacity = 0.95;
      } else {
        this.hemiLight.color.setHex(0xfff4e0);
        this.hemiLight.groundColor.setHex(0x1b2636);
        this.hemiLight.intensity = 0.9;
        this.sunLight.color.setHex(0xfff1d6);
        this.sunLight.intensity = 1.25;
        this.rimLight.color.setHex(0x5ea3d6);
        this.rimLight.intensity = 0.95;
        this.warmLight.intensity = 0.72;
        this.dustMat.opacity = 0.42;
        this.lanternFlames.forEach((f) => (f.mesh.visible = true));
        if (this.tableMat) this.tableMat.opacity = 0.9;
      }

      const st = this.stateRef;
      this._paintCenter(
        Math.max(0, this.mottoIndex),
        st ? st.freeParkingPot : 0,
        st ? !!st.rules.freeParkingPot : false
      );
    }

    syncState(state) {
      this.stateRef = state;
      if (!this.ready || !state) return;

      // Sync pawn pool
      const validIds = new Set(state.players.map((p) => p.id));
      for (const [pid, mesh] of this.pawnMeshes.entries()) {
        if (!validIds.has(pid)) {
          this.scene.remove(mesh);
          this.pawnMeshes.delete(pid);
        }
      }
      state.players.forEach((p) => {
        if (!this.pawnMeshes.has(p.id)) {
          this.pawnMeshes.set(p.id, this._createPawnMesh(p));
        }
      });

      this._syncPotCoins(state.freeParkingPot, state.rules.freeParkingPot);
    }

    resetForNewGame() {
      this.introT0 = performance.now();
      for (const mesh of this.pawnMeshes.values()) this.scene.remove(mesh);
      this.pawnMeshes.clear();
      this.tileKey.fill("");
      this.tileLift.fill(0);
      this.tileVel.fill(0);
      this.leaderId = -1;
      this.focusTarget = null;
      this.sirenTimer = 0;
      for (let i = 0; i < 40; i++) {
        this._syncBuildings(i, 0);
      }
      this.cam.ambientOrbit = false;
      this.cam.az = 1.15;
      this.cam.po = 0.25;
      this.cam.zoom = 1.48;
      this.setCameraPreset("iso");
    }

    setLobbyMode(inLobby) {
      this.cam.ambientOrbit = !!inLobby;
      if (inLobby) {
        this.cam.tpo = 0.78;
        this.cam.tz = 1.24;
      }
    }

    setLeaderId(playerId) {
      this.leaderId = typeof playerId === "number" ? playerId : -1;
    }

    focusTile(tileIndex, durationMs) {
      if (!this.ready || tileIndex < 0 || tileIndex >= 40) return;
      const [X, Y] = tileCenter(tileIndex);
      this.focusTarget = {
        x: wx(X) * 0.42,
        z: wx(Y) * 0.42,
        until: performance.now() + (durationMs || 1500)
      };
    }

    triggerSiren(durationSec) {
      this.sirenTimer = Math.max(this.sirenTimer, durationSec || 3.2);
    }

    setCameraPreset(key) {
      const p = CAM_PRESETS[key] || CAM_PRESETS.iso;
      this.presetIdx = Math.max(0, PRESET_ORDER.indexOf(key));
      this.cam.taz = p.az;
      this.cam.tpo = p.po;
      this.cam.tz = p.zoom;
      return p.label;
    }

    cycleCameraPreset() {
      this.presetIdx = (this.presetIdx + 1) % PRESET_ORDER.length;
      return this.setCameraPreset(PRESET_ORDER[this.presetIdx]);
    }

    resetCamera() {
      this.focusTarget = null;
      return this.setCameraPreset("iso");
    }

    shake(mag) {
      this.shakeMag = Math.max(this.shakeMag, mag || 0.22);
    }

    spawnSpeech(text, borderColor, tileIndex) {
      if (!this.ready || !text) return;
      const [X, Y] = tileCenter(tileIndex);
      const cn = makeCanvas(640, 128);
      const g = cn.getContext("2d");

      g.font = '700 34px "Plus Jakarta Sans",system-ui,sans-serif';
      const w = Math.min(600, Math.max(220, g.measureText(text).width + 64));
      const x = (640 - w) / 2;
      const y = 24;
      const h = 76;
      const r = 34;

      g.fillStyle = "rgba(14, 22, 32, 0.92)";
      g.strokeStyle = borderColor || "#e5ab31";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(x + r, y);
      g.lineTo(x + w - r, y);
      g.quadraticCurveTo(x + w, y, x + w, y + r);
      g.lineTo(x + w, y + h - r);
      g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      g.lineTo(x + r, y + h);
      g.quadraticCurveTo(x, y + h, x, y + h - r);
      g.lineTo(x, y + r);
      g.quadraticCurveTo(x, y, x + r, y);
      g.closePath();
      g.fill();
      g.stroke();

      g.fillStyle = "#f7f1e3";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 320, y + h / 2 + 1);

      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this._makeTex(cn),
          depthTest: false,
          transparent: true
        })
      );
      sp.scale.set(2.55, 0.51, 1);
      sp.renderOrder = 15;
      const yPos = TOP + (this.tileLift[tileIndex] || 0) + 1.48;
      sp.position.set(wx(X), yPos, wx(Y));
      this.scene.add(sp);
      this.popups.push({ sp, t: 0, tileIndex, y: yPos, maxT: 2.35, baseW: 2.55, baseH: 0.51 });
    }

    spawnPopup(text, color, tileIndex) {
      if (!this.ready) return;
      const [X, Y] = tileCenter(tileIndex);
      const stackN = this.popups.filter((q) => q.tileIndex === tileIndex).length;

      const cn = makeCanvas(512, 128);
      const g = cn.getContext("2d");
      g.font = '900 72px "Plus Jakarta Sans",system-ui,sans-serif';
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 14;
      g.lineJoin = "round";
      g.strokeStyle = "rgba(8, 12, 18, 0.86)";
      g.strokeText(text, 256, 64);
      g.fillStyle = color;
      g.fillText(text, 256, 64);

      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this._makeTex(cn),
          depthTest: false,
          transparent: true
        })
      );
      sp.scale.set(1.75, 0.44, 1);
      sp.renderOrder = 14;
      const y = TOP + (this.tileLift[tileIndex] || 0) + 1.05 + stackN * 0.44;
      sp.position.set(wx(X), y, wx(Y));
      this.scene.add(sp);
      this.popups.push({ sp, t: 0, tileIndex, y });
    }

    spawnCoinBurst(tileIndex, isPositive, amount) {
      if (!this.ready) return;
      const [X, Y] = tileCenter(tileIndex);
      const mat = isPositive ? this.goldCoinMat : this.redCoinMat;
      const count = Math.min(20, Math.max(5, Math.round(Math.abs(amount) / 14) + 4));

      for (let k = 0; k < count; k++) {
        const m = new THREE.Mesh(this.coinGeo, mat);
        m.position.set(wx(X), TOP + (this.tileLift[tileIndex] || 0) + 0.25, wx(Y));
        m.castShadow = true;
        this.scene.add(m);
        this.coins.push({
          m,
          vx: (Math.random() - 0.5) * 3.4,
          vy: 2.8 + Math.random() * 3.2,
          vz: (Math.random() - 0.5) * 3.4,
          life: 1.5,
          spin: (Math.random() - 0.5) * 22
        });
      }
    }

    spawnLandingRing(tileIndex, colorHex) {
      if (!this.ready) return;
      const [X, Y] = tileCenter(tileIndex);
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.24, 24),
        new THREE.MeshBasicMaterial({
          color: this._lc(colorHex || "#f2c356"),
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(wx(X), TOP + (this.tileLift[tileIndex] || 0) + 0.03, wx(Y));
      this.scene.add(mesh);
      this.rings.push({ mesh, t: 0 });
    }

    spawnConfetti(count) {
      if (!this.ready) return;
      const palette = ["#f2c356", "#d93b47", "#20a86b", "#2d9cdb", "#fff4dc"];
      const geo = new THREE.PlaneGeometry(0.16, 0.09);
      const n = count || 70;
      for (let i = 0; i < n; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: palette[i % palette.length],
          side: THREE.DoubleSide
        });
        const m = new THREE.Mesh(geo, mat);
        m.position.set((Math.random() - 0.5) * 5, 3.8 + Math.random() * 3.5, (Math.random() - 0.5) * 5);
        this.scene.add(m);
        this.confetti.push({
          m,
          vx: (Math.random() - 0.5) * 2.4,
          vy: -0.6 - Math.random() * 1.4,
          vz: (Math.random() - 0.5) * 2.4,
          rx: (Math.random() - 0.5) * 8,
          ry: (Math.random() - 0.5) * 8,
          life: 3.2 + Math.random() * 1.4
        });
      }
    }

    animateCardDraw(deckType) {
      if (!this.ready) return;
      if (this.flyingCard) {
        this.scene.remove(this.flyingCard.mesh);
        this.flyingCard = null;
      }
      const src = deckType === "chest" ? this.chestDeck : this.chanceDeck;
      if (!src) return;

      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.16, 0.025, 1.64),
        src.material
      );
      mesh.position.copy(src.position);
      mesh.position.y += 0.1;
      mesh.rotation.copy(src.rotation);
      this.scene.add(mesh);

      this.flyingCard = {
        mesh,
        startPos: mesh.position.clone(),
        startRotY: mesh.rotation.y,
        t: 0
      };
    }

    animateDiceRoll(d1, d2, speedMult) {
      if (!this.ready) {
        this.diceState.a = d1;
        this.diceState.b = d2;
        return Promise.resolve();
      }
      this.diceState.v = [d1, d2];
      this.diceState.p = 0;
      this.diceState.bouncesFired = [0, 0];
      this.diceState.spin = [0, 1].map(() => ({
        ax: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        turns: (3 + Math.random() * 2.5) * Math.PI * 2 * (Math.random() < 0.5 ? -1 : 1),
        yaw: (Math.random() - 0.5) * 1.6
      }));

      MP.Audio.diceShake();
      const dur = Math.round(1080 / (speedMult || 1));

      return new Promise((resolve) => {
        const t0 = performance.now();
        const step = (now) => {
          const t = Math.min(1, (now - t0) / dur);
          this.diceState.p = t;

          // Trigger tactile wood bounce foley at bounce contacts
          if (t > 0.34 && this.diceState.bouncesFired[0] === 0) {
            this.diceState.bouncesFired[0] = 1;
            MP.Audio.diceBounce(0.92);
          }
          if (t > 0.67 && this.diceState.bouncesFired[1] === 0) {
            this.diceState.bouncesFired[1] = 1;
            MP.Audio.diceBounce(0.5);
          }

          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            this.diceState.p = 1;
            this.diceState.a = d1;
            this.diceState.b = d2;
            MP.Audio.diceBounce(0.28);
            resolve();
          }
        };
        requestAnimationFrame(step);
      });
    }

    _updateDice() {
      const t = this.diceState.p;
      const ease = 1 - Math.pow(1 - t, 3);
      const half = 0.38;
      const rad = 0.13;

      this.diceMeshes.forEach((m, k) => {
        const sp = this.diceState.spin[k];
        const side = k === 0 ? -1 : 1;

        this._qy.setFromAxisAngle(this._up, sp.yaw).multiply(this.faceQuats[this.diceState.v[k]]);
        this._qs.setFromAxisAngle(sp.ax, (1 - ease) * sp.turns);
        m.quaternion.copy(this._qs.multiply(this._qy));

        this._m4.makeRotationFromQuaternion(m.quaternion);
        const el = this._m4.elements;
        const ext = (half - rad) * (Math.abs(el[1]) + Math.abs(el[5]) + Math.abs(el[9])) + rad;
        const bounce = Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t) * 1.25 + Math.pow(1 - t, 2) * 1.7;

        m.position.set(
          side * 0.68 + side * 2.35 * (1 - ease),
          0.02 + ext + bounce,
          0.56 + 2.85 * (1 - ease)
        );
      });
    }

    _isStaticModalOpen() {
      const ids = ["manage-modal", "trade-modal", "rules-modal", "player-modal"];
      for (let i = 0; i < ids.length; i++) {
        const el = document.getElementById(ids[i]);
        if (el && !el.hidden) return true;
      }
      return false;
    }

    _loop(now) {
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000 || 0.016);
      this.lastFrame = now;
      if (this.ready && !document.hidden && !this._isStaticModalOpen()) {
        this._renderFrame(now, dt);
      }
      this.rafId = requestAnimationFrame((n) => this._loop(n));
    }

    _renderFrame(now, dt) {
      const st = this.stateRef;
      const it = (now - this.introT0) / 1000;
      const ke = 1 - Math.exp(-dt * 5.2);

      // Gentle ambient orbit in lobby; responsive spring camera during gameplay
      if (this.cam.ambientOrbit && (!this.drag || !this.drag.moved)) {
        this.cam.taz += dt * 0.14;
      }

      this.cam.az += (this.cam.taz - this.cam.az) * ke;
      this.cam.po += (this.cam.tpo - this.cam.po) * ke;
      this.cam.zoom += (this.cam.tz - this.cam.zoom) * ke;

      // Subtle camera focus tracking (moving pawn or dramatic focusTile)
      let mover = st && st.players ? st.players.find((p) => p.animPos) : null;
      let targetFx = 0;
      let targetFz = 0;
      if (!this.cam.ambientOrbit) {
        if (mover) {
          targetFx = wx(mover.animPos.x) * 0.36;
          targetFz = wx(mover.animPos.y) * 0.36;
        } else if (this.focusTarget && now < this.focusTarget.until && (!this.drag || !this.drag.moved)) {
          targetFx = this.focusTarget.x;
          targetFz = this.focusTarget.z;
        }
      }
      this.cam.fx += (targetFx - this.cam.fx) * ke * 0.65;
      this.cam.fz += (targetFz - this.cam.fz) * ke * 0.65;

      // Smooth frustum offset when desktop split-lobby drawer sits on the right
      const wantOffset = this.cam.ambientOrbit && global.innerWidth >= 1024 ? Math.round(this.vw * 0.165) : 0;
      if (this._curViewOff === undefined) {
        this._curViewOff = wantOffset;
        if (wantOffset > 0) this.camera.setViewOffset(this.vw, this.vh, wantOffset, 0, this.vw, this.vh);
      } else if (Math.abs(wantOffset - this._curViewOff) > 0.5) {
        this._curViewOff += (wantOffset - this._curViewOff) * ke;
        if (Math.abs(this._curViewOff) < 0.8 && wantOffset === 0) {
          this._curViewOff = 0;
          this.camera.clearViewOffset();
        } else {
          this.camera.setViewOffset(this.vw, this.vh, this._curViewOff, 0, this.vw, this.vh);
        }
      }

      // Camera shake decay
      let sx = 0, sy = 0;
      if (this.shakeMag > 0.002) {
        sx = (Math.random() - 0.5) * this.shakeMag;
        sy = (Math.random() - 0.5) * this.shakeMag;
        this.shakeMag *= Math.exp(-dt * 9);
      } else {
        this.shakeMag = 0;
      }

      const asp = this.vw / this.vh;
      const baseR = Math.max(19.6, 22.8 / asp) * this.cam.zoom;
      const idleSway = this.drag && this.drag.moved ? 0 : Math.sin(now / 3800) * 0.018;
      const az = this.cam.az + idleSway;
      const sp = Math.sin(this.cam.po);

      this.camera.position.set(
        this.cam.fx + baseR * sp * Math.sin(az) + sx,
        baseR * Math.cos(this.cam.po) + sy,
        this.cam.fz + baseR * sp * Math.cos(az)
      );
      this.camera.lookAt(this.cam.fx, 0, this.cam.fz);

      // Flickering warm brass corner candle bowls
      this.lanternFlames.forEach((f) => {
        if (!f.mesh.visible) return;
        const flick = 0.88 + 0.16 * Math.sin(now / 150 + f.phase) + 0.08 * Math.cos(now / 73 + f.phase * 2);
        f.mesh.scale.set(0.86 * flick, 1.35 * flick, 0.86 * flick);
        f.mat.opacity = 0.78 + 0.2 * flick;
      });

      // Police Razia siren beacon animation on corner tile 30
      if (this.sirenMat) {
        if (this.sirenTimer > 0) {
          this.sirenTimer = Math.max(0, this.sirenTimer - dt);
          const redPhase = Math.floor(now / 120) % 2 === 0;
          this.sirenMat.color.setHex(redPhase ? 0xff1e38 : 0x268cff);
          this.sirenMat.emissive.setHex(redPhase ? 0xff1e38 : 0x268cff);
          this.sirenMat.emissiveIntensity = 1.6;
        } else {
          this.sirenMat.color.setHex(0xc82032);
          this.sirenMat.emissive.setHex(0x88101c);
          this.sirenMat.emissiveIntensity = 0.4 + 0.25 * Math.sin(now / 520);
        }
      }

      // Update all 40 tiles (ownership textures, buildings, spring lift, intro drop-in)
      const props = st ? st.properties : null;
      for (let i = 0; i < 40; i++) {
        const mesh = this.tileMeshes[i];
        const propState = props ? props[i] : null;
        const owner =
          propState && propState.ownerId !== null && st
            ? st.players.find((p) => p.id === propState.ownerId)
            : null;
        const houses = propState ? propState.houses || 0 : 0;
        const mortgaged = propState ? !!propState.mortgaged : false;

        const key = `${owner ? owner.id + owner.color : -1}|${houses}|${mortgaged ? 1 : 0}`;
        if (this.tileKey[i] !== key) {
          const hadPrev = this.tileKey[i] !== "";
          const prevParts = this.tileKey[i].split("|");
          const prevHouses = parseInt(prevParts[1] || "0", 10);
          this.tileKey[i] = key;

          if (hadPrev && owner) this.tileVel[i] = 2.8;
          this._paintTile(i, owner, houses, mortgaged);
          mesh.material[0].color.copy(
            owner
              ? this._lc(owner.color).multiplyScalar(mortgaged ? 0.35 : 0.62)
              : this._lc("#b5a688")
          );

          if (prevHouses !== houses || !hadPrev) {
            this._syncBuildings(i, houses);
          }
        }

        // Building pop-in animation
        const bGroup = this.buildingGroups[i];
        if (bGroup && bGroup.children.length) {
          const holder = bGroup.children[0];
          if (holder.userData.popT < 1) {
            holder.userData.popT = Math.min(1, holder.userData.popT + dt * 3.4);
            const u = holder.userData.popT;
            const bounceScale = u < 0.7 ? (u / 0.7) * 1.15 : 1.15 - ((u - 0.7) / 0.3) * 0.15;
            holder.scale.set(bounceScale, bounceScale, bounceScale);
          }
        }

        // Tile spring lift
        const liftTarget =
          (owner && !mortgaged ? 0.08 : 0) +
          (mortgaged ? -0.04 : 0) +
          (this.hoverIndex === i ? 0.13 : 0) +
          (this.selectedIndex === i ? 0.1 : 0);

        this.tileVel[i] += ((liftTarget - this.tileLift[i]) * 115 - this.tileVel[i] * 11) * dt;
        this.tileLift[i] += this.tileVel[i] * dt;

        // Intro cascade drop
        const tt = it - i * 0.018;
        const x = clamp(tt / 0.78, 0, 1);
        const easeBack = 1 + 2.5 * Math.pow(x - 1, 3) + 1.5 * Math.pow(x - 1, 2);
        mesh.visible = tt > 0;
        mesh.position.y = TOP - TILE_H / 2 + this.tileLift[i] + (1 - easeBack) * 5.8;
      }

      const introDone = it > 1.35;
      // Show dice on the board even during the live split-lobby showcase so the tabletop feels complete!
      this.diceMeshes.forEach((m) => (m.visible = it > 1.0));
      this._updateDice();

      // Active player tile highlight glow
      const curPlayer = st && st.players && !st.gameOver ? st.players[st.currentIdx] : null;
      if (curPlayer && !curPlayer.bankrupt && introDone && !this.cam.ambientOrbit) {
        const r = tileRect(curPlayer.pos);
        this.activeGlow.visible = true;
        this.activeGlow.position.set(wx(r.x + r.w / 2), 0.032, wx(r.y + r.h / 2));
        this.activeGlow.scale.set(r.w * KW + 0.15, r.h * KW + 0.15, 1);
        this.activeGlow.material.color.copy(this._lc(curPlayer.color));
        this.activeGlow.material.opacity = 0.32 + 0.24 * Math.sin(now / 240);
      } else {
        this.activeGlow.visible = false;
      }

      // Hover Sibling Color-Group Highlight (shows full set when hovering any property tile!)
      const hovTile = this.hoverIndex >= 0 ? TILES[this.hoverIndex] : null;
      const sibIds =
        hovTile && hovTile.group && !this.cam.ambientOrbit
          ? MP.Data.getGroupTileIds(hovTile.group)
          : [];
      for (let k = 0; k < this.siblingGlows.length; k++) {
        const sg = this.siblingGlows[k];
        if (k < sibIds.length && introDone) {
          const tid = sibIds[k];
          const r = tileRect(tid);
          sg.visible = true;
          sg.position.set(wx(r.x + r.w / 2), TOP + (this.tileLift[tid] || 0) + 0.014, wx(r.y + r.h / 2));
          sg.scale.set(r.w * KW - 0.04, r.h * KW - 0.04, 1);
          sg.material.color.copy(this._lc(GROUPS[hovTile.group].color));
          sg.material.opacity = tid === this.hoverIndex ? 0.32 : 0.2 + 0.08 * Math.sin(now / 220);
        } else {
          sg.visible = false;
        }
      }

      // Reachable Dice Path Preview (2..12 steps ahead when a human is ready to roll!)
      const showPath =
        introDone &&
        !this.cam.ambientOrbit &&
        st &&
        st.phase === "AWAIT_ROLL" &&
        curPlayer &&
        !curPlayer.isBot &&
        !curPlayer.inJail &&
        !curPlayer.bankrupt;

      for (let k = 0; k < this.pathMarkers.length; k++) {
        const pm = this.pathMarkers[k];
        if (showPath) {
          const steps = k + 2; // 2..12
          const tid = (curPlayer.pos + steps) % 40;
          const [cx2, cy2] = tileCenter(tid);
          const tInfo = TILES[tid];
          const ps = props ? props[tid] : null;
          let colHex = "#e5ab31"; // unowned buyable or neutral
          if (ps && ps.ownerId !== null && ps.ownerId !== curPlayer.id && !ps.mortgaged) {
            colHex = "#e84855"; // enemy rent warning!
          } else if (tInfo.type === "tax" || tInfo.type === "gojail") {
            colHex = "#e84855";
          } else if ((ps && ps.ownerId === curPlayer.id) || tInfo.type === "go" || tInfo.type === "free") {
            colHex = "#29ba78"; // safe / bonus!
          }
          pm.visible = true;
          pm.material.color.copy(this._lc(colHex));
          pm.material.opacity = 0.58 + 0.26 * Math.sin(now / 280 - k * 0.45);
          pm.position.set(
            wx(cx2),
            TOP + (this.tileLift[tid] || 0) + 0.09 + Math.sin(now / 300 - k * 0.4) * 0.03,
            wx(cy2)
          );
          pm.rotation.y = now / 900 + k * 0.3;
        } else {
          pm.visible = false;
        }
      }

      // Update all 3D pawns + Orbiting Golden Sultan Crown for #1 leader
      let crownPlaced = false;
      if (st && st.players) {
        const totalP = st.players.length;
        st.players.forEach((p, idx) => {
          let g = this.pawnMeshes.get(p.id);
          if (!g) {
            g = this._createPawnMesh(p);
            this.pawnMeshes.set(p.id, g);
          }
          const anim = p.animPos;
          const xy = anim ? [anim.x, anim.y] : pawnOffset(idx, p.pos, totalP);
          const zHop = anim ? anim.z * KW : 0;
          const isCur = curPlayer && curPlayer.id === p.id;
          const { body, sprite, ring } = g.userData;

          g.visible = !p.bankrupt && introDone && !this.cam.ambientOrbit;
          g.position.set(wx(xy[0]), TOP + (this.tileLift[p.pos] || 0) + zHop, wx(xy[1]));

          // Squash & stretch during hop
          const stretch = 1 + Math.min(0.28, zHop * 0.65);
          const squash = 1 / Math.sqrt(stretch);
          body.scale.set(squash, stretch, squash);
          body.rotation.y += anim ? dt * 6.5 : isCur ? dt * 0.8 : 0;

          sprite.position.y = 0.96 + (isCur ? 0.09 + Math.sin(now / 220) * 0.05 : 0);
          const spSize = isCur ? 0.35 : 0.25;
          sprite.scale.set(spSize, spSize, 1);

          ring.visible = !!isCur && !anim;
          if (ring.visible) {
            const pulse = 1 + Math.sin(now / 220) * 0.1;
            ring.scale.set(pulse, pulse, 1);
          }

          if (this.leaderCrown && g.visible && p.id === this.leaderId && st.turnNumber >= 2) {
            this.leaderCrown.visible = true;
            this.leaderCrown.position.set(
              g.position.x,
              g.position.y + 1.24 + Math.sin(now / 320) * 0.04,
              g.position.z
            );
            this.leaderCrown.rotation.y = now / 950;
            crownPlaced = true;
          }
        });
      }
      if (this.leaderCrown && !crownPlaced) this.leaderCrown.visible = false;

      // Flying drawn card animation
      if (this.flyingCard) {
        const fc = this.flyingCard;
        fc.t += dt * 1.45;
        const u = Math.min(1, fc.t);
        const ease = 1 - Math.pow(1 - u, 3);
        fc.mesh.position.set(
          fc.startPos.x * (1 - ease),
          fc.startPos.y + Math.sin(u * Math.PI) * 2.4 + ease * 0.9,
          fc.startPos.z * (1 - ease)
        );
        fc.mesh.rotation.y = fc.startRotY * (1 - ease) + u * Math.PI * 2;
        fc.mesh.rotation.x = Math.sin(u * Math.PI) * 0.7;
        const sc = 1 + Math.sin(u * Math.PI) * 0.45;
        fc.mesh.scale.setScalar(sc);
        if (u >= 1) {
          this.scene.remove(fc.mesh);
          this.flyingCard = null;
        }
      }

      // Floating currency / speech / emote popups
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const q = this.popups[i];
        const maxT = q.maxT || 1.65;
        const bw = q.baseW || 1.75;
        const bh = q.baseH || 0.44;
        q.t += dt;
        q.sp.position.y = q.y + q.t * (q.baseW ? 0.55 : 0.85);
        q.sp.material.opacity = Math.min(1, (maxT - q.t) * 2.2);
        const sc = 1 + Math.max(0, 0.22 - q.t) * 1.4;
        q.sp.scale.set(bw * sc, bh * sc, 1);
        if (q.t > maxT) {
          this.scene.remove(q.sp);
          q.sp.material.map.dispose();
          q.sp.material.dispose();
          this.popups.splice(i, 1);
        }
      }

      // Coin bursts
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i];
        c.vy -= 11.5 * dt;
        c.m.position.x += c.vx * dt;
        c.m.position.y += c.vy * dt;
        c.m.position.z += c.vz * dt;
        if (c.m.position.y < TOP + 0.1 && c.vy < 0) {
          c.m.position.y = TOP + 0.1;
          c.vy *= -0.45;
          c.vx *= 0.78;
          c.vz *= 0.78;
        }
        c.m.rotation.x += c.spin * dt;
        c.m.rotation.z += c.spin * dt * 0.7;
        c.life -= dt;
        if (c.life < 0.35) c.m.scale.setScalar(Math.max(0.01, c.life / 0.35));
        if (c.life <= 0) {
          this.scene.remove(c.m);
          this.coins.splice(i, 1);
        }
      }

      // Expanding landing rings
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const rg = this.rings[i];
        rg.t += dt * 2.4;
        const sc = 1 + rg.t * 2.6;
        rg.mesh.scale.set(sc, sc, 1);
        rg.mesh.material.opacity = Math.max(0, 0.7 * (1 - rg.t));
        if (rg.t >= 1) {
          this.scene.remove(rg.mesh);
          rg.mesh.geometry.dispose();
          rg.mesh.material.dispose();
          this.rings.splice(i, 1);
        }
      }

      // Celebration confetti
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const cf = this.confetti[i];
        cf.m.position.x += cf.vx * dt;
        cf.m.position.y += cf.vy * dt;
        cf.m.position.z += cf.vz * dt;
        cf.m.rotation.x += cf.rx * dt;
        cf.m.rotation.y += cf.ry * dt;
        cf.life -= dt;
        if (cf.life <= 0 || cf.m.position.y < -0.5) {
          this.scene.remove(cf.m);
          cf.m.material.dispose();
          this.confetti.splice(i, 1);
        }
      }

      // Ambient motes rotation
      this.dust.rotation.y += dt * 0.025;
      this.dust.position.y = Math.sin(now / 2400) * 0.16;

      // Update center motto / pot plaque only when changed
      const mIdx = Math.floor(now / 6500) % MOTTOS.length;
      const potVal = st ? st.freeParkingPot : 0;
      const potOn = st ? !!st.rules.freeParkingPot : false;
      if (mIdx !== this.mottoIndex || potVal !== this.lastPotPainted) {
        this.mottoIndex = mIdx;
        this.lastPotPainted = potVal;
        this._paintCenter(mIdx, potVal, potOn);
      }

      // Emit hover change callback cleanly
      if (this.hoverIndex !== this.lastHoverEmit) {
        this.lastHoverEmit = this.hoverIndex;
        if (this.cb.onHoverTile) this.cb.onHoverTile(this.hoverIndex);
      }

      this.renderer.render(this.scene, this.camera);
    }

    _pickTile(e) {
      if (!this.ready) return -1;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return -1;
      this.raycaster.setFromCamera(
        {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: -((e.clientY - rect.top) / rect.height) * 2 + 1
        },
        this.camera
      );
      const hits = this.raycaster.intersectObjects(this.tileMeshes, false);
      return hits.length ? hits[0].object.userData.tileId : -1;
    }

    _bindEvents() {
      const cv = this.canvas;
      cv.addEventListener("pointerdown", (e) => {
        MP.Audio.unlock();
        cv.setPointerCapture(e.pointerId);
        this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
        this.drag = {
          x: e.clientX,
          y: e.clientY,
          az: this.cam.taz,
          po: this.cam.tpo,
          moved: false
        };
        if (this.pointers.size === 2) {
          const [a, b] = [...this.pointers.values()];
          this.pinchDist = Math.hypot(a[0] - b[0], a[1] - b[1]);
          this.drag.moved = true;
        }
      });

      cv.addEventListener("pointermove", (e) => {
        if (!this.pointers.has(e.pointerId)) {
          this.hoverIndex = this._pickTile(e);
          cv.style.cursor = this.hoverIndex >= 0 ? "pointer" : "grab";
          return;
        }
        this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
        if (this.pointers.size === 2) {
          const [a, b] = [...this.pointers.values()];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (d > 5 && this.pinchDist > 5) {
            this.cam.tz = clamp((this.cam.tz * this.pinchDist) / d, 0.58, 1.55);
          }
          this.pinchDist = d;
          return;
        }
        if (this.drag) {
          const dx = e.clientX - this.drag.x;
          const dy = e.clientY - this.drag.y;
          if (Math.abs(dx) + Math.abs(dy) > 6) {
            this.drag.moved = true;
            cv.style.cursor = "grabbing";
          }
          if (this.drag.moved) {
            this.cam.taz = this.drag.az - dx * 0.0062;
            this.cam.tpo = clamp(this.drag.po - dy * 0.0052, 0.18, 1.28);
          }
        }
      });

      const onUp = (e) => {
        this.pointers.delete(e.pointerId);
        if (this.pointers.size === 0) {
          if (this.drag && !this.drag.moved) {
            const picked = this._pickTile(e);
            this.selectedIndex = picked;
            if (picked >= 0 && this.cb.onClickTile) {
              MP.Audio.uiClick();
              this.cb.onClickTile(picked);
            }
          }
          this.drag = null;
          cv.style.cursor = this.hoverIndex >= 0 ? "pointer" : "grab";
        }
      };

      cv.addEventListener("pointerup", onUp);
      cv.addEventListener("pointercancel", onUp);
      cv.addEventListener("pointerleave", () => {
        if (!this.drag) this.hoverIndex = -1;
      });

      cv.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const factor = e.deltaY > 0 ? 1.075 : 0.93;
          this.cam.tz = clamp(this.cam.tz * factor, 0.58, 1.55);
        },
        { passive: false }
      );

      cv.addEventListener("dblclick", () => {
        MP.Audio.uiClick();
        this.resetCamera();
      });

      global.addEventListener("resize", () => this.resize());
    }

    resize() {
      const rect = this.stage.getBoundingClientRect();
      this.vw = Math.max(200, Math.round(rect.width));
      this.vh = Math.max(200, Math.round(rect.height));
      if (!this.renderer) return;
      this.renderer.setSize(this.vw, this.vh);
      this.camera.aspect = this.vw / this.vh;
      const wantOffset = this.cam.ambientOrbit && global.innerWidth >= 1024 ? Math.round(this.vw * 0.165) : 0;
      this._curViewOff = wantOffset;
      if (wantOffset > 0) {
        this.camera.setViewOffset(this.vw, this.vh, wantOffset, 0, this.vw, this.vh);
      } else {
        this.camera.clearViewOffset();
      }
      this.camera.updateProjectionMatrix();
    }
  }

  MP.Board3D = Board3D;
})(window);
