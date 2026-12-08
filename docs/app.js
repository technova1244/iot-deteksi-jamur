
let sensorChart = null;
let sedangMemuat = false;

// ==========================================
// 1. KONFIGURASI SUPABASE
// ==========================================

const SUPABASE_URL = "https://bzpylhtsehhvruwswkza.supabase.co";
const SUPABASE_KEY = "sb_publishable_lyFWwiSfXRcG4Mncr9qBq_QWZYOQoOt";

const SUPABASE_TABLE = `${SUPABASE_URL}/rest/v1/data_sensor`;
const TIME_ZONE = "Asia/Jakarta";
const JUMLAH_DATA = 200;
const INTERVAL_REFRESH = 5000;

const el = (id) => document.getElementById(id);

// ==========================================
// 2. AMBANG BATAS SENSOR
// ==========================================

// SUHU DHT22
const SUHU_DINGIN_MAX = 23;
const SUHU_RENDAH_MAX = 25;
const SUHU_NORMAL_MAX = 33;

// KELEMBAPAN UDARA
const UDARA_KERING_MAX = 55;
const UDARA_NORMAL_MAX = 70;
const UDARA_LEMBAP_MAX = 80;

// KELEMBAPAN TANAH
const TANAH_KERING_MAX = 40;
const TANAH_NORMAL_MAX = 60;
const TANAH_LEMBAP_MAX = 70;

// ==========================================
// 3. KLASIFIKASI TCS3200
// ==========================================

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
            "Terdapat perbedaan karakteristik warna daun dibandingkan rentang acuan. Disarankan melakukan pemeriksaan lebih lanjut.",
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
// 4. FUNGSI BANTU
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

function formatAngka(nilai, desimal = 1) {
    return nilai === null ? "--" : nilai.toFixed(desimal);
}

// ==========================================
// 5. MENGAMBIL DATA DARI SUPABASE
// ==========================================

async function ambilDataSupabase() {
    const response = await fetch(
        `${SUPABASE_TABLE}?select=*&order=waktu.desc&limit=${JUMLAH_DATA}`,
        {
            method: "GET",
            headers: {
                apikey: SUPABASE_KEY,
                Authorization: `Bearer ${SUPABASE_KEY}`
            },
            cache: "no-store"
        }
    );

    if (!response.ok) {
        const pesan = await response.text();
        throw new Error(`Supabase ${response.status}: ${pesan}`);
    }

    return await response.json();
}

// ==========================================
// 6. KELOMPOKKAN DATA BERDASARKAN WAKTU
// ==========================================

function kelompokkanData(rows) {
    const kelompok = {};

    rows.forEach(item => {
        const waktu = item.waktu;

        if (!waktu) return;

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
                keterangan_tcs3200: null,
                status_risiko: null
            };
        }

        const nilai = angkaAtauNull(item.nilai);
        const nama = String(item.nama_sensor || "").toLowerCase();

        // SENSOR SUHU
        if (nama === "suhu") {
            kelompok[waktu].suhu = nilai;
        }

        // KELEMBAPAN UDARA
        else if (nama === "kelembapan_udara") {
            kelompok[waktu].kelembapan_udara = nilai;
        }

        // KELEMBAPAN TANAH
        else if (nama === "kelembapan_tanah") {
            kelompok[waktu].kelembapan_tanah = nilai;
        }

        // TCS3200 RED
        else if (nama === "tcs3200_red" || nama === "tcs_red") {
            kelompok[waktu].tcs3200_red = nilai;
        }

        // TCS3200 GREEN
        else if (nama === "tcs3200_green" || nama === "tcs_green") {
            kelompok[waktu].tcs3200_green = nilai;
        }

        // TCS3200 BLUE
        else if (nama === "tcs3200_blue" || nama === "tcs_blue") {
            kelompok[waktu].tcs3200_blue = nilai;
        }

        // STATUS TCS3200
        if (item.status_tcs3200) {
            kelompok[waktu].status_tcs3200 =
                String(item.status_tcs3200).trim().toUpperCase();
        }

        // KETERANGAN TCS3200
        if (item.keterangan_tcs3200) {
            kelompok[waktu].keterangan_tcs3200 =
                item.keterangan_tcs3200;
        }

        // STATUS RISIKO DARI ESP32
        if (item.status_risiko) {
            kelompok[waktu].status_risiko = item.status_risiko;
        }
    });

    return Object.values(kelompok).sort(
        (a, b) => new Date(a.waktu) - new Date(b.waktu)
    );
}

