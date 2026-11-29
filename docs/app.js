
let sensorChart = null;

// ==========================================
// KONFIGURASI SUPABASE
// ==========================================

const SUPABASE_URL = "https://bzpylhtsehhvruwswkza.supabase.co";
const SUPABASE_KEY = "sb_publishable_lyFWwiSfXRcG4Mncr9qBq_QWYOQoOt";

const SUPABASE_TABLE = `${SUPABASE_URL}/rest/v1/data_sensor`;
const TIME_ZONE = "Asia/Jakarta";

// ==========================================
// AMBANG KONDISI LINGKUNGAN
// ==========================================

const TANAH_MIN = 30;
const TANAH_MAX = 80;
const UDARA_TINGGI = 85;

const SUHU_MIN_PENDUKUNG = 20;
const SUHU_MAX_PENDUKUNG = 28;

const GAS_ANOMALI = 20;

// ==========================================
// FUNGSI DASAR
// ==========================================

const el = (id) => document.getElementById(id);

function angka(nilai) {
    if (nilai === null || nilai === undefined || nilai === "") {
        return null;
    }

    const hasil = Number(nilai);
    return Number.isFinite(hasil) ? hasil : null;
}

function formatAngka(nilai, desimal = 1) {
    return nilai === null ? "--" : nilai.toFixed(desimal);
}

// ==========================================
// MENGAMBIL DATA SUPABASE
// ==========================================

async function ambilDataSupabase() {
    const response = await fetch(
        `${SUPABASE_TABLE}?select=*&order=waktu.desc&limit=300`,
        {
            headers: {
                apikey: SUPABASE_KEY
            }
        }
    );

    if (!response.ok) {
        throw new Error(await response.text());
    }

    return await response.json();
}

// ==========================================
// KELOMPOK DATA SENSOR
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
                indeks_gas: null,
                status_risiko: null
            };
        }

        const nama = String(item.nama_sensor || "").toLowerCase();
        const nilai = angka(item.nilai);

        switch (nama) {
            case "suhu":
                kelompok[waktu].suhu = nilai;
                break;

            case "kelembapan_udara":
                kelompok[waktu].kelembapan_udara = nilai;
                break;

            case "kelembapan_tanah":
                kelompok[waktu].kelembapan_tanah = nilai;
                break;

            case "mq135_adc":
                kelompok[waktu].mq135_adc = nilai;
                break;

            case "mq135_respon_persen":
            case "indeks_gas":
            case "respons_gas":
            case "gas_response":
                kelompok[waktu].indeks_gas = nilai;
                break;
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
// FORMAT WAKTU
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
// INDIKATOR SENSOR
// ==========================================

function setIndikator(
    indikatorId,
    keteranganId,
    status,
    keterangan,
    kelas
) {
    const indikator = el(indikatorId);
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
            keterangan: "Pembacaan suhu belum tersedia.",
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
            keterangan: "Suhu berada pada rentang 20–28°C.",
            kelas: "info",
            level: 0
        };
    }

    return {
        status: "TERPANTAU",
        keterangan: "Suhu berada di luar rentang kondisi pendukung.",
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
            keterangan: "Pembacaan kelembapan udara belum tersedia.",
            kelas: "info",
            level: 0
        };
    }

    if (udara > UDARA_TINGGI) {
        return {
            status: "WASPADA",
            keterangan: "Kelembapan udara melebihi ambang 85%.",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "NORMAL",
        keterangan: "Kelembapan udara belum melewati ambang 85%.",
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
            keterangan: "Pembacaan kelembapan tanah belum tersedia.",
            kelas: "info",
            level: 0
        };
    }

    if (tanah < TANAH_MIN) {
        return {
            status: "WASPADA",
            keterangan: "Tanah terlalu kering, di bawah 30%.",
            kelas: "waspada",
            level: 1
        };
    }

    if (tanah > TANAH_MAX) {
        return {
            status: "BAHAYA",
            keterangan: "Tanah terlalu basah, melebihi 80%.",
            kelas: "bahaya",
            level: 2
        };
    }

    return {
        status: "NORMAL",
        keterangan: "Kelembapan tanah berada pada rentang 30–80%.",
        kelas: "normal",
        level: 0
    };
}

