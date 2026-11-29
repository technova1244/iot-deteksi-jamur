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
// AMBANG BATAS SENSOR (SESUAI TABEL BARU)
// ==========================================

// SUHU DHT22 (°C)
const SUHU_DINGIN_MAX = 23;     // < 23°C
const SUHU_RENDAH_MIN = 23;     // 23–25°C
const SUHU_RENDAH_MAX = 25;
const SUHU_NORMAL_MIN = 26;     // 26–33°C
const SUHU_NORMAL_MAX = 33;     // > 33°C terlalu tinggi

// KELEMBAPAN UDARA DHT22 (%)
const UDARA_KERING_MAX = 55;    // < 55%
const UDARA_NORMAL_MIN = 55;    // 55–70%
const UDARA_NORMAL_MAX = 70;
const UDARA_LEMBAP_MIN = 71;    // 71–79%
const UDARA_LEMBAP_MAX = 79;
const UDARA_KRITIS_MIN = 80;    // >= 80%

// KELEMBAPAN TANAH (%)
const TANAH_KERING_MAX = 40;    // < 40% (KRITIS)
const TANAH_NORMAL_MIN = 40;    // 40–60% (NORMAL)
const TANAH_NORMAL_MAX = 60;
const TANAH_LEMBAP_MIN = 61;    // 61–70% (WARNING)
const TANAH_LEMBAP_MAX = 70;    // > 70% (KRITIS)

// MQ135 ADC
const MQ135_RENDAH_MAX = 300;       // < 300
const MQ135_NORMAL_MIN = 300;       // 300–800
const MQ135_NORMAL_MAX = 800;
const MQ135_MENINGKAT1_MIN = 801;   // 801–899
const MQ135_MENINGKAT1_MAX = 899;
const MQ135_MENINGKAT2_MIN = 900;   // 900–1400
const MQ135_MENINGKAT2_MAX = 1400;
const MQ135_TINGGI_MIN = 1401;      // 1401–1500
const MQ135_TINGGI_MAX = 1500;
const MQ135_KRITIS_MIN = 1501;      // >= 1501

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

        if (
            item.nama_sensor === "mq135_adc" ||
            item.nama_sensor === "mq135"
        ) {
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
// ANALISIS SUHU DHT22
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

    if (suhu < SUHU_DINGIN_MAX) {
        return {
            status: "WARNING",
            keterangan: "Suhu terlalu dingin (di bawah 23 °C)",
            kelas: "waspada",
            level: 1
        };
    }

    if (suhu >= SUHU_RENDAH_MIN && suhu <= SUHU_RENDAH_MAX) {
        return {
            status: "WARNING",
            keterangan: "Suhu rendah (23–25 °C)",
            kelas: "waspada",
            level: 1
        };
    }

    if (suhu >= SUHU_NORMAL_MIN && suhu <= SUHU_NORMAL_MAX) {
        return {
            status: "NORMAL",
            keterangan: "Suhu normal (26–33 °C)",
            kelas: "normal",
            level: 0
        };
    }

    return {
        status: "WARNING",
        keterangan: "Suhu terlalu tinggi (di atas 33 °C)",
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
            keterangan: "Pembacaan kelembapan udara belum tersedia",
            kelas: "info",
            level: 0
        };
    }

    if (udara < UDARA_KERING_MAX) {
        return {
            status: "WARNING",
            keterangan: "Udara terlalu kering (di bawah 55%)",
            kelas: "waspada",
            level: 1
        };
    }

    if (udara >= UDARA_NORMAL_MIN && udara <= UDARA_NORMAL_MAX) {
        return {
            status: "NORMAL",
            keterangan: "Kelembapan udara normal (55–70%)",
            kelas: "normal",
            level: 0
        };
    }

    if (udara >= UDARA_LEMBAP_MIN && udara <= UDARA_LEMBAP_MAX) {
        return {
            status: "WARNING",
            keterangan: "Udara terlalu lembap (71–79%)",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "KRITIS",
        keterangan: "Kelembapan sangat tinggi (80% ke atas)",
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
            keterangan: "Pembacaan kelembapan tanah belum tersedia",
            kelas: "info",
            level: 0
        };
    }

    if (tanah < TANAH_KERING_MAX) {
        return {
            status: "KRITIS",
            keterangan: "Tanah terlalu kering (di bawah 40%)",
            kelas: "bahaya",
            level: 2
        };
    }

    if (tanah >= TANAH_NORMAL_MIN && tanah <= TANAH_NORMAL_MAX) {
        return {
            status: "NORMAL",
            keterangan: "Kelembapan tanah normal (40–60%)",
            kelas: "normal",
            level: 0
        };
    }

    if (tanah >= TANAH_LEMBAP_MIN && tanah <= TANAH_LEMBAP_MAX) {
        return {
            status: "WARNING",
            keterangan: "Tanah terlalu lembap (61–70%)",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "KRITIS",
        keterangan: "Tanah terlalu basah (di atas 70%)",
        kelas: "bahaya",
        level: 2
    };
}

// ==========================================
// ANALISIS MQ135 BERDASARKAN ADC
// ==========================================

