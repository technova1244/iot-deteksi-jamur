
let sensorChart = null;

// ==========================================
// KONFIGURASI SUPABASE
// ==========================================

const SUPABASE_URL = "https://bzpylhtsehhvruwswkza.supabase.co";
const SUPABASE_KEY = "sb_publishable_lyFWwiSfXRcG4Mncr9qBqQ_WZYOQoOt";

const SUPABASE_TABLE =
    `${SUPABASE_URL}/rest/v1/data_sensor`;

const TIME_ZONE = "Asia/Jakarta";

const el = (id) => document.getElementById(id);


// ==========================================
// MENGAMBIL DATA DARI SUPABASE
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
// MENGELOMPOKKAN DATA SENSOR BERDASARKAN WAKTU
// ==========================================

function kelompokkanData(rows) {
    const kelompok = {};

    rows.forEach(item => {
        const waktu = item.waktu;

        if (!kelompok[waktu]) {
            kelompok[waktu] = {
                waktu: waktu,
                suhu: null,
                kelembapan_udara: null,
                kelembapan_tanah: null,
                mq135: null,
                status_risiko: null
            };
        }

        const nilai = Number(item.nilai);

        if (item.nama_sensor === "suhu") {
            kelompok[waktu].suhu = nilai;
        }

        if (item.nama_sensor === "kelembapan_udara") {
            kelompok[waktu].kelembapan_udara = nilai;
        }

        if (item.nama_sensor === "kelembapan_tanah") {
            kelompok[waktu].kelembapan_tanah = nilai;
        }

        if (item.nama_sensor === "mq135") {
            kelompok[waktu].mq135 = nilai;
        }

        if (item.status_risiko) {
            kelompok[waktu].status_risiko =
                item.status_risiko;
        }
    });

    return Object.values(kelompok).sort(
        (a, b) => new Date(a.waktu) - new Date(b.waktu)
    );
}


// ==========================================
// FORMAT WAKTU INDONESIA - WIB
// ==========================================

function formatWaktu(waktu) {
    const date = new Date(waktu);

    if (isNaN(date.getTime())) {
        return "-";
    }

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


// ==========================================
// FORMAT JAM UNTUK GRAFIK - WIB
// ==========================================

function formatJam(waktu) {
    const date = new Date(waktu);

    if (isNaN(date.getTime())) {
        return "-";
    }

    return new Intl.DateTimeFormat("id-ID", {
        timeZone: TIME_ZONE,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    }).format(date);
}


// ==========================================
// TAMPILAN STATUS RISIKO
// ==========================================

function tampilkanStatusRisiko(status) {
    const nilai = String(status || "BELUM ADA DATA")
        .trim()
        .toUpperCase();

    let label = nilai;
    let warna = "#777";
    let kelas = "";

    if (nilai === "NORMAL") {
        label = "NORMAL";
        warna = "#16a34a";
        kelas = "normal";
    } else if (nilai === "WASPADA") {
        label = "WASPADA";
        warna = "#d97706";
        kelas = "waspada";
    } else if (
        nilai === "BERISIKO" ||
        nilai === "BERBAHAYA" ||
        nilai === "TINGGI"
    ) {
        label = nilai;
        warna = "#dc2626";
        kelas = "berisiko";
    }

    const targetIds = [
        "statusGas",
        "statusRisiko",
        "riskStatus",
        "statusRisikoDetail",
        "riskStatusDetail"
    ];

    targetIds.forEach(id => {
        const target = el(id);

        if (target) {
            target.textContent = label;
            target.style.color = warna;

            if (id === "statusRisiko") {
                target.classList.remove(
                    "normal",
                    "waspada",
                    "berisiko"
                );

                if (kelas) {
                    target.classList.add(kelas);
                }
            }
        }
    });

    const detailElement = el("gasStatusDetail");

    if (detailElement) {
        detailElement.textContent =
            "Status kondisi pohon karet";
    }
}


// ==========================================
// MEMPERBARUI KARTU SENSOR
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
    const mq135 = terbaru.mq135;

    if (suhu !== null && el("suhu")) {
        el("suhu").textContent =
            suhu.toFixed(1) + " °C";
    }

    if (udara !== null && el("kelembapanUdara")) {
        el("kelembapanUdara").textContent =
            udara.toFixed(1) + " %";
    }

    if (tanah !== null && el("kelembapanTanah")) {
        el("kelembapanTanah").textContent =
            tanah.toFixed(1) + " %";
    }

    if (mq135 !== null && el("mq135")) {
        el("mq135").textContent =
            mq135.toFixed(1) + " PPM";
    }

    // Panel kondisi sensor

    if (el("suhuStatus") && suhu !== null) {
        el("suhuStatus").textContent =
            suhu.toFixed(1) + " °C";
    }

    if (el("udaraStatus") && udara !== null) {
        el("udaraStatus").textContent =
            udara.toFixed(1) + " %";
    }

    if (el("tanahStatus") && tanah !== null) {
        el("tanahStatus").textContent =
            tanah.toFixed(1) + " %";
    }

    // Status keseluruhan pohon
    tampilkanStatusRisiko(terbaru.status_risiko);

    if (el("connectionStatus")) {
        el("connectionStatus").textContent =
            "Terhubung ke Supabase";
    }
}


// ==========================================
// MENAMPILKAN RIWAYAT SENSOR
// ==========================================

function loadHistory(data) {
    const table = el("historyTable");

    if (!table) return;

    if (!data.length) {
        table.innerHTML =
            '<tr><td colspan="5">Belum ada data sensor</td></tr>';
        return;
    }

    // Data terbaru ditampilkan paling atas
    const terbaruDulu = data.slice().reverse();

    table.innerHTML = terbaruDulu.map(item => `
        <tr>
            <td>${formatWaktu(item.waktu)}</td>
            <td>${item.suhu === null ? "-" : item.suhu.toFixed(1)}</td>
            <td>${item.kelembapan_udara === null ? "-" : item.kelembapan_udara.toFixed(1)}</td>
            <td>${item.kelembapan_tanah === null ? "-" : item.kelembapan_tanah.toFixed(1)}</td>
            <td>${item.mq135 === null ? "-" : item.mq135.toFixed(1) + " PPM"}</td>
        </tr>
    `).join("");

    updateChart(data);
}


// ==========================================
// MEMBUAT GRAFIK SENSOR
// ==========================================

function updateChart(data) {
    const canvas = el("sensorChart");

    if (!canvas || typeof Chart === "undefined") {
        return;
    }

    // Label grafik menggunakan WIB
    const labels = data.map(item =>
        formatJam(item.waktu)
    );

    const chartData = {
        labels: labels,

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
                label: "MQ135 (PPM)",
                data: data.map(item => item.mq135),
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
// MEMPERBARUI SELURUH DASHBOARD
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

// Memperbarui data setiap 5 detik
setInterval(refreshDashboard, 5000);
