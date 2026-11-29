
let sensorChart = null;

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
        nilai === ""
    ) {
        return null;
    }

    const hasil = Number(nilai);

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
// KELOMPOK DATA BERDASARKAN WAKTU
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

        if (item.nama_sensor === "mq135_respon_persen") {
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
// MENAMPILKAN STATUS KARTU UTAMA
// ==========================================

function tampilkanStatusKartu(id, hasil) {
    const target = el(id);

    if (!target) return;

    target.textContent = hasil.status;
    target.className = `sensor-state ${hasil.kelas}`;
}

// ==========================================
// MENAMPILKAN STATUS PANEL SENSOR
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
// KESIMPULAN KONDISI LINGKUNGAN
// ==========================================

function tampilkanKesimpulan(
    suhu,
    udara,
    tanah,
    gas
) {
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
        pesan.textContent =
            "Menunggu seluruh pembacaan sensor tersedia.";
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

    const bahaya = tanah.level === 2;
    const waspada = masalah.length > 0;

    badge.className = "risk-badge";

    if (bahaya) {
        badge.textContent = "BAHAYA";
        badge.classList.add("berisiko");

        pesan.textContent =
            masalah.join(". ") +
            ". Perlu pemeriksaan kondisi lingkungan.";
    } else if (waspada) {
        badge.textContent = "WASPADA";
        badge.classList.add("waspada");

        pesan.textContent =
            masalah.join(". ") +
            ". Perlu pemantauan lebih lanjut.";
    } else {
        badge.textContent = "NORMAL";
        badge.classList.add("normal");

        pesan.textContent =
            "Belum ditemukan parameter yang melewati ambang peringatan.";
    }

    if (
        suhu.level === 0 &&
        suhu.status === "KONDISI PENDUKUNG" &&
        udara.level === 1
    ) {
        pesan.textContent +=
            " Suhu dan kelembapan juga berada pada kondisi lingkungan pendukung.";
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
            mqRespons === null
                ? "-- %"
                : mqRespons.toFixed(1) + " %";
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
            mqADC === null
                ? "ADC: --"
                : "ADC: " + mqADC.toFixed(0);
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
            '<tr><td colspan="5">Belum ada data sensor</td></tr>';
        return;
    }

    const terbaruDulu = data.slice().reverse();

    table.innerHTML = terbaruDulu.map(item => `
        <tr>
            <td>${formatWaktu(item.waktu)}</td>

            <td>
                ${item.suhu === null ? "-" : item.suhu.toFixed(1)}
            </td>

            <td>
                ${item.kelembapan_udara === null ? "-" : item.kelembapan_udara.toFixed(1)}
            </td>

            <td>
                ${item.kelembapan_tanah === null ? "-" : item.kelembapan_tanah.toFixed(1)}
            </td>

            <td>
                ${
                    item.mq135_respon_persen === null
                        ? "-"
                        : item.mq135_respon_persen.toFixed(1) + " %"
                }
            </td>
        </tr>
    `).join("");

    updateChart(data);
}

// ==========================================
// GRAFIK SENSOR
// ==========================================

function updateChart(data) {
    const canvas = el("sensorChart");

    if (!canvas || typeof Chart === "undefined") {
        return;
    }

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
                tension: 0.3
            },
            {
                label: "Kelembapan Udara (%)",
                data: data.map(item => item.kelembapan_udara),
                borderColor: "#3498db",
                backgroundColor: "rgba(52,152,219,0.1)",
                tension: 0.3
            },
            {
                label: "Kelembapan Tanah (%)",
                data: data.map(item => item.kelembapan_tanah),
                borderColor: "#27ae60",
                backgroundColor: "rgba(39,174,96,0.1)",
                tension: 0.3
            },
            {
                label: "Respons Gas MQ135 (%)",
                data: data.map(item => item.mq135_respon_persen),
                borderColor: "#8e44ad",
                backgroundColor: "rgba(142,68,173,0.1)",
                tension: 0.3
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
        tombol.disabled = true;
        tombol.textContent = "Mengunduh...";

        // Mengambil data terbaru dari Supabase
        const rows = await ambilDataSupabase();

        if (!rows.length) {
            alert("Belum ada data sensor untuk diunduh!");
            return;
        }

        // Mengelompokkan data sensor berdasarkan waktu
        const data = kelompokkanData(rows);

        // Header CSV
        const header = [
            "Waktu",
            "Suhu (C)",
            "Kelembapan Udara (%)",
            "Kelembapan Tanah (%)",
            "MQ135 ADC",
            "Respons Gas MQ135 (%)",
            "Status Risiko"
        ];

        // Isi data CSV
        const csvRows = data.map(item => [
            formatWaktu(item.waktu),
            item.suhu ?? "",
            item.kelembapan_udara ?? "",
            item.kelembapan_tanah ?? "",
            item.mq135_adc ?? "",
            item.mq135_respon_persen ?? "",
            item.status_risiko ?? ""
        ]);

        // Membentuk format CSV
        const csvContent = [
            header,
            ...csvRows
        ].map(row =>
            row.map(value =>
                `"${String(value).replace(/"/g, '""')}"`
            ).join(";")
        ).join("\r\n");

        // Membuat file CSV
        const blob = new Blob(
            ["\uFEFF" + csvContent],
            { type: "text/csv;charset=utf-8;" }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;
        link.download = "RubberGuard_Riwayat_Sensor.csv";

        document.body.appendChild(link);
        link.click();

        document.body.removeChild(link);

        URL.revokeObjectURL(url);

    } catch (error) {
        console.error("Gagal mengunduh CSV:", error);
        alert("Gagal mengunduh data CSV!");

    } finally {
        tombol.disabled = false;
        tombol.textContent = "⬇ Download CSV";
    }
}

// ==========================================
// MENGHUBUNGKAN TOMBOL DOWNLOAD CSV
// ==========================================

el("downloadCSV").addEventListener("click", downloadCSV);

// ==========================================
// MENJALANKAN DASHBOARD
// ==========================================

refreshDashboard();

setInterval(refreshDashboard, 5000);
