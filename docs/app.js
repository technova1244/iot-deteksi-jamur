
let sensorChart = null;

let csvMode = false;
let namaFileCSV = "";
let dashboardData = [];

// ==========================================
// KONFIGURASI SUPABASE
// ==========================================

const SUPABASE_URL = "https://bzpylhtsehhvruwswkza.supabase.co";
const SUPABASE_KEY = "sb_publishable_lyFWwiSfXRcG4Mncr9qBqQ_WZYOQoOt";

const SUPABASE_TABLE = `${SUPABASE_URL}/rest/v1/data_sensor`;
const TIME_ZONE = "Asia/Jakarta";

const el = (id) => document.getElementById(id);

// ==========================================
// AMBANG KONDISI SENSOR
// ==========================================

const TANAH_MIN = 30;
const TANAH_MAX = 80;

const SUHU_MIN_PENDUKUNG = 20;
const SUHU_MAX_PENDUKUNG = 28;

const UDARA_TINGGI = 85;
const MQ135_BATAS_ANOMALI = 20;

// ==========================================
// VALIDASI ANGKA
// ==========================================

function angkaAtauNull(nilai) {
    if (
        nilai === null ||
        nilai === undefined ||
        String(nilai).trim() === ""
    ) {
        return null;
    }

    const hasil = Number(
        String(nilai).trim().replace(",", ".")
    );

    return Number.isFinite(hasil) ? hasil : null;
}

// ==========================================
// MENGAMBIL DATA SUPABASE
// ==========================================

async function ambilDataSupabase() {
    const response = await fetch(
        `${SUPABASE_TABLE}?select=*&order=waktu.desc&limit=200`,
        {
            headers: {
                "apikey": SUPABASE_KEY,
                "Authorization": `Bearer ${SUPABASE_KEY}`
            }
        }
    );

    if (!response.ok) {
        throw new Error(await response.text());
    }

    return await response.json();
}

// ==========================================
// KELOMPOK DATA SUPABASE
// ==========================================

function kelompokkanData(rows) {
    const kelompok = {};

    rows.forEach(item => {
        const waktu = item.waktu;

        if (!kelompok[waktu]) {
            kelompok[waktu] = {
                waktu,
                suhu: null,
                kelembapan_udara: null,
                kelembapan_tanah: null,
                mq135_adc: null,
                mq135_respon_persen: null,
                status_risiko: null
            };
        }

        const nilai = angkaAtauNull(item.nilai);

        if (item.nama_sensor === "suhu") {
            kelompok[waktu].suhu = nilai;
        }

        if (item.nama_sensor === "kelembapan_udara") {
            kelompok[waktu].kelembapan_udara = nilai;
        }

        if (item.nama_sensor === "kelembapan_tanah") {
            kelompok[waktu].kelembapan_tanah = nilai;
        }

        if (item.nama_sensor === "mq135_adc") {
            kelompok[waktu].mq135_adc = nilai;
        }

        if (
            item.nama_sensor === "mq135_respon_persen" ||
            item.nama_sensor === "indeks_gas"
        ) {
            kelompok[waktu].mq135_respon_persen = nilai;
        }

        if (item.status_risiko) {
            kelompok[waktu].status_risiko = item.status_risiko;
        }
    });

    return Object.values(kelompok).sort(
        (a, b) => new Date(a.waktu) - new Date(b.waktu)
    );
}

// ==========================================
// MEMBACA CSV
// Mendukung format lebar dan format Supabase
// ==========================================

function parseCSV(teks) {
    teks = teks.replace(/^\uFEFF/, "");

    const barisPertama = teks.split(/\r?\n/)[0] || "";

    const jumlahKoma = (barisPertama.match(/,/g) || []).length;
    const jumlahTitikKoma = (barisPertama.match(/;/g) || []).length;

    const pemisah = jumlahTitikKoma > jumlahKoma ? ";" : ",";

    const hasil = [];
    let baris = [];
    let kolom = "";
    let dalamKutip = false;

    for (let i = 0; i < teks.length; i++) {
        const karakter = teks[i];

        if (karakter === '"') {
            if (dalamKutip && teks[i + 1] === '"') {
                kolom += '"';
                i++;
            } else {
                dalamKutip = !dalamKutip;
            }
        } else if (karakter === pemisah && !dalamKutip) {
            baris.push(kolom.trim());
            kolom = "";
        } else if (
            (karakter === "\n" || karakter === "\r") &&
            !dalamKutip
        ) {
            if (karakter === "\r" && teks[i + 1] === "\n") {
                i++;
            }

            baris.push(kolom.trim());

            if (baris.some(nilai => nilai !== "")) {
                hasil.push(baris);
            }

            baris = [];
            kolom = "";
        } else {
            kolom += karakter;
        }
    }

    if (kolom !== "" || baris.length > 0) {
        baris.push(kolom.trim());

        if (baris.some(nilai => nilai !== "")) {
            hasil.push(baris);
        }
    }

    if (hasil.length < 2) {
        throw new Error("CSV kosong atau tidak memiliki data.");
    }

    const header = hasil[0].map(
        nama => nama.trim().toLowerCase()
    );

    return hasil.slice(1).map(nilaiBaris => {
        const objek = {};

        header.forEach((nama, index) => {
            objek[nama] = nilaiBaris[index] ?? "";
        });

        return objek;
    });
}