// ==========================================
// ANALISIS RESPONS GAS MQ135
// ==========================================

function analisisGas(respons) {
    if (respons === null) {
        return {
            status: "MENUNGGU DATA",
            keterangan: "Data respons gas belum diterima.",
            kelas: "info",
            level: 0
        };
    }

    if (respons >= GAS_ANOMALI) {
        return {
            status: "ANOMALI GAS",
            keterangan:
                "Respons gas meningkat ≥20% dari baseline. Perlu pemeriksaan lebih lanjut.",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "TERPANTAU",
        keterangan:
            "Respons gas belum melewati ambang anomali 20%.",
        kelas: "normal",
        level: 0
    };
}

// ==========================================
// RINGKASAN PEMANTAUAN
// ==========================================

function tampilkanKesimpulan(suhu, udara, tanah, gas) {
    const pesan = el("pesanKesimpulan");

    if (!pesan) return;

    const masalah = [];

    if (tanah.level === 2) {
        masalah.push("Kondisi tanah terlalu basah");
    } else if (tanah.level === 1) {
        masalah.push("Kondisi tanah terlalu kering");
    }

    if (udara.level === 1) {
        masalah.push("Kelembapan udara tinggi");
    }

    if (gas.level === 1) {
        masalah.push("Respons gas MQ-135 meningkat");
    }

    if (
        suhu.status === "KONDISI PENDUKUNG" &&
        udara.level === 1
    ) {
        masalah.push(
            "Kombinasi suhu dan kelembapan merupakan kondisi pendukung beberapa jenis jamur"
        );
    }

    if (masalah.length > 0) {
        pesan.textContent =
            masalah.join(". ") +
            ". Parameter ini perlu dipantau dan bukan diagnosis infeksi jamur.";
    } else {
        pesan.textContent =
            "Belum ada parameter yang melewati ambang peringatan. Kondisi lingkungan tetap perlu dipantau.";
    }
}

// ==========================================
// MEMPERBARUI KARTU SENSOR
// ==========================================

function loadLatestData(data) {
    if (!data.length) {
        if (el("connectionStatus")) {
            el("connectionStatus").textContent = "Belum ada data sensor";
        }
        return;
    }

    const terbaru = data[data.length - 1];

    const suhu = terbaru.suhu;
    const udara = terbaru.kelembapan_udara;
    const tanah = terbaru.kelembapan_tanah;
    const mqADC = terbaru.mq135_adc;
    const responsGas = terbaru.indeks_gas;

    // KARTU UTAMA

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
            responsGas === null
                ? "-- %"
                : responsGas.toFixed(1) + " %";
    }

    if (el("mq135ADC")) {
        el("mq135ADC").textContent =
            mqADC === null ? "ADC: --" : "ADC: " + mqADC.toFixed(0);
    }

    // ANALISIS SENSOR

    const hasilSuhu = analisisSuhu(suhu);
    const hasilUdara = analisisUdara(udara);
    const hasilTanah = analisisTanah(tanah);
    const hasilGas = analisisGas(responsGas);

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

    // PANEL KONDISI SENSOR

    if (el("suhuStatus")) {
        el("suhuStatus").textContent =
            suhu === null ? "-- °C" : suhu.toFixed(1) + " °C";
    }

    if (el("udaraStatus")) {
        el("udaraStatus").textContent =
            udara === null ? "-- %" : udara.toFixed(1) + " %";
    }

    if (el("tanahStatus")) {
        el("tanahStatus").textContent =
            tanah === null ? "-- %" : tanah.toFixed(1) + " %";
    }

    if (el("gasStatusDetail")) {
        el("gasStatusDetail").textContent =
            responsGas === null
                ? "-- %"
                : responsGas.toFixed(1) + " %";
    }

    if (el("gasADCDetail")) {
        el("gasADCDetail").textContent =
            mqADC === null
                ? "ADC mentah: --"
                : "ADC mentah: " + mqADC.toFixed(0);
    }

    if (el("suhuStatusDetail")) {
        el("suhuStatusDetail").textContent = hasilSuhu.keterangan;
    }

    if (el("udaraStatusDetail")) {
        el("udaraStatusDetail").textContent = hasilUdara.keterangan;
    }

    if (el("tanahStatusDetail")) {
        el("tanahStatusDetail").textContent = hasilTanah.keterangan;
    }

    if (el("gasPanelKeterangan")) {
        el("gasPanelKeterangan").textContent = hasilGas.keterangan;
    }

    // METER GAS

    if (el("gasMeterFill")) {
        const lebar = responsGas === null
            ? 0
            : Math.max(0, Math.min(100, responsGas));

        el("gasMeterFill").style.width = lebar + "%";
    }

    // RINGKASAN

    tampilkanKesimpulan(
        hasilSuhu,
        hasilUdara,
        hasilTanah,
        hasilGas
    );

    // WAKTU DAN KONEKSI

    if (el("lastUpdate")) {
        el("lastUpdate").textContent =
            "Pembaruan: " + formatWaktu(terbaru.waktu);
    }

    if (el("connectionStatus")) {
        el("connectionStatus").textContent = "Terhubung ke Supabase";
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
            '<tr><td colspan="7">Belum ada data sensor</td></tr>';
        return;
    }

    const terbaruDulu = data.slice().reverse();

    table.innerHTML = terbaruDulu.map(item => `
        <tr>
            <td>${formatWaktu(item.waktu)}</td>
            <td>${formatAngka(item.suhu)} °C</td>
            <td>${formatAngka(item.kelembapan_udara)} %</td>
            <td>${formatAngka(item.kelembapan_tanah)} %</td>
            <td>${formatAngka(item.mq135_adc, 0)}</td>
            <td>${formatAngka(item.indeks_gas)} %</td>
            <td>${item.status_risiko || "--"}</td>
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

    const labels = data.map(item => formatJam(item.waktu));

    const chartData = {
        labels,

        datasets: [
            {
                label: "Suhu (°C)",
                data: data.map(item => item.suhu),
                yAxisID: "ySuhu",
                borderColor: "#e67e22",
                backgroundColor: "rgba(230,126,34,0.1)",
                tension: 0.3
            },
            {
                label: "Kelembapan Udara (%)",
                data: data.map(item => item.kelembapan_udara),
                yAxisID: "yPersen",
                borderColor: "#3498db",
                backgroundColor: "rgba(52,152,219,0.1)",
                tension: 0.3
            },
            {
                label: "Kelembapan Tanah (%)",
                data: data.map(item => item.kelembapan_tanah),
                yAxisID: "yPersen",
                borderColor: "#27ae60",
                backgroundColor: "rgba(39,174,96,0.1)",
                tension: 0.3
            },
            {
                label: "Respons Gas MQ-135 (%)",
                data: data.map(item => item.indeks_gas),
                yAxisID: "yPersen",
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

                plugins: {
                    legend: {
                        position: "bottom"
                    }
                },

                scales: {
                    yPersen: {
                        type: "linear",
                        position: "left",
                        beginAtZero: true,
                        max: 100,
                        title: {
                            display: true,
                            text: "Persentase (%)"
                        }
                    },

                    ySuhu: {
                        type: "linear",
                        position: "right",
                        beginAtZero: false,
                        grid: {
                            drawOnChartArea: false
                        },
                        title: {
                            display: true,
                            text: "Suhu (°C)"
                        }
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
        console.error("Kesalahan mengambil data Supabase:", error);

        if (el("connectionStatus")) {
            el("connectionStatus").textContent =
                "Gagal terhubung ke Supabase";
        }
    }
}

// ==========================================
// JALANKAN DASHBOARD
// ==========================================

refreshDashboard();
setInterval(refreshDashboard, 10000);
