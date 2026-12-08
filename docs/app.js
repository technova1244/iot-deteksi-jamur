
let sensorChart = null;

// ==========================================
// KONFIGURASI SUPABASE
// ==========================================

const SUPABASE_URL = "https://bzpylhtsehhvruwswkza.supabase.co";
const SUPABASE_KEY = "sb_publishable_lyFWwiSfXRcG4Mncr9qBq_QWZYOQoOt";

const SUPABASE_TABLE = `${SUPABASE_URL}/rest/v1/data_sensor`;
const TIME_ZONE = "Asia/Jakarta";

const el = (id) => document.getElementById(id);

// ==========================================
// AMBANG BATAS SENSOR LINGKUNGAN
// ==========================================

// SUHU DHT22 (°C)

const SUHU_DINGIN_MAX = 23;
const SUHU_RENDAH_MAX = 25;
const SUHU_NORMAL_MAX = 33;

// KELEMBAPAN UDARA (%)

const UDARA_KERING_MAX = 55;
const UDARA_NORMAL_MAX = 70;
const UDARA_LEMBAP_MAX = 80;

// KELEMBAPAN TANAH (%)

const TANAH_KERING_MAX = 40;
const TANAH_NORMAL_MAX = 60;
const TANAH_LEMBAP_MAX = 70;

// ==========================================
// KLASIFIKASI TCS3200
// ==========================================

// Klasifikasi diperoleh dari ESP32.
// Nilai K0, K1, dan K2 harus ditentukan
// melalui proses kalibrasi sampel daun.

const STATUS_TCS3200 = {
    K0: {
        kode: "K0",
        label: "K0 | Warna Daun Sesuai Acuan",
        keterangan:
            "Karakteristik warna daun berada dalam rentang referensi daun sehat.",
        kelas: "normal"
    },

    K1: {
        kode: "K1",
        label: "K1 | Perubahan Warna Terdeteksi",
        keterangan:
            "Terdapat perbedaan karakteristik warna daun dibandingkan dengan rentang acuan. Disarankan melakukan pemeriksaan lebih lanjut.",
        kelas: "waspada"
    },

    K2: {
        kode: "K2",
        label: "K2 | Penyimpangan Warna Signifikan",
        keterangan:
            "Perbedaan karakteristik warna daun cukup besar dari rentang acuan. Diperlukan pemeriksaan visual lebih lanjut.",
        kelas: "bahaya"
    }
};

// ==========================================
// VALIDASI ANGKA
// ==========================================

function angkaAtauNull(nilai) {
    if (nilai === null || nilai === undefined || nilai === "") {
        return null;
    }

    const hasil = Number(nilai);

    return Number.isFinite(hasil) ? hasil : null;
}

