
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
// AMBANG KONDISI LINGKUNGAN
// ==========================================

const TANAH_MIN = 30;
const TANAH_MAX = 80;

const SUHU_MIN_PENDUKUNG = 20;
const SUHU_MAX_PENDUKUNG = 28;

const UDARA_TINGGI = 85;

// Ambang respons gas MQ135
const MQ135_BATAS_ANOMALI = 20;


// ==========================================
// VALIDASI NILAI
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
                "apikey": SUPABASE_KEY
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
// MENAMPILKAN INDIKATOR SENSOR
// ==========================================

function setIndikator(
    id,
    keteranganId,
    status,
    keterangan,
    kelas
) {
    const indikator = el(id);
    const detail = el(keteranganId);

    if (indikator) {
        indikator.textContent = status;
        indikator.className = `sensor-indicator ${kelas}`;
    }

    if (detail) {
        detail.textContent = keterangan;
    }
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
            keterangan: "Suhu berada pada rentang pendukung beberapa jenis jamur",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "TERPANTAU",
        keterangan: "Suhu berada di luar rentang pendukung pada acuan",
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
        status: "TERPANTAU",
        keterangan: "Kelembapan udara belum melewati ambang 85%",
        kelas: "info",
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
            keterangan: "Tanah terlalu kering",
            kelas: "waspada",
            level: 1
        };
    }

    if (tanah > TANAH_MAX) {
        return {
            status: "BAHAYA",
            keterangan: "Tanah terlalu basah",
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
        keterangan: "Respons gas belum melewati ambang anomali 20%",
        kelas: "normal",
        level: 0
    };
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
        masalah.push("Terjadi peningkatan respons gas MQ135");
    }

    if (
        suhu.level === 1 &&
        udara.level === 1
    ) {
        masalah.push(
            "Kombinasi suhu dan kelembapan berada pada kondisi pendukung lingkungan"
        );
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
        badge.textContent = "TERPANTAU";
        badge.classList.add("normal");

        pesan.textContent =
            "Belum ditemukan parameter yang melewati ambang peringatan yang ditetapkan.";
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

    // ======================================
    // NILAI UTAMA SENSOR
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

    // MQ135 sekarang menampilkan respons gas (%)
    if (el("mq135")) {
        el("mq135").textContent =
            mqRespons === null
                ? "-- %"
                : mqRespons.toFixed(1) + " %";
    }

    // ======================================
    // ANALISIS SENSOR
    // ======================================

    const hasilSuhu = analisisSuhu(suhu);
    const hasilUdara = analisisUdara(udara);
    const hasilTanah = analisisTanah(tanah);
    const hasilGas = analisisGas(mqRespons);

    setIndikator(
        "suhuIndikator",
        "suhuKeterangan",
        hasilSuhu.status,
        hasilSuhu.keterangan,
        hasilSuhu.kelas
    );

    setIndikator(
        "udaraIndikator",
        "udaraKeterangan",
        hasilUdara.status,
        hasilUdara.keterangan,
        hasilUdara.kelas
    );

    setIndikator(
        "tanahIndikator",
        "tanahKeterangan",
        hasilTanah.status,
        hasilTanah.keterangan,
        hasilTanah.kelas
    );

    setIndikator(
        "gasIndikator",
        "gasKeterangan",
        hasilGas.status,
        hasilGas.keterangan,
        hasilGas.kelas
    );

    // ======================================
    // PANEL KONDISI SENSOR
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

    // Detail MQ135 menampilkan ADC
    if (el("gasStatusDetail")) {
        el("gasStatusDetail").textContent =
            mqADC === null
                ? "ADC: --"
                : "ADC: " + mqADC.toFixed(0);
    }

    if (el("suhuStatusDetail")) {
        el("suhuStatusDetail").textContent =
            hasilSuhu.keterangan;
    }

    if (el("udaraStatusDetail")) {
        el("udaraStatusDetail").textContent =
            hasilUdara.keterangan;
    }

    if (el("tanahStatusDetail")) {
        el("tanahStatusDetail").textContent =
            hasilTanah.keterangan;
    }

    if (el("gasPanelKeterangan")) {
        el("gasPanelKeterangan").textContent =
            hasilGas.keterangan;
    }

    // ======================================
    // METER RESPONS GAS
    // ======================================

    if (el("gasMeterFill") && mqRespons !== null) {
        const lebar = Math.max(
            0,
            Math.min(100, mqRespons)
        );

        el("gasMeterFill").style.width = lebar + "%";
    }

    // ======================================
    // KESIMPULAN
    // ======================================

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
// MENJALANKAN DASHBOARD
// ==========================================

refreshDashboard();

setInterval(refreshDashboard, 5000);
