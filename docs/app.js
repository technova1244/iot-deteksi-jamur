
let sensorChart = null;

// GANTI DENGAN DATA DARI PROJECT SUPABASE KAMU
const SUPABASE_URL = "https://bzpylhtsehhvruwswkza.supabase.co";
const SUPABASE_KEY = "sb_publishable_lyFWwiSfXRcG4Mncr9qBqQ_WZYOQoOt";

const SUPABASE_TABLE =
    `${SUPABASE_URL}/rest/v1/data_sensor`;

const el = (id) => document.getElementById(id);


// Mengambil data dari Supabase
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
        const pesan = await response.text();
        throw new Error(pesan);
    }

    return await response.json();
}


// Menggabungkan empat sensor berdasarkan waktu penyimpanan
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
                indeks_gas: null
            };
        }

        if (item.nama_sensor === "suhu") {
            kelompok[waktu].suhu = Number(item.nilai);
        }

        if (item.nama_sensor === "kelembapan_udara") {
            kelompok[waktu].kelembapan_udara = Number(item.nilai);
        }

        if (item.nama_sensor === "kelembapan_tanah") {
            kelompok[waktu].kelembapan_tanah = Number(item.nilai);
        }

        if (item.nama_sensor === "mq135") {
            kelompok[waktu].indeks_gas = Number(item.nilai);
        }
    });

    return Object.values(kelompok)
        .sort((a, b) =>
            new Date(a.waktu) - new Date(b.waktu)
        );
}


// Status gas berdasarkan skala ADC sementara
function statusGas(persentase) {
    if (persentase < 30) return "Normal";
    if (persentase < 60) return "Waspada";
    return "Tinggi";
}


// Memperbarui data sensor terbaru
function loadLatestData(data) {
    if (!data.length) {
        el("connectionStatus").textContent = "Belum ada data";
        return;
    }

    const terbaru = data[data.length - 1];

    const suhu = terbaru.suhu;
    const udara = terbaru.kelembapan_udara;
    const tanah = terbaru.kelembapan_tanah;
    const gas = terbaru.indeks_gas;

    if ([suhu, udara, tanah, gas].some(v => v === null)) {
        el("connectionStatus").textContent =
            "Data sensor belum lengkap";
        return;
    }

    // Mengubah ADC menjadi persentase skala ADC 0-4095
    const gasPersen = Math.max(
        0,
        Math.min(100, (gas / 4095) * 100)
    );

    el("suhu").textContent = suhu.toFixed(1) + " °C";
    el("kelembapanUdara").textContent = udara.toFixed(1) + " %";
    el("kelembapanTanah").textContent = tanah.toFixed(1) + " %";
    el("mq135").textContent = gas + " ADC";

    el("statusGas").textContent = statusGas(gasPersen);
    el("gasStatusDetail").textContent =
        gasPersen.toFixed(1) + "% skala ADC";

    el("gasMeterFill").style.width = gasPersen + "%";

    el("suhuStatus").textContent = suhu.toFixed(1) + " °C";
    el("udaraStatus").textContent = udara.toFixed(1) + " %";
    el("tanahStatus").textContent = tanah.toFixed(1) + " %";

    el("connectionStatus").textContent =
        "Terhubung ke Supabase";
}


// Mengubah waktu ke format lokal Indonesia
function formatWaktu(waktu) {
    const date = new Date(waktu);

    if (isNaN(date.getTime())) return waktu;

    return date.toLocaleString("id-ID");
}


// Menampilkan riwayat data
function loadHistory(data) {
    const table = el("historyTable");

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
            <td>${item.indeks_gas === null ? "-" : item.indeks_gas + " ADC"}</td>
        </tr>
    `).join("");

    updateChart(data);
}


// Membuat dan memperbarui grafik
function updateChart(data) {
    const labels = data.map(item =>
        new Date(item.waktu).toLocaleTimeString("id-ID")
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
                label: "MQ-135 (ADC)",
                data: data.map(item => item.indeks_gas),
                borderColor: "#8e44ad",
                backgroundColor: "rgba(142,68,173,0.1)",
                tension: 0.3
            }
        ]
    };

    if (sensorChart === null) {
        sensorChart = new Chart(el("sensorChart"), {
            type: "line",
            data: chartData,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                interaction: {
                    mode: "index",
                    intersect: false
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
        sensorChart.update("none");
    }
}


// Memperbarui seluruh dashboard
async function refreshDashboard() {
    try {
        const rows = await ambilDataSupabase();
        const data = kelompokkanData(rows);

        loadLatestData(data);
        loadHistory(data);

    } catch (error) {
        el("connectionStatus").textContent =
            "Gagal terhubung ke Supabase";

        console.error("Kesalahan Supabase:", error);
    }
}


// Menjalankan dashboard
refreshDashboard();

// Memperbarui setiap 5 detik
setInterval(refreshDashboard, 5000);