// ==========================================
// MEMBACA FORMAT WAKTU CSV
// ==========================================

function waktuCSV(nilai) {
    if (!nilai) return null;

    const teks = String(nilai).trim();

    // Format tanggal Indonesia: DD/MM/YYYY HH:mm:ss
    const cocok = teks.match(
        /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](.*))?$/
    );

    if (cocok) {
        const jam = cocok[4] || "00:00:00";

        return `${cocok[3]}-${cocok[2]}-${cocok[1]}T${jam}+07:00`;
    }

    const date = new Date(teks);

    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// ==========================================
// MENGAMBIL NILAI BERDASARKAN NAMA KOLOM
// ==========================================

function ambilKolom(baris, daftarNama) {
    for (const nama of daftarNama) {
        if (
            Object.prototype.hasOwnProperty.call(baris, nama) &&
            String(baris[nama]).trim() !== ""
        ) {
            return baris[nama];
        }
    }

    return null;
}

// ==========================================
// KONVERSI CSV KE FORMAT DASHBOARD
// Mendukung:
// 1. CSV format lebar
// 2. CSV hasil ekspor tabel Supabase
// ==========================================

function konversiCSV(rows) {
    const data = [];
    const kolom = {};

    const namaKolom = nama => nama.toLowerCase().trim();

    // Periksa apakah CSV menggunakan format Supabase
    const formatPanjang =
        rows.length > 0 &&
        "nama_sensor" in rows[0] &&
        "nilai" in rows[0];

    if (formatPanjang) {
        rows.forEach(baris => {
            const waktuAsli = ambilKolom(
                baris,
                ["waktu", "timestamp", "tanggal"]
            );

            const waktu = waktuCSV(waktuAsli);

            if (!waktu) return;

            if (!kolom[waktu]) {
                kolom[waktu] = {
                    waktu,
                    suhu: null,
                    kelembapan_udara: null,
                    kelembapan_tanah: null,
                    mq135_adc: null,
                    mq135_respon_persen: null,
                    status_risiko: baris.status_risiko || null
                };
            }

            const sensor = namaKolom(
                String(baris.nama_sensor || "")
            );

            const nilai = angkaAtauNull(baris.nilai);

            if (sensor === "suhu") {
                kolom[waktu].suhu = nilai;
            }

            if (sensor === "kelembapan_udara") {
                kolom[waktu].kelembapan_udara = nilai;
            }

            if (sensor === "kelembapan_tanah") {
                kolom[waktu].kelembapan_tanah = nilai;
            }

            if (sensor === "mq135_adc" || sensor === "mq135") {
                kolom[waktu].mq135_adc = nilai;
            }

            if (
                sensor === "mq135_respon_persen" ||
                sensor === "indeks_gas"
            ) {
                kolom[waktu].mq135_respon_persen = nilai;
            }
        });

        return Object.values(kolom).sort(
            (a, b) => new Date(a.waktu) - new Date(b.waktu)
        );
    }

    // Format lebar: satu baris untuk satu waktu pengukuran
    rows.forEach(baris => {
        const waktuAsli = ambilKolom(
            baris,
            ["waktu", "timestamp", "tanggal", "datetime", "date"]
        );

        const waktu = waktuCSV(waktuAsli);

        if (!waktu) return;

        data.push({
            waktu,

            suhu: angkaAtauNull(
                ambilKolom(baris, ["suhu", "temperature", "suhu_udara"])
            ),

            kelembapan_udara: angkaAtauNull(
                ambilKolom(baris, [
                    "kelembapan_udara",
                    "humidity",
                    "rh",
                    "kelembapan"
                ])
            ),

            kelembapan_tanah: angkaAtauNull(
                ambilKolom(baris, [
                    "kelembapan_tanah",
                    "soil_moisture",
                    "soil",
                    "tanah"
                ])
            ),

            mq135_adc: angkaAtauNull(
                ambilKolom(baris, ["mq135_adc", "adc_mq135"])
            ),

            mq135_respon_persen: angkaAtauNull(
                ambilKolom(baris, [
                    "mq135_respon_persen",
                    "indeks_gas",
                    "respons_gas",
                    "mq135_response",
                    "gas_response"
                ])
            ),

            status_risiko: baris.status_risiko || null
        });
    });

    return data.sort(
        (a, b) => new Date(a.waktu) - new Date(b.waktu)
    );
}

