/* ==========================================================================
   MONOPOLI NUSANTARA – EDISI SAMBAT NASIONAL
   js/data.js — Board tiles, decks, tokens, presets, and satirical copy
   ========================================================================== */
(function (global) {
  "use strict";

  const MP = (global.Menacepoly = global.Menacepoly || {});

  // Curated Nusantara color groups (high contrast, zero harsh neon)
  const GROUPS = {
    brown: { id: "brown", name: "Tanggal Tua", color: "#8c5230", houseCost: 50, size: 2 },
    lb:    { id: "lb",    name: "Tongkrongan", color: "#3aa6cf", houseCost: 50, size: 3 },
    pk:    { id: "pk",    name: "Anak Kos",    color: "#c94f8a", houseCost: 100, size: 3 },
    or:    { id: "or",    name: "Gali Lubang", color: "#df7d28", houseCost: 100, size: 3 },
    rd:    { id: "rd",    name: "Ibu Kota",    color: "#c82834", houseCost: 150, size: 3 },
    yl:    { id: "yl",    name: "FOMO & Healing", color: "#d6a71e", houseCost: 150, size: 3 },
    gr:    { id: "gr",    name: "Korporat SCBD",  color: "#1f8f5a", houseCost: 200, size: 3 },
    db:    { id: "db",    name: "Proyek Elit",    color: "#24479e", houseCost: 200, size: 2 },
    rail:  { id: "rail",  name: "Transportasi",   color: "#434f63", houseCost: 0,   size: 4 },
    util:  { id: "util",  name: "Utilitas",       color: "#5f727d", houseCost: 0,   size: 2 }
  };

  // All 40 tiles around the board (classic Monopoly indices 0..39)
  // rents for prop: [base, 1 Ruko, 2 Ruko, 3 Ruko, 4 Ruko, Menara Sultan]
  const TILES = [
    {
      id: 0, icon: "🏁", name: "GAJI UMR", short: "GAJI UMR", type: "go",
      flavor: "Lewat sini cair Rp200 jt. Belum sempat dipandang, cicilan sudah antre di depan pintu."
    },
    {
      id: 1, icon: "🍛", name: "Warteg Sisa Gaji", short: "Warteg", type: "prop",
      group: "brown", price: 60, rents: [4, 20, 60, 180, 320, 450],
      flavor: "Nasi setengah, orek tempe, kuah sop gratis — pahlawan sejati tanggal tua."
    },
    {
      id: 2, icon: "📜", name: "Dana Rakyat", short: "Dana Rakyat", type: "chest",
      flavor: "Buka amplop Dana Rakyat. Kadang berkah arisan, kadang tagihan iuran RT."
    },
    {
      id: 3, icon: "🏚️", name: "Kontrakan Petak", short: "Kontrakan", type: "prop",
      group: "brown", price: 60, rents: [6, 30, 90, 270, 400, 500],
      flavor: "Tembok setipis kesabaran: tetangga bersin, kamu yang ikut bilang alhamdulillah."
    },
    {
      id: 4, icon: "🧾", name: "Pajak PPN 12%", short: "Pajak PPN", type: "tax", price: 150,
      flavor: "Katanya sih buat pembangunan bersama. Struk belanja langsung bikin meringis."
    },
    {
      id: 5, icon: "🚆", name: "KRL Berdesakan", short: "KRL Commuter", type: "rail",
      group: "rail", price: 200,
      flavor: "Masuk Stasiun Manggarai masih utuh, keluar Sudirman sudah jadi pepes."
    },
    {
      id: 6, icon: "☕", name: "Kopi Gula Aren", short: "Kopi Aren", type: "prop",
      group: "lb", price: 100, rents: [8, 40, 100, 300, 450, 600],
      flavor: "Es batu 70%, susu 20%, kopi 10%, harga 100% penuh estetika."
    },
    {
      id: 7, icon: "🃏", name: "Kartu Nasib", short: "Kartu Nasib", type: "chance",
      flavor: "Hidup di Nusantara penuh plot twist. Ambil kartu dan pasrahkan dompetmu."
    },
    {
      id: 8, icon: "🍜", name: "Burjo Anak Kos", short: "Burjo Kos", type: "prop",
      group: "lb", price: 100, rents: [8, 40, 100, 300, 450, 600],
      flavor: "Indomie buatan Warmindo selalu 10× lebih enak dibanding masak sendiri di kos."
    },
    {
      id: 9, icon: "🏮", name: "Angkringan Jogja", short: "Angkringan", type: "prop",
      group: "lb", price: 120, rents: [10, 50, 150, 450, 625, 750],
      flavor: "Nasi kucing tiga bungkus, sate usus lima tusuk, curhat politik sampai jam 2 pagi."
    },
    {
      id: 10, icon: "🕴️", name: "Dipanggil KPK", short: "Gedung KPK", type: "jail",
      flavor: "Cuma mampir ngopi di lobi… atau sedang dimintai keterangan pakai rompi oranye."
    },
    {
      id: 11, icon: "🏪", name: "Warung Madura", short: "Warung Madura", type: "prop",
      group: "pk", price: 140, rents: [12, 60, 180, 500, 700, 900],
      flavor: "Buka 24 jam nonstop. Tutup cuma pas hari kiamat — itu pun kabarnya setengah hari."
    },
    {
      id: 12, icon: "💡", name: "Token PLN", short: "Token PLN", type: "util",
      group: "util", price: 150,
      flavor: "Bunyi 'tit-tit-tit' jam 2 pagi yang lebih horor dari film bioskop mana pun."
    },
    {
      id: 13, icon: "🛵", name: "Ojol Promo Hilang", short: "Ojol Promo", type: "prop",
      group: "pk", price: 140, rents: [12, 60, 180, 500, 700, 900],
      flavor: "Diskon 50% maksimal Rp3.000, biaya aplikasi + parkir + penanganan Rp14.000."
    },
    {
      id: 14, icon: "🏢", name: "Kos Jaksel", short: "Kos Jaksel", type: "prop",
      group: "pk", price: 160, rents: [14, 70, 200, 550, 750, 950],
      flavor: "Strategis dekat MRT (kalau naik ojek dulu 25 menit). Wi-Fi kencang pas subuh."
    },
    {
      id: 15, icon: "🛣️", name: "Tol Cipali", short: "Tol Cipali", type: "rail",
      group: "rail", price: 200,
      flavor: "Katanya bebas hambatan, pas libur panjang jadi parkiran berbayar terpanjang."
    },
    {
      id: 16, icon: "🏍️", name: "Cicilan Motor", short: "Cicilan Motor", type: "prop",
      group: "or", price: 180, rents: [16, 80, 220, 600, 800, 1000],
      flavor: "Tenor 35 bulan berasa 35 tahun. Baru lunas, model barunya sudah rilis."
    },
    {
      id: 17, icon: "📜", name: "Dana Rakyat", short: "Dana Rakyat", type: "chest",
      flavor: "Dana dari rakyat, untuk rakyat, mampir sebentar di panitia."
    },
    {
      id: 18, icon: "📱", name: "Pinjol 0,5%/hari", short: "Pinjol Kilat", type: "prop",
      group: "or", price: 180, rents: [16, 80, 220, 600, 800, 1000],
      flavor: "Cair dalam 5 menit, penyesalannya cair tiap pagi lewat telepon tak dikenal."
    },
    {
      id: 19, icon: "🛒", name: "Paylater Checkout", short: "Paylater", type: "prop",
      group: "or", price: 200, rents: [18, 90, 250, 700, 875, 1050],
      flavor: "Beli sekarang, nangisnya serahkan ke dirimu bulan depan."
    },
    {
      id: 20, icon: "😴", name: "Rebahan", short: "Rebahan", type: "free",
      flavor: "Istirahat sejenak dari realita. Jika Dana Rebahan aktif, semua pot pajak jadi milikmu!"
    },
    {
      id: 21, icon: "🚗", name: "Macet Sudirman", short: "Macet Sudirman", type: "prop",
      group: "rd", price: 220, rents: [20, 100, 300, 750, 925, 1100],
      flavor: "Jarak 3 kilometer ditempuh 1 jam 40 menit. Sempat tamat dua episode podcast."
    },
    {
      id: 22, icon: "🃏", name: "Kartu Nasib", short: "Kartu Nasib", type: "chance",
      flavor: "Apakah hari ini dapat endorse viral atau kena razia dadakan?"
    },
    {
      id: 23, icon: "🌊", name: "Banjir Langganan", short: "Banjir", type: "prop",
      group: "rd", price: 220, rents: [20, 100, 300, 750, 925, 1100],
      flavor: "Bukan banjir, kata humasnya cuma 'genangan air yang sedang antre masuk tanah'."
    },
    {
      id: 24, icon: "🚧", name: "Proyek Mangkrak", short: "Proyek Mangkrak", type: "prop",
      group: "rd", price: 240, rents: [22, 110, 330, 800, 975, 1150],
      flavor: "Papan proyeknya sudah kusam, tiang pancangnya jadi spot foto estetik."
    },
    {
      id: 25, icon: "✈️", name: "Bandara Delay", short: "Bandara Delay", type: "rail",
      group: "rail", price: 200,
      flavor: "Delay 3 jam dapat kompensasi roti bun dingin dan air mineral gelas."
    },
    {
      id: 26, icon: "⛽", name: "Pertalite Langka", short: "Pertalite", type: "prop",
      group: "yl", price: 260, rents: [24, 120, 360, 850, 1025, 1200],
      flavor: "Antreannya mengular sampai tikungan, giliran depan kita selangnya habis."
    },
    {
      id: 27, icon: "🎫", name: "Tiket Konser War", short: "Konser War", type: "prop",
      group: "yl", price: 260, rents: [24, 120, 360, 850, 1025, 1200],
      flavor: "Buka 6 tab browser + Wi-Fi kantor, ujung-ujungnya beli di calo harga 2× lipat."
    },
    {
      id: 28, icon: "🚰", name: "PDAM Keruh", short: "PDAM Keruh", type: "util",
      group: "util", price: 150,
      flavor: "Air keran warna teh tarik — gratis mineral alami yang tidak pernah diminta."
    },
    {
      id: 29, icon: "🏝️", name: "Healing Bali", short: "Healing Bali", type: "prop",
      group: "yl", price: 280, rents: [26, 130, 390, 900, 1100, 1275],
      flavor: "Berangkat buat menyembuhkan mental, pulang-pulang saldo yang butuh dirawat."
    },
    {
      id: 30, icon: "👮", name: "Damai di Tempat", short: "Razia KPK", type: "gojail",
      flavor: "Ketahuan 'koordinasi' di pinggir jalan! Langsung digiring ke Gedung KPK tanpa lewat GAJI."
    },
    {
      id: 31, icon: "🦄", name: "Startup Unicorn", short: "Startup", type: "prop",
      group: "gr", price: 300, rents: [28, 140, 420, 950, 1150, 1350],
      flavor: "Bakar uang investor buat bikin beanbag kantor dan kopi gratis. Profit menyusul."
    },
    {
      id: 32, icon: "🤳", name: "Endorse Influencer", short: "Influencer", type: "prop",
      group: "gr", price: 300, rents: [28, 140, 420, 950, 1150, 1350],
      flavor: "Video 15 detik bilang 'jujurly ini enak banget guys', tarifnya setara gaji setahun."
    },
    {
      id: 33, icon: "📜", name: "Dana Rakyat", short: "Dana Rakyat", type: "chest",
      flavor: "Siapa tahu kali ini dana sosialnya turun utuh tanpa potongan misterius."
    },
    {
      id: 34, icon: "💻", name: "Co-working SCBD", short: "SCBD Office", type: "prop",
      group: "gr", price: 320, rents: [30, 150, 450, 1000, 1200, 1400],
      flavor: "Lanyard dikalungin sampai makan siang, bahas 'alignment' dan 'circle back'."
    },
    {
      id: 35, icon: "🚄", name: "Whoosh Rugi", short: "Kereta Cepat", type: "rail",
      group: "rail", price: 200,
      flavor: "Jakarta–Bandung cuma 45 menit, tapi dari stasiun ke kota macetnya 1,5 jam."
    },
    {
      id: 36, icon: "🃏", name: "Kartu Nasib", short: "Kartu Nasib", type: "chance",
      flavor: "Tarikan kartu terakhir di jalur elit. Siapkan mental baja."
    },
    {
      id: 37, icon: "🏠", name: "Rumah Subsidi", short: "Rumah Subsidi", type: "prop",
      group: "db", price: 350, rents: [38, 180, 500, 1100, 1300, 1500],
      flavor: "Brosurnya '15 menit dari Jakarta' — kalau naik helikopter tanpa lawan angin."
    },
    {
      id: 38, icon: "💎", name: "Pajak Mewah", short: "Pajak Mewah", type: "tax", price: 120,
      flavor: "Ketahuan flexing jam tangan di story, kantor pajak langsung menyapa ramah."
    },
    {
      id: 39, icon: "🏗️", name: "Proyek IKN", short: "Proyek IKN", type: "prop",
      group: "db", price: 400, rents: [50, 220, 600, 1400, 1700, 2000],
      flavor: "Mahkota properti Nusantara. Sekali punya Menara Sultan di sini, lawan auto pingsan."
    }
  ];

  // Fill mortgage values cleanly
  TILES.forEach((t) => {
    if (t.price && (t.type === "prop" || t.type === "rail" || t.type === "util")) {
      t.mortgage = Math.floor(t.price / 2);
      t.unmortgage = Math.ceil((t.mortgage * 1.1) / 5) * 5;
    }
  });

  // 18 Kartu Nasib (Chance)
  const CHANCE_CARDS = [
    {
      id: "c_go", title: "Rapat Cukup Jadi Email",
      text: "Meeting 3 jam batal dan diganti chat singkat! Kamu melesat bahagia ke GAJI UMR (+Rp200 jt).",
      effect: { type: "moveTo", target: 0, collectGo: true }, tag: "Maju ke Start"
    },
    {
      id: "c_ikn", title: "Undangan Tender Elit",
      text: "Dipanggil langsung meninjau Proyek IKN. Maju ke Proyek IKN (lewat GAJI dapat Rp200 jt).",
      effect: { type: "moveTo", target: 39, collectGo: true }, tag: "Pindah Petak"
    },
    {
      id: "c_bali", title: "Flash Sale Tiket Pesawat",
      text: "Nemu tiket promo tengah malam! Langsung terbang ke Healing Bali (lewat GAJI dapat Rp200 jt).",
      effect: { type: "moveTo", target: 29, collectGo: true }, tag: "Pindah Petak"
    },
    {
      id: "c_rail", title: "Salah Naik Kereta Ekspres",
      text: "Ketiduran di peron! Maju ke stasiun Transportasi terdekat.",
      effect: { type: "nearest", tileType: "rail" }, tag: "Transportasi"
    },
    {
      id: "c_back3", title: "Salah Masuk Jalur Busway",
      text: "Kena semprit petugas dan disuruh putar balik. Mundur 3 petak!",
      effect: { type: "moveRel", steps: -3 }, tag: "Mundur 3 Petak"
    },
    {
      id: "c_viral", title: "Konten Viral 15 Detik",
      text: "Video sambatmu tembus 4 juta views! Endorse masuk deras: terima Rp100 jt.",
      effect: { type: "cash", amount: 100 }, tag: "+Rp100 jt"
    },
    {
      id: "c_ordal", title: "Kartu Kenalan Orang Dalam",
      text: "Simpan kartu sakti ini! Bisa dipakai sekali untuk langsung bebas dari panggilan KPK tanpa bayar.",
      effect: { type: "jailFree" }, tag: "Kartu Bebas KPK"
    },
    {
      id: "c_flexing", title: "Kepergok Flexing di Medsos",
      text: "Netizen menguliti tas mewahmu sampai akar-akarnya. Langsung dipanggil KPK tanpa lewat GAJI!",
      effect: { type: "jail" }, tag: "Masuk KPK"
    },
    {
      id: "c_tilang", title: "Tilang Elektronik Salah Sasaran",
      text: "Motor diam di garasi, surat tilang tetap datang. Bayar denda Rp60 jt ke kas negara.",
      effect: { type: "cash", amount: -60, toPot: true }, tag: "-Rp60 jt"
    },
    {
      id: "c_repair", title: "Renovasi & Biaya 'Koordinasi'",
      text: "Petugas izin bangunan berkunjung ramah. Bayar Rp25 jt per Ruko dan Rp90 jt per Menara Sultan.",
      effect: { type: "repairs", perHouse: 25, perHotel: 90 }, tag: "Biaya Properti"
    },
    {
      id: "c_traktir", title: "Keceplosan Dapat Bonus",
      text: "Satu ruangan dengar kamu gajian dobel! Traktir kopi Rp25 jt ke setiap pemain aktif.",
      effect: { type: "payEach", amount: 25 }, tag: "Bayar Semua"
    },
    {
      id: "c_promosi", title: "Naik Jabatan Jalur Rekomendasi",
      text: "Tiba-tiba ditunjuk jadi Komisaris Independen. Terima bonus Rp120 jt!",
      effect: { type: "cash", amount: 120 }, tag: "+Rp120 jt"
    },
    {
      id: "c_derek", title: "Ban Bocor di Tol Tengah Malam",
      text: "Mobil derek datang dalam 2 menit dengan tarif rasa tiket ke Eropa. Bayar Rp50 jt.",
      effect: { type: "cash", amount: -50, toPot: true }, tag: "-Rp50 jt"
    },
    {
      id: "c_cabai", title: "Harga Cabai Tembus Langit",
      text: "Inflasi sambal menghantam kantong. Biaya makan melonjak: bayar Rp45 jt.",
      effect: { type: "cash", amount: -45, toPot: true }, tag: "-Rp45 jt"
    },
    {
      id: "c_kos", title: "Nemu Promo Kos Strategis",
      text: "Maju langsung ke Kos Jaksel! Kalau melewati GAJI UMR, klaim Rp200 jt.",
      effect: { type: "moveTo", target: 14, collectGo: true }, tag: "Pindah Petak"
    },
    {
      id: "c_cashback", title: "Cashback E-Wallet Nanggung",
      text: "Belanja jutaan, dapat cashback 'up to' Rp20 jt. Lumayan buat parkir Indomaret.",
      effect: { type: "cash", amount: 20 }, tag: "+Rp20 jt"
    },
    {
      id: "c_thr", title: "THR Cair Langsung Menguap",
      text: "Angpao keponakan + tiket mudik + oleh-oleh bikin saldo terkuras Rp80 jt.",
      effect: { type: "cash", amount: -80, toPot: true }, tag: "-Rp80 jt"
    },
    {
      id: "c_dividen", title: "Saham Gorengan Mendadak Ijo",
      text: "Iseng beli sebelum tidur, paginya ARA! Cairkan cuan Rp90 jt sebelum nyangkut lagi.",
      effect: { type: "cash", amount: 90 }, tag: "+Rp90 jt"
    }
  ];

  // 16 Dana Rakyat (Community Chest)
  const CHEST_CARDS = [
    {
      id: "d_arisan", title: "Menang Arisan RT!",
      text: "Kocokan botol keluar namamu paling pertama! Terima Rp120 jt.",
      effect: { type: "cash", amount: 120 }, tag: "+Rp120 jt"
    },
    {
      id: "d_bansos", title: "Bansos Cair (Setelah Potongan)",
      text: "Anggaran Rp100 jt, dipotong biaya administrasi & dokumentasi — kamu terima Rp60 jt.",
      effect: { type: "cash", amount: 60 }, tag: "+Rp60 jt"
    },
    {
      id: "d_kondangan", title: "Sebar Undangan Nikahan",
      text: "Saatnya panen amplop! Setiap pemain aktif menyumbang Rp30 jt ke dompetmu.",
      effect: { type: "collectEach", amount: 30 }, tag: "Tarik dari Semua"
    },
    {
      id: "d_ordal", title: "Surat Sakti Bebas Pemeriksaan",
      text: "Kartu Kenalan Orang Dalam! Simpan untuk keluar gratis dari KPK kapan saja.",
      effect: { type: "jailFree" }, tag: "Kartu Bebas KPK"
    },
    {
      id: "d_salah_tf", title: "Salah Transfer dari Sultan",
      text: "Ada dana nyasar Rp80 jt masuk rekening dan pengirimnya bilang 'ikhlas, anggap tip'.",
      effect: { type: "cash", amount: 80 }, tag: "+Rp80 jt"
    },
    {
      id: "d_iuran", title: "Iuran Agustusan & Keamanan",
      text: "Ketua RT datang bawa buku catatan dan senyum penuh harapan. Bayar Rp40 jt.",
      effect: { type: "cash", amount: -40, toPot: true }, tag: "-Rp40 jt"
    },
    {
      id: "d_bpjs", title: "Salah Antre Loket Berkas",
      text: "Fotokopi KTP kurang rangkap 3, kena jasa calo dadakan Rp55 jt.",
      effect: { type: "cash", amount: -55, toPot: true }, tag: "-Rp55 jt"
    },
    {
      id: "d_gaji", title: "Lembur Dibayar Utuh!",
      text: "Keajaiban dunia kerja! HRD membayar semua jam lemburmu. Maju ke GAJI UMR (+Rp200 jt).",
      effect: { type: "moveTo", target: 0, collectGo: true }, tag: "Maju ke Start"
    },
    {
      id: "d_kpk", title: "Laporan Warga Viral",
      text: "Harta tak wajar terendus warganet. Langsung dipanggil KPK tanpa lewat GAJI!",
      effect: { type: "jail" }, tag: "Masuk KPK"
    },
    {
      id: "d_freelance", title: "Proyek Freelance Akhirnya Lunas",
      text: "Setelah 14 kali revisi 'balikin ke desain awal', klien akhirnya transfer Rp110 jt!",
      effect: { type: "cash", amount: 110 }, tag: "+Rp110 jt"
    },
    {
      id: "d_parkir", title: "Tukang Parkir Muncul dari Semak",
      text: "Padahal cuma ambil uang di ATM 20 detik. Bayar Rp30 jt dengan senyum terpaksa.",
      effect: { type: "cash", amount: -30, toPot: true }, tag: "-Rp30 jt"
    },
    {
      id: "d_pajak_properti", title: "Audit NJOP Properti",
      text: "Nilai properti naik, pajak ikut meroket! Bayar Rp30 jt per Ruko dan Rp100 jt per Menara Sultan.",
      effect: { type: "repairs", perHouse: 30, perHotel: 100 }, tag: "Audit Aset"
    },
    {
      id: "d_jualan", title: "Jual Barang Preloved Laku Keras",
      text: "Lemari lega, dompet ikut lega! Terima Rp50 jt dari hasil bersih-bersih kos.",
      effect: { type: "cash", amount: 50 }, tag: "+Rp50 jt"
    },
    {
      id: "d_service", title: "AC Kos Bocor Pas Tengah Hari",
      text: "Teknisi bilang 'freon habis' untuk ke-7 kalinya tahun ini. Bayar Rp70 jt.",
      effect: { type: "cash", amount: -70, toPot: true }, tag: "-Rp70 jt"
    },
    {
      id: "d_giveaway", title: "Menang Giveaway Tanpa Settingan",
      text: "Pertama kali dalam sejarah hidup! Terima hadiah Rp150 jt bersih.",
      effect: { type: "cash", amount: 150 }, tag: "+Rp150 jt"
    },
    {
      id: "d_warteg", title: "Kangen Masakan Tanggal Tua",
      text: "Pulang kampung rasa nostalgia ke Warteg Sisa Gaji (lewat GAJI tetap dapat Rp200 jt).",
      effect: { type: "moveTo", target: 1, collectGo: true }, tag: "Pindah Petak"
    }
  ];

  // 6 Bespoke 3D Tokens
  const TOKENS = [
    { id: "monas", emoji: "🏛️", name: "Monas Mini",     desc: "Tugu ikonik berujung api emas" },
    { id: "ojol",  emoji: "🛵", name: "Helm Ojol",      desc: "Pejuang aspal Nusantara" },
    { id: "peci",  emoji: "🎩", name: "Peci Pejabat",   desc: "Berwibawa di rapat & tender" },
    { id: "kopi",  emoji: "☕", name: "Kopi Aren",      desc: "Bahan bakar kerja SCBD" },
    { id: "roket", emoji: "🚀", name: "Roket Startup",  desc: "Valuasi naik, profit nanti" },
    { id: "akik",  emoji: "💎", name: "Batu Akik",      desc: "Pusaka sultan lintas zaman" }
  ];

  // Curated player accent colors (distinguishable, rich, harmonious on wood & ivory)
  const PLAYER_COLORS = [
    { id: "gold",    hex: "#e3a628", name: "Emas" },
    { id: "crimson", hex: "#d93b47", name: "Merah" },
    { id: "jade",    hex: "#20a86b", name: "Zamrud" },
    { id: "sky",     hex: "#2d9cdb", name: "Bahari" },
    { id: "coral",   hex: "#e6733e", name: "Terakota" },
    { id: "teal",    hex: "#22a6a6", name: "Pesisir" }
  ];

  const BOT_ROSTER = [
    { name: "Bang Jago",      token: "ojol",  color: "#d93b47", style: "aggressive" },
    { name: "Mbak Influencer", token: "kopi",  color: "#2d9cdb", style: "opportunist" },
    { name: "Pak Pejabat",    token: "peci",  color: "#20a86b", style: "tycoon" },
    { name: "Sultan SCBD",    token: "roket", color: "#e6733e", style: "tycoon" },
    { name: "Juragan Kos",    token: "akik",  color: "#22a6a6", style: "builder" }
  ];

  const PRESETS = {
    classic: {
      id: "classic",
      name: "Klasik Nusantara",
      desc: "Modal Rp1.500 jt · Aturan Monopoli lengkap & strategis",
      startCash: 1500,
      goBonus: 200,
      starterProps: 0,
      freeParkingPot: false,
      auctions: true,
      evenBuild: true,
      worldEvents: false
    },
    express: {
      id: "express",
      name: "Kilat Nusantara",
      desc: "Modal Rp1.500 jt · 2 aset awal + Berita Nasional aktif!",
      startCash: 1500,
      goBonus: 200,
      starterProps: 2,
      freeParkingPot: true,
      auctions: true,
      evenBuild: true,
      worldEvents: true
    },
    sultan: {
      id: "sultan",
      name: "Sultan Chaos",
      desc: "Modal Rp2.500 jt · Jackpot, Berita Nasional & bangun bebas!",
      startCash: 2500,
      goBonus: 250,
      starterProps: 1,
      freeParkingPot: true,
      auctions: true,
      evenBuild: false,
      worldEvents: true
    }
  };

  // Dynamic Berita Nasional macro events (rotate every 4 rounds when enabled)
  const WORLD_EVENTS = [
    {
      id: "inflasi",
      icon: "🔥",
      title: "Inflasi Properti & Cabai!",
      desc: "Semua sewa Ruko & Menara Sultan melonjak +25% selama 2 putaran.",
      badge: "Sewa Bangunan +25%",
      duration: 2
    },
    {
      id: "diskon_bangun",
      icon: "🏗️",
      title: "Subsidi Bahan Bangunan!",
      desc: "Biaya membangun Ruko & Menara Sultan diskon 30% selama 2 putaran.",
      badge: "Bangun -30%",
      duration: 2
    },
    {
      id: "gaji_13",
      icon: "💸",
      title: "Gaji ke-13 Resmi Cair!",
      desc: "Melewati GAJI UMR mendapat bonus ekstra +Rp100 jt selama 2 putaran.",
      badge: "GAJI +100jt",
      duration: 2
    },
    {
      id: "banjir_transport",
      icon: "🚆",
      title: "Macet Total & Lonjakan Tarif!",
      desc: "Sewa seluruh Transportasi (KRL, Tol, Bandara, Whoosh) naik +50% selama 2 putaran.",
      badge: "Transport +50%",
      duration: 2
    },
    {
      id: "operasi_kpk",
      icon: "🚨",
      title: "Operasi Tangkap Tangan Nasional!",
      desc: "Pajak & denda KPK naik +50% selama 2 putaran (semua masuk Dana Rebahan!).",
      badge: "Pajak/KPK +50%",
      duration: 2
    },
    {
      id: "resesi_ringan",
      icon: "📉",
      title: "Daya Beli Lesu Sementara",
      desc: "Semua tarif sewa turun -20% selama 2 putaran — waktu pas untuk belanja aset!",
      badge: "Semua Sewa -20%",
      duration: 2
    }
  ];

  // Persistent Lencana Sultan (Achievements)
  const ACHIEVEMENTS = [
    { id: "first_monopoly", icon: "👑", title: "Tuan Tanah Muda",     desc: "Lengkapi 1 set warna (Monopoli) pertamamu." },
    { id: "first_hotel",    icon: "🏙️", title: "Raja Properti",       desc: "Bangun Menara Sultan 3D pertamamu." },
    { id: "bargain_hunter", icon: "🔨", title: "Pemburu Diskon",      desc: "Menangkan lelang di bawah 75% harga pasar." },
    { id: "jackpot_win",    icon: "😴", title: "Dewi Fortuna Rebahan", desc: "Menangkan Dana Rebahan Jackpot minimal Rp250 jt." },
    { id: "ordal_escape",   icon: "🪪", title: "Jalur Orang Dalam",   desc: "Bebas dari KPK memakai Kartu Kenalan Orang Dalam." },
    { id: "master_trader",  icon: "🤝", title: "Diplomat Ulung",      desc: "Selesaikan kesepakatan Tukar Guling yang sah." },
    { id: "conglomerate",   icon: "💎", title: "Konglomerat Nusantara", desc: "Capai total Net Worth minimal Rp3.500 jt." },
    { id: "champion",       icon: "🏆", title: "Sultan Abadi",        desc: "Menangkan satu permainan penuh Monopoli Nusantara." }
  ];

  const THEMES = [
    { id: "dark",   name: "Malam Jakarta", icon: "🌙" },
    { id: "light",  name: "Siang Kertas",  icon: "☀️" },
    { id: "sunset", name: "Senja Bali",    icon: "🌅" }
  ];

  const BOT_BANTER = {
    bigRentPaid: ["Aduh dompetku!", "Sewa rasa cicilan KPR!", "Besok kubalas!"],
    bigRentGot:  ["Cuan mengalir deras!", "Terima kasih donasinya!", "Alhamdulillah cair!"],
    jail:        ["Cuma koordinasi kok!", "Saya difitnah netizen!", "Mana pengacara saya?!"],
    monopoly:    ["Siap-siap bangun Ruko!", "Set lengkap, saatnya panen!", "Wilayah ini milikku!"],
    auctionWin:  ["Harga miring, sikat!", "Lumayan dapat diskon!", "Lelang dimenangkan!"],
    tradeOffer:  [
      "Yuk tukar guling — sama-sama cuan nih!",
      "Saya ada penawaran menarik, coba cek dulu!",
      "Biar cepat jadi Sultan, mau deal ini nggak?"
    ]
  };

  const AI_LEVELS = {
    santuy: { id: "santuy", name: "Santuy", desc: "Bot main santai, cocok buat pemanasan" },
    licik:  { id: "licik",  name: "Licik",  desc: "Bot cerdas menawar, membangun, dan bernegosiasi" },
    sultan: { id: "sultan", name: "Sultan", desc: "Bot agresif berburu monopoli dan kejam di lelang" }
  };

  const MOTTOS = [
    "Gaji UMR, Cicilan UMKM",
    "Rakyat Sabar, Pejabat Liburan",
    "Naik Pajak, Naik Darah",
    "Yang Bayar Kamu, Yang Lain Koordinasi",
    "Saldo Tipis, Gaya Tetap Elit",
    "Beli Sekarang, Sambat Belakangan"
  ];

  const QUIPS = {
    rent: [
      "Dompet langsung berteriak minta tolong.",
      "Gaji bulan ini resmi jadi kenangan.",
      "Katanya 'koordinasi', ujungnya tetap transfer.",
      "Alhamdulillah, masih bisa bernapas gratis.",
      "Nota sewa lebih pedih dari chat 'kita temenan aja'."
    ],
    buy: [
      "Notaris bilang ada 'biaya tak terduga' tipis-tipis.",
      "Cicilan 30 tahun resmi dimulai hari ini.",
      "Harga properti naik terus, gaji cuma numpang lewat.",
      "Semoga ini investasi cerdas, bukan ikut-ikutan FOMO.",
      "Sertifikat di tangan, kopi susu pun terasa lebih nikmat."
    ],
    skip: [
      "Hemat pangkal kaya, atau cuma takut saldo merah?",
      "Nanti nyesel lho kalau diambil lawan!",
      "Melihat harga, lalu pura-pura cek HP."
    ],
    tradeAccept: [
      "Deal! Salaman dulu sebelum berubah pikiran.",
      "Boleh juga tawarannya, lumayan buat ekspansi!",
      "Oke sepakat, yang penting sama-sama cuan."
    ],
    tradeReject: [
      "Wah kurang masuk akal nih, dikira saya kemarin sore?",
      "Aset emas ditawar segitu? Maaf belum jodoh!",
      "Tambah lagi dong, notaris saja geleng-geleng kepala."
    ]
  };

  // Board coordinate math (virtual 1000x1000 space mapped to 3D world)
  const BOARD_SIZE = 1000;
  const CORNER = 132;
  const TILE_W = (BOARD_SIZE - 2 * CORNER) / 9;

  function tileRect(i) {
    if (i % 10 === 0) {
      const coords = [
        [BOARD_SIZE - CORNER, BOARD_SIZE - CORNER],
        [0, BOARD_SIZE - CORNER],
        [0, 0],
        [BOARD_SIZE - CORNER, 0]
      ][i / 10];
      return { x: coords[0], y: coords[1], w: CORNER, h: CORNER, side: 0 };
    }
    if (i < 10) {
      return { x: BOARD_SIZE - CORNER - i * TILE_W, y: BOARD_SIZE - CORNER, w: TILE_W, h: CORNER, side: 1 };
    }
    if (i < 20) {
      return { x: 0, y: BOARD_SIZE - CORNER - (i - 10) * TILE_W, w: CORNER, h: TILE_W, side: 2 };
    }
    if (i < 30) {
      return { x: CORNER + (i - 21) * TILE_W, y: 0, w: TILE_W, h: CORNER, side: 3 };
    }
    return { x: BOARD_SIZE - CORNER, y: CORNER + (i - 31) * TILE_W, w: CORNER, h: TILE_W, side: 4 };
  }

  function tileCenter(i) {
    const r = tileRect(i);
    return [r.x + r.w / 2, r.y + r.h / 2];
  }

  // Non-overlapping pawn slot positions inside each tile
  function pawnOffset(slotIndex, tileIndex, totalPlayers) {
    const r = tileRect(tileIndex);
    const tile = TILES[tileIndex];
    const hasBand = tile.type === "prop";
    const bandH = CORNER * 0.21;
    let x0 = r.x, y0 = r.y, cw = r.w, ch = r.h;

    if (hasBand) {
      if (r.side === 1) { y0 += bandH; ch -= bandH; }
      else if (r.side === 2) { cw -= bandH; }
      else if (r.side === 3) { ch -= bandH; }
      else if (r.side === 4) { x0 += bandH; cw -= bandH; }
    }

    const k = slotIndex % 4;
    if (r.side === 2 || r.side === 4) {
      const cols = Math.min(4, Math.max(2, totalPlayers || 4));
      const fracX = cols <= 2 ? (k === 0 ? 0.32 : 0.68) : (0.18 + 0.21 * k);
      const fracY = k % 2 === 0 ? 0.62 : 0.78;
      return [x0 + cw * fracX, y0 + ch * fracY];
    }
    const fracX = 0.28 + 0.44 * (k % 2);
    const fracY = 0.64 + 0.22 * (k >> 1);
    return [x0 + cw * fracX, y0 + ch * fracY];
  }

  function formatMoney(v) {
    const n = Math.round(v);
    const sign = n < 0 ? "-" : "";
    return sign + "Rp" + Math.abs(n).toLocaleString("id-ID") + " jt";
  }

  function formatShortMoney(v) {
    const n = Math.round(v);
    const sign = n < 0 ? "-" : "";
    return sign + "Rp" + Math.abs(n).toLocaleString("id-ID") + "jt";
  }

  function cleanName(val, fallback) {
    const s = String(val || "")
      .replace(/[^\p{L}\p{N} _.-]/gu, "")
      .trim()
      .slice(0, 14);
    return s || fallback || "Pemain";
  }

  function getGroupTileIds(groupId) {
    return TILES.filter((t) => t.group === groupId).map((t) => t.id);
  }

  function getTokenById(id) {
    return TOKENS.find((t) => t.id === id) || TOKENS[0];
  }

  MP.Data = {
    GROUPS,
    TILES,
    CHANCE_CARDS,
    CHEST_CARDS,
    TOKENS,
    PLAYER_COLORS,
    BOT_ROSTER,
    PRESETS,
    WORLD_EVENTS,
    ACHIEVEMENTS,
    THEMES,
    BOT_BANTER,
    AI_LEVELS,
    MOTTOS,
    QUIPS,
    BOARD_SIZE,
    CORNER,
    TILE_W,
    tileRect,
    tileCenter,
    pawnOffset,
    formatMoney,
    formatShortMoney,
    cleanName,
    getGroupTileIds,
    getTokenById
  };
})(window);