// ==========================================
// 7. ANALISIS SUHU DHT22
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
// 8. ANALISIS KELEMBAPAN UDARA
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
// 9. ANALISIS KELEMBAPAN TANAH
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
// 10. ANALISIS TCS3200
// ==========================================

function analisisTCS3200(status, keteranganDatabase = null) {
    if (!status || !STATUS_TCS3200[status]) {
        return {
            kode: "--",
            label: "Belum Ada Klasifikasi",
            keterangan: "Data klasifikasi warna daun belum tersedia.",
            kelas: "info"
        };
    }

    const hasil = STATUS_TCS3200[status];

    return {
        ...hasil,
        keterangan: keteranganDatabase || hasil.keterangan
    };
}

// ==========================================
// 11. MENAMPILKAN STATUS KARTU
// ==========================================

function tampilkanStatusKartu(id, hasil) {
    const target = el(id);

    if (!target) return;

    target.textContent = hasil.status || hasil.label;
    target.className = `sensor-state ${hasil.kelas}`;
}

// ==========================================
// 12. KESIMPULAN KONDISI LINGKUNGAN
// ==========================================

function hitungStatusLingkungan(suhu, udara, tanah) {
    const hasil = [suhu, udara, tanah];

    if (hasil.some(item => item.status === "TIDAK ADA DATA")) {
        return {
            status: "DATA BELUM LENGKAP",
            kelas: "info",
            keterangan:
                "Menunggu seluruh pembacaan sensor lingkungan tersedia."
        };
    }

    const masalah = hasil.filter(item => item.level > 0);

    const kritis = masalah.some(item => item.level === 2);
    const warning = masalah.some(item => item.level === 1);

    if (kritis) {
        return {
            status: "KRITIS",
            kelas: "bahaya",
            keterangan:
                masalah.map(item => item.keterangan).join(" ") +
                " Perlu pemeriksaan kondisi lingkungan."
        };
    }

    if (warning) {
        return {
            status: "WARNING",
            kelas: "waspada",
            keterangan:
                masalah.map(item => item.keterangan).join(" ") +
                " Perlu pemantauan lebih lanjut."
        };
    }

    return {
        status: "NORMAL",
        kelas: "normal",
        keterangan:
            "Seluruh parameter lingkungan berada dalam batas normal."
    };
}

function tampilkanKesimpulan(suhu, udara, tanah) {
    const badge = el("statusRisiko");
    const pesan = el("pesanKesimpulan");

    if (!badge || !pesan) return;

    const hasil = hitungStatusLingkungan(suhu, udara, tanah);

    badge.textContent = hasil.status;
    badge.className = "risk-badge";

    if (hasil.kelas === "bahaya") {
        badge.classList.add("berisiko");
    } else if (hasil.kelas === "waspada") {
        badge.classList.add("waspada");
    } else if (hasil.kelas === "normal") {
        badge.classList.add("normal");
    }

    pesan.textContent = hasil.keterangan;
}

// ==========================================
// 13. MEMPERBARUI KARTU DAN PANEL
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

    const red = terbaru.tcs3200_red;
    const green = terbaru.tcs3200_green;
    const blue = terbaru.tcs3200_blue;

    const hasilSuhu = analisisSuhu(suhu);
    const hasilUdara = analisisUdara(udara);
    const hasilTanah = analisisTanah(tanah);

    const hasilTCS = analisisTCS3200(
        terbaru.status_tcs3200,
        terbaru.keterangan_tcs3200
    );

    // KARTU SUHU
    if (el("suhu")) {
        el("suhu").textContent =
            suhu === null ? "-- °C" : suhu.toFixed(1) + " °C";
    }

    // KARTU KELEMBAPAN UDARA
    if (el("kelembapanUdara")) {
        el("kelembapanUdara").textContent =
            udara === null ? "-- %" : udara.toFixed(1) + " %";
    }

    // KARTU KELEMBAPAN TANAH
    if (el("kelembapanTanah")) {
        el("kelembapanTanah").textContent =
            tanah === null ? "-- %" : tanah.toFixed(1) + " %";
    }

    // STATUS KARTU
    tampilkanStatusKartu("suhuKondisi", hasilSuhu);
    tampilkanStatusKartu("udaraKondisi", hasilUdara);
    tampilkanStatusKartu("tanahKondisi", hasilTanah);

    if (el("tcsKondisi")) {
        el("tcsKondisi").textContent = hasilTCS.label;
        el("tcsKondisi").className =
            `sensor-state ${hasilTCS.kelas}`;
    }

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

    // DETAIL STATUS LINGKUNGAN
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

    // PANEL TCS3200
    if (el("tcsStatusDetail")) {
        el("tcsStatusDetail").textContent = hasilTCS.label;
    }

    if (el("tcsPanelKeterangan")) {
        el("tcsPanelKeterangan").textContent =
            hasilTCS.keterangan +
            " Klasifikasi ini merupakan indikasi berdasarkan warna, bukan diagnosis pasti jamur.";
    }

    if (el("tcsRed")) {
        el("tcsRed").textContent = formatAngka(red, 0);
    }

    if (el("tcsGreen")) {
        el("tcsGreen").textContent = formatAngka(green, 0);
    }

    if (el("tcsBlue")) {
        el("tcsBlue").textContent = formatAngka(blue, 0);
    }

    // KESIMPULAN LINGKUNGAN
    tampilkanKesimpulan(
        hasilSuhu,
        hasilUdara,
        hasilTanah
    );

    // WAKTU PEMBARUAN
    if (el("lastUpdate")) {
        el("lastUpdate").textContent =
            "Pembaruan terakhir: " + formatWaktu(terbaru.waktu) + " WIB";
    }

    // STATUS KONEKSI
    if (el("connectionStatus")) {
        el("connectionStatus").textContent =
            "Terhubung ke Supabase";
    }
}