// ==========================================
// FORMAT WAKTU WIB
// ==========================================

function formatWaktu(waktu) {
    const date = new Date(waktu);

    if (isNaN(date.getTime())) return "-";

    return new Intl.DateTimeFormat("id-ID", {
        timeZone: TIME_ZONE,
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    }).format(date);
}

function formatJam(waktu) {
    const date = new Date(waktu);

    if (isNaN(date.getTime())) return "-";

    return new Intl.DateTimeFormat("id-ID", {
        timeZone: TIME_ZONE,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    }).format(date);
}

// ==========================================
// ANALISIS SUHU
// ==========================================

function analisisSuhu(suhu) {
    if (suhu === null) {
        return {
            status: "TIDAK ADA DATA",
            keterangan: "Pembacaan suhu belum tersedia",
            kelas: "info",
            level: 0
        };
    }

    if (
        suhu >= SUHU_MIN_PENDUKUNG &&
        suhu <= SUHU_MAX_PENDUKUNG
    ) {
        return {
            status: "KONDISI PENDUKUNG",
            keterangan: "Suhu berada pada rentang pendukung 20–28 °C",
            kelas: "pendukung",
            level: 0
        };
    }

    return {
        status: "TERPANTAU",
        keterangan: "Suhu berada di luar rentang pendukung 20–28 °C",
        kelas: "info",
        level: 0
    };
}

// ==========================================
// ANALISIS KELEMBAPAN UDARA
// ==========================================