function escapeHTML(nilai) {
    return String(nilai ?? "").replace(/[&<>"']/g, karakter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[karakter]);
}

// ==========================================
// MENGAMBIL DATA SUPABASE
// ==========================================

async function ambilDataSupabase() {

    const response = await fetch(
        `${SUPABASE_TABLE}?select=*&order=waktu.desc&limit=200`,
        {
            headers: {
                apikey: SUPABASE_KEY,
                Authorization: `Bearer ${SUPABASE_KEY}`
            },
            cache: "no-store"
        }
    );

    if (!response.ok) {
        throw new Error(await response.text());
    }

    return await response.json();
}

// ==========================================
// KELOMPOKKAN DATA BERDASARKAN WAKTU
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

                tcs3200_red: null,
                tcs3200_green: null,
                tcs3200_blue: null,

                status_tcs3200: null,
                status_risiko: null
            };
        }

        const nilai = angkaAtauNull(item.nilai);

        // DATA SUHU

        if (item.nama_sensor === "suhu") {
            kelompok[waktu].suhu = nilai;
        }

        // DATA KELEMBAPAN UDARA

        if (item.nama_sensor === "kelembapan_udara") {
            kelompok[waktu].kelembapan_udara = nilai;
        }

        // DATA KELEMBAPAN TANAH

        if (item.nama_sensor === "kelembapan_tanah") {
            kelompok[waktu].kelembapan_tanah = nilai;
        }

        // DATA TCS3200 RED

        if (
            item.nama_sensor === "tcs3200_red" ||
            item.nama_sensor === "tcs_red"
        ) {
            kelompok[waktu].tcs3200_red = nilai;
        }

        // DATA TCS3200 GREEN

        if (
            item.nama_sensor === "tcs3200_green" ||
            item.nama_sensor === "tcs_green"
        ) {
            kelompok[waktu].tcs3200_green = nilai;
        }

        // DATA TCS3200 BLUE

        if (
            item.nama_sensor === "tcs3200_blue" ||
            item.nama_sensor === "tcs_blue"
        ) {
            kelompok[waktu].tcs3200_blue = nilai;
        }

        // STATUS TCS3200

        if (item.status_tcs3200) {
            kelompok[waktu].status_tcs3200 =
                String(item.status_tcs3200).trim().toUpperCase();
        }

        // STATUS LINGKUNGAN

        if (item.status_risiko) {
            kelompok[waktu].status_risiko = item.status_risiko;
        }

    });

    return Object.values(kelompok).sort(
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
// ANALISIS SUHU DHT22
// ==========================================

function analisisSuhu(suhu) {

    if (suhu === null) {
        return {
            status: "TIDAK ADA DATA",
            keterangan: "Pembacaan suhu belum tersedia.",
            kelas: "info",
            level: 0
        };
    }

    if (suhu < SUHU_DINGIN_MAX) {
        return {
            status: "WARNING",
            keterangan: "Suhu terlalu dingin (di bawah 23 °C).",
            kelas: "waspada",
            level: 1
        };
    }

    if (suhu <= SUHU_RENDAH_MAX) {
        return {
            status: "WARNING",
            keterangan: "Suhu rendah (23–25 °C).",
            kelas: "waspada",
            level: 1
        };
    }

    if (suhu <= SUHU_NORMAL_MAX) {
        return {
            status: "NORMAL",
            keterangan: "Suhu normal (26–33 °C).",
            kelas: "normal",
            level: 0
        };
    }

    return {
        status: "WARNING",
        keterangan: "Suhu terlalu tinggi (di atas 33 °C).",
        kelas: "waspada",
        level: 1
    };
}

// ==========================================
// ANALISIS KELEMBAPAN UDARA
// ==========================================

function analisisUdara(udara) {

    if (udara === null) {
        return {
            status: "TIDAK ADA DATA",
            keterangan: "Pembacaan kelembapan udara belum tersedia.",
            kelas: "info",
            level: 0
        };
    }

    if (udara < UDARA_KERING_MAX) {
        return {
            status: "WARNING",
            keterangan: "Udara terlalu kering (di bawah 55%).",
            kelas: "waspada",
            level: 1
        };
    }

    if (udara <= UDARA_NORMAL_MAX) {
        return {
            status: "NORMAL",
            keterangan: "Kelembapan udara normal (55–70%).",
            kelas: "normal",
            level: 0
        };
    }

    if (udara < UDARA_LEMBAP_MAX) {
        return {
            status: "WARNING",
            keterangan: "Udara terlalu lembap (di atas 70% hingga di bawah 80%).",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "KRITIS",
        keterangan: "Kelembapan sangat tinggi (80% ke atas).",
        kelas: "bahaya",
        level: 2
    };
}

// ==========================================
// ANALISIS KELEMBAPAN TANAH
// ==========================================

function analisisTanah(tanah) {

    if (tanah === null) {
        return {
            status: "TIDAK ADA DATA",
            keterangan: "Pembacaan kelembapan tanah belum tersedia.",
            kelas: "info",
            level: 0
        };
    }

    if (tanah < TANAH_KERING_MAX) {
        return {
            status: "KRITIS",
            keterangan: "Tanah terlalu kering (di bawah 40%).",
            kelas: "bahaya",
            level: 2
        };
    }

    if (tanah <= TANAH_NORMAL_MAX) {
        return {
            status: "NORMAL",
            keterangan: "Kelembapan tanah normal (40–60%).",
            kelas: "normal",
            level: 0
        };
    }

    if (tanah <= TANAH_LEMBAP_MAX) {
        return {
            status: "WARNING",
            keterangan: "Tanah terlalu lembap (di atas 60% hingga 70%).",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "KRITIS",
        keterangan: "Tanah terlalu basah (di atas 70%).",
        kelas: "bahaya",
        level: 2
    };
}

// ==========================================
// ANALISIS STATUS TCS3200
// ==========================================

function analisisTCS3200(status) {

    if (!status || !STATUS_TCS3200[status]) {
        return {
            kode: "--",
            label: "Belum Ada Klasifikasi",
            keterangan:
                "Data klasifikasi warna daun belum tersedia.",
            kelas: "info"
        };
    }

    return STATUS_TCS3200[status];
}

// ==========================================
// MENAMPILKAN STATUS KARTU
// ==========================================

function tampilkanStatusKartu(id, hasil) {

    const target = el(id);

    if (!target) return;

    target.textContent = hasil.status || hasil.label;

    target.className = `sensor-state ${hasil.kelas}`;
}

// ==========================================
// MENAMPILKAN STATUS PANEL
// ==========================================

function tampilkanPanelStatus(id, hasil) {

    const target = el(id);

    if (!target) return;

    target.textContent = hasil.status;

    target.style.color =
        hasil.kelas === "bahaya" ? "#b91c1c" :
        hasil.kelas === "waspada" ? "#b45309" :
        hasil.kelas === "normal" ? "#166534" :
        "#1e40af";
}

// ==========================================
// KESIMPULAN KONDISI LINGKUNGAN
// ==========================================

function tampilkanKesimpulan(suhu, udara, tanah) {

    const badge = el("statusRisiko");
    const pesan = el("pesanKesimpulan");

    if (!badge || !pesan) return;

    const semuaAda = [suhu, udara, tanah].every(
        item => item.status !== "TIDAK ADA DATA"
    );

    if (!semuaAda) {

        badge.textContent = "DATA BELUM LENGKAP";
        badge.className = "risk-badge";

        pesan.textContent =
            "Menunggu seluruh pembacaan sensor lingkungan tersedia.";

        return;
    }

    const hasil = [suhu, udara, tanah];

    const kritis = hasil.some(item => item.level === 2);
    const warning = hasil.some(item => item.level === 1);

    const masalah = hasil
        .filter(item => item.level > 0)
        .map(item => item.keterangan);

    badge.className = "risk-badge";

    if (kritis) {

        badge.textContent = "KRITIS";
        badge.classList.add("berisiko");

        pesan.textContent =
            masalah.join(" ") +
            " Perlu pemeriksaan kondisi lingkungan.";

    } else if (warning) {

        badge.textContent = "WARNING";
        badge.classList.add("waspada");

        pesan.textContent =
            masalah.join(" ") +
            " Perlu pemantauan lebih lanjut.";

    } else {

        badge.textContent = "NORMAL";
        badge.classList.add("normal");

        pesan.textContent =
            "Seluruh parameter lingkungan berada dalam batas normal.";
    }
}

// ==========================================
// MEMPERBARUI KARTU DAN PANEL SENSOR
// ==========================================

function loadLatestData(data) {

    if (!data.length) {

        if (el("connectionStatus")) {
            el("connectionStatus").textContent =
                "Belum ada data sensor";
        }

        return;
    }

    const terbaru = data[data.length - 1];

    const suhu = terbaru.suhu;
    const udara = terbaru.kelembapan_udara;
    const tanah = terbaru.kelembapan_tanah;

    const red = terbaru.tcs3200_red;
    const green = terbaru.tcs3200_green;
    const blue = terbaru.tcs3200_blue;

    const statusTCS = terbaru.status_tcs3200;

    // ======================================
    // KARTU UTAMA
    // ======================================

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

    // ======================================
    // ANALISIS SENSOR
    // ======================================

    const hasilSuhu = analisisSuhu(suhu);
    const hasilUdara = analisisUdara(udara);
    const hasilTanah = analisisTanah(tanah);
    const hasilTCS = analisisTCS3200(statusTCS);

    // ======================================
    // STATUS KARTU
    // ======================================

    tampilkanStatusKartu("suhuKondisi", hasilSuhu);
    tampilkanStatusKartu("udaraKondisi", hasilUdara);
    tampilkanStatusKartu("tanahKondisi", hasilTanah);

    if (el("tcsKondisi")) {
        el("tcsKondisi").textContent = hasilTCS.label;
        el("tcsKondisi").className =
            `sensor-state ${hasilTCS.kelas}`;
    }

    // ======================================
    // PANEL SUHU DAN KELEMBAPAN
    // ======================================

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

    // ======================================
    // PANEL TCS3200
    // ======================================

    if (el("tcsStatusDetail")) {
        el("tcsStatusDetail").textContent =
            hasilTCS.label;
    }

    if (el("tcsPanelKeterangan")) {
        el("tcsPanelKeterangan").textContent =
            hasilTCS.keterangan;
    }

    if (el("tcsRed")) {
        el("tcsRed").textContent =
            red === null ? "--" : red.toFixed(0);
    }

    if (el("tcsGreen")) {
        el("tcsGreen").textContent =
            green === null ? "--" : green.toFixed(0);
    }

    if (el("tcsBlue")) {
        el("tcsBlue").textContent =
            blue === null ? "--" : blue.toFixed(0);
    }

    // ======================================
    // KESIMPULAN LINGKUNGAN
    // ======================================

    tampilkanKesimpulan(
        hasilSuhu,
        hasilUdara,
        hasilTanah
    );

    // ======================================
    // STATUS KONEKSI
    // ======================================

    if (el("connectionStatus")) {
        el("connectionStatus").textContent =
            "Terhubung ke Supabase";
    }
}

// ==========================================
// RIWAYAT SENSOR
// ==========================================

function loadHistory(data) {

    const table = el("historyTable");

    if (!table) return;

    if (!data.length) {

        table.innerHTML =
            '<tr><td colspan="8">Belum ada data sensor</td></tr>';

        updateChart([]);

        return;
    }

    const terbaruDulu = data.slice().reverse();

    table.innerHTML = terbaruDulu.map(item => {

        const hasilTCS = analisisTCS3200(
            item.status_tcs3200
        );

        return `
            <tr>

                <td>${escapeHTML(formatWaktu(item.waktu))}</td>

                <td>
                    ${item.suhu === null ? "-" : item.suhu.toFixed(1)}
                </td>

                <td>
                    ${item.kelembapan_udara === null
                        ? "-"
                        : item.kelembapan_udara.toFixed(1)}
                </td>

                <td>
                    ${item.kelembapan_tanah === null
                        ? "-"
                        : item.kelembapan_tanah.toFixed(1)}
                </td>

                <td>
                    ${item.tcs3200_red === null
                        ? "-"
                        : item.tcs3200_red.toFixed(0)}
                </td>

                <td>
                    ${item.tcs3200_green === null
                        ? "-"
                        : item.tcs3200_green.toFixed(0)}
                </td>

                <td>
                    ${item.tcs3200_blue === null
                        ? "-"
                        : item.tcs3200_blue.toFixed(0)}
                </td>

                <td class="table-status">
                    ${escapeHTML(hasilTCS.label)}
                </td>

            </tr>
        `;

    }).join("");

    updateChart(data);
}

// ==========================================
// GRAFIK SENSOR LINGKUNGAN
// ==========================================

function updateChart(data) {

    const canvas = el("sensorChart");

    if (!canvas || typeof Chart === "undefined") return;

    const labels = data.map(
        item => formatJam(item.waktu)
    );

    const chartData = {

        labels,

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

                plugins: {
                    legend: {
                        position: "bottom"
                    }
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
// REFRESH DASHBOARD
// ==========================================

async function refreshDashboard() {

    try {

        const rows = await ambilDataSupabase();

        const data = kelompokkanData(rows);

        loadLatestData(data);

        loadHistory(data);

    } catch (error) {

        if (el("connectionStatus")) {

            el("connectionStatus").textContent =
                "Gagal terhubung ke Supabase";
        }

        console.error(
            "Kesalahan mengambil data Supabase:",
            error
        );
    }
}

// ==========================================
// DOWNLOAD RIWAYAT SENSOR KE CSV
// ==========================================

async function downloadCSV() {

    const tombol = el("downloadCSV");

    try {

        if (tombol) {
            tombol.disabled = true;
            tombol.textContent = "Mengunduh...";
        }

        const rows = await ambilDataSupabase();

        if (!rows.length) {

            alert("Belum ada data sensor untuk diunduh!");

            return;
        }

        const data = kelompokkanData(rows);

        const header = [

            "Waktu",

            "Suhu (C)",

            "Kelembapan Udara (%)",

            "Kelembapan Tanah (%)",

            "TCS3200 Red",

            "TCS3200 Green",

            "TCS3200 Blue",

            "Kode Status TCS3200",

            "Keterangan Status TCS3200",

            "Status Risiko Lingkungan"

        ];

        const csvRows = data.map(item => {

            const hasilTCS = analisisTCS3200(
                item.status_tcs3200
            );

            return [

                formatWaktu(item.waktu),

                item.suhu ?? "",

                item.kelembapan_udara ?? "",

                item.kelembapan_tanah ?? "",

                item.tcs3200_red ?? "",

                item.tcs3200_green ?? "",

                item.tcs3200_blue ?? "",

                hasilTCS.kode,

                hasilTCS.label,

                item.status_risiko ?? ""

            ];
        });

        const csvContent = [

            header,

            ...csvRows

        ].map(row =>

            row.map(value =>

                `"${String(value ?? "").replace(/"/g, '""')}"`

            ).join(";")

        ).join("\r\n");

        const blob = new Blob(

            ["\uFEFF" + csvContent],

            { type: "text/csv;charset=utf-8;" }

        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;

        link.download = "RubberGuard_Riwayat_TCS3200.csv";

        document.body.appendChild(link);

        link.click();

        document.body.removeChild(link);

        URL.revokeObjectURL(url);

    } catch (error) {

        console.error("Gagal mengunduh CSV:", error);

        alert("Gagal mengunduh data CSV!");

    } finally {

        if (tombol) {

            tombol.disabled = false;

            tombol.textContent = "⬇ Download CSV";
        }
    }
}

// ==========================================
// TOMBOL DOWNLOAD CSV
// ==========================================

const tombolDownload = el("downloadCSV");

if (tombolDownload) {

    tombolDownload.addEventListener(
        "click",
        downloadCSV
    );
}

// ==========================================
// MENJALANKAN DASHBOARD
// ==========================================

refreshDashboard();

setInterval(refreshDashboard, 5000);