// ==========================================
// 14. RIWAYAT SENSOR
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
            item.status_tcs3200,
            item.keterangan_tcs3200
        );

        return `
            <tr>
                <td>${escapeHTML(formatWaktu(item.waktu))}</td>

                <td>${item.suhu === null ? "-" : item.suhu.toFixed(1)}</td>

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
// 15. GRAFIK SENSOR LINGKUNGAN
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
// 16. STATUS RISIKO UNTUK CSV
// ==========================================

function statusRisikoCSV(item) {
    const suhu = analisisSuhu(item.suhu);
    const udara = analisisUdara(item.kelembapan_udara);
    const tanah = analisisTanah(item.kelembapan_tanah);

    return hitungStatusLingkungan(
        suhu,
        udara,
        tanah
    ).status;
}

// ==========================================
// 17. DOWNLOAD RIWAYAT SENSOR KE CSV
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
            "Waktu WIB",
            "Suhu (°C)",
            "Kelembapan Udara (%)",
            "Kelembapan Tanah (%)",
            "TCS3200 Red",
            "TCS3200 Green",
            "TCS3200 Blue",
            "Kode Status TCS3200",
            "Label TCS3200",
            "Keterangan TCS3200",
            "Status Risiko Lingkungan"
        ];

        const csvRows = data.map(item => {
            const hasilTCS = analisisTCS3200(
                item.status_tcs3200,
                item.keterangan_tcs3200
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
                hasilTCS.keterangan,
                statusRisikoCSV(item)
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
        link.download = "RubberGuard_Riwayat_Sensor.csv";

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        URL.revokeObjectURL(url);

    } catch (error) {
        console.error("Gagal mengunduh CSV:", error);
        alert("Gagal mengunduh data CSV. Periksa koneksi Supabase.");
    } finally {
        if (tombol) {
            tombol.disabled = false;
            tombol.textContent = "⬇ Download CSV";
        }
    }
}

// ==========================================
// 18. REFRESH DASHBOARD
// ==========================================

async function refreshDashboard() {
    if (sedangMemuat) return;

    sedangMemuat = true;

    try {
        const rows = await ambilDataSupabase();
        const data = kelompokkanData(rows);

        loadLatestData(data);
        loadHistory(data);

        console.log(
            "RubberGuard: data berhasil diperbarui.",
            data.length,
            "kelompok pembacaan."
        );

    } catch (error) {
        console.error(
            "Kesalahan mengambil data Supabase:",
            error
        );

        if (el("connectionStatus")) {
            el("connectionStatus").textContent =
                "Gagal terhubung ke Supabase";
        }
    } finally {
        sedangMemuat = false;
    }
}

// ==========================================
// 19. TOMBOL DOWNLOAD CSV
// ==========================================

const tombolDownload = el("downloadCSV");

if (tombolDownload) {
    tombolDownload.addEventListener(
        "click",
        downloadCSV
    );
}

// ==========================================
// 20. MENJALANKAN DASHBOARD
// ==========================================

refreshDashboard();

setInterval(
    refreshDashboard,
    INTERVAL_REFRESH
);