function analisisGas(mqADC) {
    if (mqADC === null) {
        return {
            status: "TIDAK ADA DATA",
            keterangan: "Pembacaan ADC MQ135 belum tersedia",
            kelas: "info",
            level: 0
        };
    }

    if (mqADC < MQ135_RENDAH_MAX) {
        return {
            status: "WARNING",
            keterangan: "Respons gas rendah (ADC di bawah 300)",
            kelas: "waspada",
            level: 1
        };
    }

    if (mqADC >= MQ135_NORMAL_MIN && mqADC <= MQ135_NORMAL_MAX) {
        return {
            status: "NORMAL",
            keterangan: "Respons gas normal (ADC 300–800)",
            kelas: "normal",
            level: 0
        };
    }

    if (mqADC >= MQ135_MENINGKAT1_MIN && mqADC <= MQ135_MENINGKAT1_MAX) {
        return {
            status: "WARNING",
            keterangan: "Respons gas meningkat (ADC 801–899)",
            kelas: "waspada",
            level: 1
        };
    }

    if (mqADC >= MQ135_MENINGKAT2_MIN && mqADC <= MQ135_MENINGKAT2_MAX) {
        return {
            status: "WARNING",
            keterangan: "Gas meningkat (ADC 900–1400)",
            kelas: "waspada",
            level: 1
        };
    }

    if (mqADC >= MQ135_TINGGI_MIN && mqADC <= MQ135_TINGGI_MAX) {
        return {
            status: "WARNING",
            keterangan: "Gas tinggi (ADC 1401–1500)",
            kelas: "waspada",
            level: 1
        };
    }

    return {
        status: "KRITIS",
        keterangan: "Gas sangat tinggi (ADC 1501 ke atas)",
        kelas: "bahaya",
        level: 2
    };
}

// ==========================================
// MENAMPILKAN STATUS KARTU
// ==========================================

function tampilkanStatusKartu(id, hasil) {
    const target = el(id);
    if (!target) return;

    target.textContent = hasil.status;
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

function tampilkanKesimpulan(suhu, udara, tanah, gas) {
    const badge = el("statusRisiko");
    const pesan = el("pesanKesimpulan");

    if (!badge || !pesan) return;

    const semuaAda = [
        suhu, udara, tanah, gas
    ].every(item => item.status !== "TIDAK ADA DATA");

    if (!semuaAda) {
        badge.textContent = "DATA BELUM LENGKAP";
        badge.className = "risk-badge";
        pesan.textContent = "Menunggu seluruh pembacaan sensor tersedia.";
        return;
    }

    const hasil = [suhu, udara, tanah, gas];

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
            masalah.join(". ") +
            ". Perlu pemeriksaan kondisi lingkungan segera.";
    } else if (warning) {
        badge.textContent = "WARNING";
        badge.classList.add("waspada");

        pesan.textContent =
            masalah.join(". ") +
            ". Perlu pemantauan lebih lanjut.";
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
            el("connectionStatus").textContent = "Belum ada data sensor";
        }
        return;
    }

    const terbaru = data[data.length - 1];

    const suhu = terbaru.suhu;
    const udara = terbaru.kelembapan_udara;
    const tanah = terbaru.kelembapan_tanah;

    const mqADC = terbaru.mq135_adc;
    const mqRespons = terbaru.mq135_respon_persen;

    // NILAI KARTU UTAMA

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

    // KARTU MQ135 MENAMPILKAN PERSENTASE RESPONS

    if (el("mq135")) {
        el("mq135").textContent =
            mqRespons === null ? "-- %" : mqRespons.toFixed(1) + " %";
    }

    // ANALISIS SENSOR

    const hasilSuhu = analisisSuhu(suhu);
    const hasilUdara = analisisUdara(udara);
    const hasilTanah = analisisTanah(tanah);

    // KLASIFIKASI GAS MENGGUNAKAN ADC, BUKAN PERSEN
    const hasilGas = analisisGas(mqADC);

    // STATUS KARTU

    tampilkanStatusKartu("suhuKondisi", hasilSuhu);
    tampilkanStatusKartu("udaraKondisi", hasilUdara);
    tampilkanStatusKartu("tanahKondisi", hasilTanah);
    tampilkanStatusKartu("gasKondisi", hasilGas);

    // PANEL NILAI SENSOR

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

    // MENAMPILKAN ADC DAN PERSENTASE MQ135

    if (el("gasStatusDetail")) {
        el("gasStatusDetail").textContent =
            `ADC: ${mqADC === null ? "--" : mqADC.toFixed(0)} | Respons: ${mqRespons === null ? "--" : mqRespons.toFixed(1) + "%"}`;
    }

    // DETAIL STATUS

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

    // METER MQ135 MENGGUNAKAN RESPONS PERSEN

    if (el("gasMeterFill")) {
        const lebar = mqRespons === null
            ? 0
            : Math.max(0, Math.min(100, mqRespons));

        el("gasMeterFill").style.width = lebar + "%";
    }

    // KESIMPULAN

    tampilkanKesimpulan(
        hasilSuhu,
        hasilUdara,
        hasilTanah,
        hasilGas
    );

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
            '<tr><td colspan="5">Belum ada data sensor</td></tr>';

        updateChart([]);
        return;
    }

    const terbaruDulu = data.slice().reverse();

    table.innerHTML = terbaruDulu.map(item => `
        <tr>
            <td>${escapeHTML(formatWaktu(item.waktu))}</td>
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

    const labels = data.map(item => formatJam(item.waktu));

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

        console.error("Kesalahan mengambil data Supabase:", error);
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
            "MQ135 ADC",
            "Respons Gas MQ135 (%)",
            "Status Risiko"
        ];

        const csvRows = data.map(item => [
            formatWaktu(item.waktu),
            item.suhu ?? "",
            item.kelembapan_udara ?? "",
            item.kelembapan_tanah ?? "",
            item.mq135_adc ?? "",
            item.mq135_respon_persen ?? "",
            item.status_risiko ?? ""
        ]);

        const csvContent = [
            header,
            ...csvRows
        ].map(row =>
            row.map(value =>
                `"${String(value).replace(/"/g, '""')}"`
            ).join(";")
        ).join("\r\n");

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
    tombolDownload.addEventListener("click", downloadCSV);
}

// ==========================================
// MENJALANKAN DASHBOARD
// ==========================================

refreshDashboard();

setInterval(refreshDashboard, 5000);