function analisisUdara(udara) {
    if (udara === null) {
        return {
            status: "TIDAK ADA DATA",
            keterangan: "Pembacaan kelembapan udara belum tersedia",
            kelas: "info",
            level: 0
        };
    }

    if (udara > UDARA_TINGGI) {
        return {
            status: "WASPADA",
            keterangan: "Kelembapan udara tinggi, melebihi 85%",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "NORMAL",
        keterangan: "Kelembapan udara tidak melebihi 85%",
        kelas: "normal",
        level: 0
    };
}

// ==========================================
// ANALISIS KELEMBAPAN TANAH
// ==========================================

function analisisTanah(tanah) {
    if (tanah === null) {
        return {
            status: "TIDAK ADA DATA",
            keterangan: "Pembacaan kelembapan tanah belum tersedia",
            kelas: "info",
            level: 0
        };
    }

    if (tanah < TANAH_MIN) {
        return {
            status: "WASPADA",
            keterangan: "Tanah terlalu kering, di bawah 30%",
            kelas: "waspada",
            level: 1
        };
    }

    if (tanah > TANAH_MAX) {
        return {
            status: "BAHAYA",
            keterangan: "Tanah terlalu basah, melebihi 80%",
            kelas: "bahaya",
            level: 2
        };
    }

    return {
        status: "NORMAL",
        keterangan: "Kelembapan tanah dalam rentang 30–80%",
        kelas: "normal",
        level: 0
    };
}

// ==========================================
// ANALISIS RESPONS GAS MQ135
// ==========================================

function analisisGas(responsGas) {
    if (responsGas === null) {
        return {
            status: "TIDAK ADA DATA",
            keterangan: "Respons gas MQ135 belum tersedia",
            kelas: "info",
            level: 0
        };
    }

    if (responsGas >= MQ135_BATAS_ANOMALI) {
        return {
            status: "ANOMALI GAS",
            keterangan: "Respons gas meningkat ≥20% dari baseline",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "NORMAL",
        keterangan: "Respons gas belum melewati ambang 20%",
        kelas: "normal",
        level: 0
    };
}

// ==========================================
// STATUS KARTU SENSOR
// ==========================================

function tampilkanStatusKartu(id, hasil) {
    const target = el(id);

    if (!target) return;

    target.textContent = hasil.status;
    target.className = `sensor-state ${hasil.kelas}`;
}

// ==========================================
// STATUS PANEL SENSOR
// ==========================================

function tampilkanPanelStatus(id, hasil) {
    const target = el(id);

    if (!target) return;

    target.textContent = hasil.status;

    target.style.color =
        hasil.kelas === "bahaya" ? "#b91c1c" :
        hasil.kelas === "waspada" ? "#b45309" :
        hasil.kelas === "pendukung" ? "#3730a3" :
        hasil.kelas === "normal" ? "#166534" :
        "#1e40af";
}

// ==========================================
// KESIMPULAN KESELURUHAN
// ==========================================

function tampilkanKesimpulan(suhu, udara, tanah, gas) {
    const badge = el("statusRisiko");
    const pesan = el("pesanKesimpulan");

    if (!badge || !pesan) return;

    const semuaAda =
        suhu.status !== "TIDAK ADA DATA" &&
        udara.status !== "TIDAK ADA DATA" &&
        tanah.status !== "TIDAK ADA DATA" &&
        gas.status !== "TIDAK ADA DATA";

    if (!semuaAda) {
        badge.textContent = "DATA BELUM LENGKAP";
        badge.className = "risk-badge";
        pesan.textContent = "Menunggu seluruh pembacaan sensor tersedia.";
        return;
    }

    const masalah = [];

    if (tanah.level === 2) {
        masalah.push("Tanah terlalu basah");
    } else if (tanah.level === 1) {
        masalah.push("Tanah terlalu kering");
    }

    if (udara.level === 1) {
        masalah.push("Kelembapan udara tinggi");
    }

    if (gas.level === 1) {
        masalah.push("Respons gas MQ-135 meningkat");
    }

    badge.className = "risk-badge";

    if (tanah.level === 2) {
        badge.textContent = "BAHAYA";
        badge.classList.add("berisiko");
        pesan.textContent = masalah.join(". ") +
            ". Perlu pemeriksaan kondisi lingkungan.";
    } else if (masalah.length > 0) {
        badge.textContent = "WASPADA";
        badge.classList.add("waspada");
        pesan.textContent = masalah.join(". ") +
            ". Perlu pemantauan lebih lanjut.";
    } else {
        badge.textContent = "NORMAL";
        badge.classList.add("normal");
        pesan.textContent =
            "Belum ditemukan parameter yang melewati ambang peringatan.";
    }

    if (
        suhu.status === "KONDISI PENDUKUNG" &&
        udara.level === 1
    ) {
        pesan.textContent +=
            " Suhu dan kelembapan juga berada pada kondisi lingkungan pendukung.";
    }
}

// ==========================================
// MENAMPILKAN DATA SENSOR
// ==========================================

function loadLatestData(data) {
    if (!data.length) {
        return;
    }

    const terbaru = data[data.length - 1];

    const suhu = terbaru.suhu;
    const udara = terbaru.kelembapan_udara;
    const tanah = terbaru.kelembapan_tanah;

    const mqADC = terbaru.mq135_adc;
    const mqRespons = terbaru.mq135_respon_persen;

    if (el("suhu")) {
        el("suhu").textContent =
            suhu === null ? "-- °C" : suhu.toFixed(1) + " °C";
    }

    if (el("kelembapanUdara")) {
        el("kelembapanUdara").textContent =
            udara === null ? "-- %" : udara.toFixed(1) + " %";
    }

    if (el("kelembapanTanah")) {
        el("kelembapanTanah").textContent =
            tanah === null ? "-- %" : tanah.toFixed(1) + " %";
    }

    if (el("mq135")) {
        el("mq135").textContent =
            mqRespons === null ? "-- %" : mqRespons.toFixed(1) + " %";
    }

    const hasilSuhu = analisisSuhu(suhu);
    const hasilUdara = analisisUdara(udara);
    const hasilTanah = analisisTanah(tanah);
    const hasilGas = analisisGas(mqRespons);

    tampilkanStatusKartu("suhuKondisi", hasilSuhu);
    tampilkanStatusKartu("udaraKondisi", hasilUdara);
    tampilkanStatusKartu("tanahKondisi", hasilTanah);
    tampilkanStatusKartu("gasKondisi", hasilGas);

    if (el("suhuStatus")) {
        el("suhuStatus").textContent =
            suhu === null ? "--" : suhu.toFixed(1) + " °C";
    }

    if (el("udaraStatus")) {
        el("udaraStatus").textContent =
            udara === null ? "--" : udara.toFixed(1) + " %";
    }

    if (el("tanahStatus")) {
        el("tanahStatus").textContent =
            tanah === null ? "--" : tanah.toFixed(1) + " %";
    }

    if (el("gasStatusDetail")) {
        el("gasStatusDetail").textContent =
            mqADC === null ? "ADC: --" : "ADC: " + mqADC.toFixed(0);
    }

    if (el("suhuStatusDetail")) {
        el("suhuStatusDetail").textContent =
            hasilSuhu.status + " — " + hasilSuhu.keterangan;
    }

    if (el("udaraStatusDetail")) {
        el("udaraStatusDetail").textContent =
            hasilUdara.status + " — " + hasilUdara.keterangan;
    }

    if (el("tanahStatusDetail")) {
        el("tanahStatusDetail").textContent =
            hasilTanah.status + " — " + hasilTanah.keterangan;
    }

    if (el("gasPanelKeterangan")) {
        el("gasPanelKeterangan").textContent =
            hasilGas.status + " — " + hasilGas.keterangan;
    }

    if (el("gasMeterFill")) {
        const lebar = mqRespons === null
            ? 0
            : Math.max(0, Math.min(100, mqRespons));

        el("gasMeterFill").style.width = lebar + "%";
    }

    tampilkanKesimpulan(
        hasilSuhu,
        hasilUdara,
        hasilTanah,
        hasilGas
    );
}

// ==========================================
// RIWAYAT SENSOR
// ==========================================

function loadHistory(data) {
    const table = el("historyTable");

    if (!table) return;

    if (!data.length) {
        table.innerHTML =
            '<tr><td colspan="5">Belum ada data sensor</td></tr>';
        return;
    }

    const terbaruDulu = data.slice().reverse();

    table.innerHTML = terbaruDulu.map(item => `
        <tr>
            <td>${formatWaktu(item.waktu)}</td>
            <td>${item.suhu === null ? "-" : item.suhu.toFixed(1)}</td>
            <td>${item.kelembapan_udara === null ? "-" : item.kelembapan_udara.toFixed(1)}</td>
            <td>${item.kelembapan_tanah === null ? "-" : item.kelembapan_tanah.toFixed(1)}</td>
            <td>${item.mq135_respon_persen === null ? "-" : item.mq135_respon_persen.toFixed(1) + " %"}</td>
        </tr>
    `).join("");

    updateChart(data);
}

// ==========================================
// GRAFIK SENSOR
// ==========================================

function updateChart(data) {
    const canvas = el("sensorChart");

    if (!canvas || typeof Chart === "undefined") return;

    const chartData = {
        labels: data.map(item => formatJam(item.waktu)),

        datasets: [
            {
                label: "Suhu (°C)",
                data: data.map(item => item.suhu),
                borderColor: "#e67e22",
                backgroundColor: "rgba(230,126,34,0.1)",
                tension: 0.3,
                spanGaps: true
            },
            {
                label: "Kelembapan Udara (%)",
                data: data.map(item => item.kelembapan_udara),
                borderColor: "#3498db",
                backgroundColor: "rgba(52,152,219,0.1)",
                tension: 0.3,
                spanGaps: true
            },
            {
                label: "Kelembapan Tanah (%)",
                data: data.map(item => item.kelembapan_tanah),
                borderColor: "#27ae60",
                backgroundColor: "rgba(39,174,96,0.1)",
                tension: 0.3,
                spanGaps: true
            },
            {
                label: "Respons Gas MQ135 (%)",
                data: data.map(item => item.mq135_respon_persen),
                borderColor: "#8e44ad",
                backgroundColor: "rgba(142,68,173,0.1)",
                tension: 0.3,
                spanGaps: true
            }
        ]
    };

    if (sensorChart === null) {
        sensorChart = new Chart(canvas, {
            type: "line",
            data: chartData,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    intersect: false,
                    mode: "index"
                },
                scales: {
                    y: {
                        beginAtZero: true
                    }
                }
            }
        });
    } else {
        sensorChart.data = chartData;
        sensorChart.update();
    }
}

