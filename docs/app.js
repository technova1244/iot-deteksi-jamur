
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
// AMBANG BATAS SENSOR
// SESUAI MATRIKS YANG DIKIRIM
// ==========================================

// SUHU DHT22
const SUHU_BAHAYA_MAX = 22;
const SUHU_WASPADA_MIN = 23;
const SUHU_WASPADA_MAX = 25;
const SUHU_NORMAL_MIN = 26;
const SUHU_NORMAL_MAX = 33;

// KELEMBAPAN UDARA DHT22
const UDARA_NORMAL_MIN = 55;
const UDARA_NORMAL_MAX = 70;
const UDARA_WASPADA_MIN = 71;
const UDARA_WASPADA_MAX = 79;
const UDARA_BAHAYA_MIN = 80;
const UDARA_BAHAYA_MAX = 85;

// KELEMBAPAN TANAH
const TANAH_NORMAL_MIN = 40;
const TANAH_NORMAL_MAX = 60;
const TANAH_WASPADA_MIN = 61;
const TANAH_WASPADA_MAX = 70;
const TANAH_BAHAYA_MIN = 70;

// MQ135 ADC
const MQ135_NORMAL_MIN = 300;
const MQ135_NORMAL_MAX = 800;
const MQ135_WASPADA_MIN = 900;
const MQ135_WASPADA_MAX = 1400;
const MQ135_BAHAYA_MIN = 1501;
const MQ135_BAHAYA_MAX = 2200;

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

    if (suhu <= SUHU_BAHAYA_MAX) {
        return {
            status: "BAHAYA",
            keterangan: "Suhu berada pada atau di bawah 22 °C",
            kelas: "bahaya",
            level: 2
        };
    }

    if (suhu >= SUHU_WASPADA_MIN && suhu <= SUHU_WASPADA_MAX) {
        return {
            status: "WASPADA",
            keterangan: "Suhu berada pada rentang 23–25 °C",
            kelas: "waspada",
            level: 1
        };
    }

    if (suhu >= SUHU_NORMAL_MIN && suhu <= SUHU_NORMAL_MAX) {
        return {
            status: "NORMAL",
            keterangan: "Suhu berada pada rentang 26–33 °C",
            kelas: "normal",
            level: 0
        };
    }

    return {
        status: "DI LUAR RENTANG",
        keterangan: "Suhu belum termasuk rentang klasifikasi pada matriks",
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

    if (
        udara >= UDARA_BAHAYA_MIN &&
        udara <= UDARA_BAHAYA_MAX
    ) {
        return {
            status: "BAHAYA",
            keterangan: "Kelembapan udara berada pada rentang 80–85%",
            kelas: "bahaya",
            level: 2
        };
    }

    if (
        udara >= UDARA_WASPADA_MIN &&
        udara <= UDARA_WASPADA_MAX
    ) {
        return {
            status: "WASPADA",
            keterangan: "Kelembapan udara berada pada rentang 71–79%",
            kelas: "waspada",
            level: 1
        };
    }

    if (
        udara >= UDARA_NORMAL_MIN &&
        udara <= UDARA_NORMAL_MAX
    ) {
        return {
            status: "NORMAL",
            keterangan: "Kelembapan udara berada pada rentang 55–70%",
            kelas: "normal",
            level: 0
        };
    }

    return {
        status: "DI LUAR RENTANG",
        keterangan: "Kelembapan udara belum termasuk rentang klasifikasi pada matriks",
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

    if (tanah > TANAH_BAHAYA_MIN) {
        return {
            status: "BAHAYA",
            keterangan: "Kelembapan tanah melebihi 70%",
            kelas: "bahaya",
            level: 2
        };
    }

    if (
        tanah >= TANAH_WASPADA_MIN &&
        tanah <= TANAH_WASPADA_MAX
    ) {
        return {
            status: "WASPADA",
            keterangan: "Kelembapan tanah berada pada rentang 61–70%",
            kelas: "waspada",
            level: 1
        };
    }

    if (
        tanah >= TANAH_NORMAL_MIN &&
        tanah <= TANAH_NORMAL_MAX
    ) {
        return {
            status: "NORMAL",
            keterangan: "Kelembapan tanah berada pada rentang 40–60%",
            kelas: "normal",
            level: 0
        };
    }

    return {
        status: "DI LUAR RENTANG",
        keterangan: "Kelembapan tanah belum termasuk rentang klasifikasi pada matriks",
        kelas: "info",
        level: 0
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

    if (
        mqADC >= MQ135_BAHAYA_MIN &&
        mqADC <= MQ135_BAHAYA_MAX
    ) {
        return {
            status: "BAHAYA",
            keterangan: "ADC MQ135 berada pada rentang 1501–2200",
            kelas: "bahaya",
            level: 2
        };
    }

    if (
        mqADC >= MQ135_WASPADA_MIN &&
        mqADC <= MQ135_WASPADA_MAX
    ) {
        return {
            status: "WASPADA",
            keterangan: "ADC MQ135 berada pada rentang 900–1400",
            kelas: "waspada",
            level: 1
        };
    }

    if (
        mqADC >= MQ135_NORMAL_MIN &&
        mqADC <= MQ135_NORMAL_MAX
    ) {
        return {
            status: "NORMAL",
            keterangan: "ADC MQ135 berada pada rentang 300–800",
            kelas: "normal",
            level: 0
        };
    }

    return {
        status: "DI LUAR RENTANG",
        keterangan: "ADC MQ135 belum termasuk rentang klasifikasi pada matriks",
        kelas: "info",
        level: 0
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

    const bahaya = hasil.some(item => item.level === 2);
    const waspada = hasil.some(item => item.level === 1);
    const diLuarRentang = hasil.some(
        item => item.status === "DI LUAR RENTANG"
    );

    const masalah = [];

    if (suhu.level > 0) masalah.push("Suhu udara tidak normal");
    if (udara.level > 0) masalah.push("Kelembapan udara meningkat");
    if (tanah.level > 0) masalah.push("Kelembapan tanah tidak normal");
    if (gas.level > 0) masalah.push("Pembacaan gas MQ135 meningkat");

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
    } else if (diLuarRentang) {
        badge.textContent = "PERLU PEMANTAUAN";
        badge.classList.add("waspada");

        pesan.textContent =
            "Terdapat pembacaan sensor di luar rentang klasifikasi matriks. Periksa kembali kondisi sensor dan lingkungan.";
    } else {
        badge.textContent = "NORMAL";
        badge.classList.add("normal");

        pesan.textContent =
            "Belum ditemukan parameter yang melewati ambang peringatan.";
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