// ==========================================
// PREVIEW CSV
// ==========================================

function tampilkanPreviewCSV(data) {
    const preview = el("csvPreview");

    if (!preview) return;

    const contoh = data.slice(0, 5);

    preview.innerHTML = `
        <strong>Pratinjau 5 data pertama</strong>
        <table>
            <thead>
                <tr>
                    <th>Waktu</th>
                    <th>Suhu</th>
                    <th>Udara</th>
                    <th>Tanah</th>
                    <th>Respons Gas</th>
                </tr>
            </thead>
            <tbody>
                ${contoh.map(item => `
                    <tr>
                        <td>${formatWaktu(item.waktu)}</td>
                        <td>${item.suhu ?? "-"}</td>
                        <td>${item.kelembapan_udara ?? "-"}</td>
                        <td>${item.kelembapan_tanah ?? "-"}</td>
                        <td>${item.mq135_respon_persen ?? "-"}</td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
}

// ==========================================
// UPLOAD CSV
// ==========================================

function uploadCSV() {
    const input = el("csvFileInput");
    const file = input?.files?.[0];

    if (!file) {
        alert("Pilih file CSV terlebih dahulu.");
        return;
    }

    if (!file.name.toLowerCase().endsWith(".csv")) {
        alert("Format file harus CSV.");
        return;
    }

    const reader = new FileReader();

    reader.onload = function(event) {
        try {
            const rows = parseCSV(event.target.result);
            const data = konversiCSV(rows);

            if (!data.length) {
                throw new Error(
                    "Tidak ada data valid. Periksa kolom waktu dan data sensor."
                );
            }

            const lengkap = data.some(item =>
                item.suhu !== null ||
                item.kelembapan_udara !== null ||
                item.kelembapan_tanah !== null ||
                item.mq135_respon_persen !== null
            );

            if (!lengkap) {
                throw new Error("Kolom sensor tidak ditemukan dalam CSV.");
            }

            csvMode = true;
            namaFileCSV = file.name;
            dashboardData = data;

            loadLatestData(data);
            loadHistory(data);
            tampilkanPreviewCSV(data);

            if (el("connectionStatus")) {
                el("connectionStatus").textContent = "Mode CSV aktif";
            }

            if (el("csvModeBadge")) {
                el("csvModeBadge").textContent = "MODE CSV";
            }

            if (el("csvInfo")) {
                el("csvInfo").textContent =
                    `Berhasil membaca ${data.length} data dari file ${file.name}. Dashboard sekarang menggunakan data CSV.`;
            }

        } catch (error) {
            console.error("Kesalahan CSV:", error);
            alert("Gagal membaca CSV: " + error.message);
        }
    };

    reader.onerror = function() {
        alert("File CSV gagal dibaca.");
    };

    reader.readAsText(file, "UTF-8");
}

// ==========================================
// KEMBALI KE MODE ONLINE
// ==========================================

function kembaliKeOnline() {
    csvMode = false;
    namaFileCSV = "";

    if (el("csvModeBadge")) {
        el("csvModeBadge").textContent = "MODE ONLINE";
    }

    if (el("csvInfo")) {
        el("csvInfo").textContent =
            "Dashboard kembali menggunakan data Supabase.";
    }

    if (el("csvPreview")) {
        el("csvPreview").innerHTML = "";
    }

    if (el("csvFileInput")) {
        el("csvFileInput").value = "";
    }

    refreshDashboard();
}

// ==========================================
// REFRESH DASHBOARD ONLINE
// ==========================================

async function refreshDashboard() {
    if (csvMode) return;

    try {
        const rows = await ambilDataSupabase();
        const data = kelompokkanData(rows);

        dashboardData = data;

        if (!data.length) {
            if (el("connectionStatus")) {
                el("connectionStatus").textContent = "Belum ada data sensor";
            }
            return;
        }

        loadLatestData(data);
        loadHistory(data);

        if (el("connectionStatus")) {
            el("connectionStatus").textContent = "Terhubung ke Supabase";
        }

    } catch (error) {
        if (el("connectionStatus")) {
            el("connectionStatus").textContent =
                "Gagal terhubung ke Supabase";
        }

        console.error("Kesalahan mengambil data Supabase:", error);
    }
}

// ==========================================
// EVENT LISTENER
// ==========================================

document.addEventListener("DOMContentLoaded", function() {
    if (el("btnUploadCSV")) {
        el("btnUploadCSV").addEventListener("click", uploadCSV);
    }

    if (el("btnKembaliOnline")) {
        el("btnKembaliOnline").addEventListener("click", kembaliKeOnline);
    }

    refreshDashboard();

    setInterval(refreshDashboard, 5000);
});
