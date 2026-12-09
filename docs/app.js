
/* =========================================================
   RUBBERGUARD IoT
   Dashboard Monitoring Lingkungan dan Warna Daun
   Data source: Supabase
   ========================================================= */


/* =========================================================
   1. KONFIGURASI SUPABASE
   ========================================================= */

const SUPABASE_URL =
    "https://bzpylhtsehhvruwswkza.supabase.co";

// Gunakan Publishable Key dari project Supabase yang sama.
const SUPABASE_KEY =
    "sb_publishable_lyFWwiSfXRcG4Mncr9qBqQ_WZYOQoOt";

const SUPABASE_TABLE =
    `${SUPABASE_URL}/rest/v1/data_sensor`;

const JUMLAH_DATA = 200;


/* =========================================================
   2. PENGATURAN DASHBOARD
   ========================================================= */

const REFRESH_INTERVAL = 5000;
const TIME_ZONE = "Asia/Jakarta";

/*
   OFFSET SENSOR

   Contoh:
   Kelembapan udara terbaca 80%.
   OFFSET_UDARA = -5.
   Nilai dashboard menjadi 75%.

   Offset hanya mengoreksi nilai pada dashboard.
   Data mentah di Supabase tidak berubah.
*/

const OFFSET_SUHU = 0;
const OFFSET_UDARA = -5;
const OFFSET_TANAH = 0;


// Batas suhu
const SUHU_MIN_NORMAL = 26;
const SUHU_MAX_NORMAL = 33;

// Batas kelembapan udara
const UDARA_MIN_NORMAL = 55;
const UDARA_MAX_NORMAL = 70;
const UDARA_KRITIS = 80;

// Batas kelembapan tanah
const TANAH_MIN_NORMAL = 40;
const TANAH_MAX_NORMAL = 60;
const TANAH_MAX_WASPADA = 70;


/* =========================================================
   3. VARIABEL GLOBAL
   ========================================================= */

let dataTerbaru = [];
let dataGrafik = [];
let chartSensor = null;
let sedangMemuat = false;


/* =========================================================
   4. FUNGSI BANTUAN
   ========================================================= */

function elemen(id) {
    return document.getElementById(id);
}


function ubahTeks(id, nilai) {
    const el = elemen(id);

    if (el) {
        el.textContent = nilai;
    }
}


function formatAngka(nilai, desimal = 1) {
    const angka = Number(nilai);

    if (!Number.isFinite(angka)) {
        return "--";
    }

    return angka.toFixed(desimal);
}


function formatWaktu(waktu) {
    if (!waktu) return "--";

    const tanggal = new Date(waktu);

    if (Number.isNaN(tanggal.getTime())) {
        return "--";
    }

    return new Intl.DateTimeFormat("id-ID", {
        timeZone: TIME_ZONE,
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    }).format(tanggal);
}


function formatJam(waktu) {
    if (!waktu) return "--";

    const tanggal = new Date(waktu);

    if (Number.isNaN(tanggal.getTime())) {
        return "--";
    }

    return new Intl.DateTimeFormat("id-ID", {
        timeZone: TIME_ZONE,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    }).format(tanggal);
}


function setStatusTampilan(id, teks, kelas) {
    const el = elemen(id);

    if (!el) return;

    el.textContent = teks;

    el.classList.remove(
        "normal",
        "waspada",
        "bahaya",
        "berisiko",
        "info"
    );

    if (kelas) {
        el.classList.add(kelas);
    }
}


function angkaValid(nilai) {
    if (
        nilai === null ||
        nilai === undefined ||
        nilai === ""
    ) {
        return null;
    }

    const angka = Number(nilai);

    return Number.isFinite(angka) ? angka : null;
}


/* =========================================================
   5. MENERAPKAN OFFSET SENSOR
   ========================================================= */

function batasiPersen(nilai) {
    if (nilai === null) return null;

    return Math.max(0, Math.min(100, nilai));
}


function terapkanOffset(data) {

    return data.map(item => {

        const hasil = { ...item };

        if (hasil.suhu !== null) {
            hasil.suhu += OFFSET_SUHU;
        }

        if (hasil.kelembapan_udara !== null) {
            hasil.kelembapan_udara = batasiPersen(
                hasil.kelembapan_udara + OFFSET_UDARA
            );
        }

        if (hasil.kelembapan_tanah !== null) {
            hasil.kelembapan_tanah = batasiPersen(
                hasil.kelembapan_tanah + OFFSET_TANAH
            );
        }

        return hasil;
    });
}


/* =========================================================
   6. MENGAMBIL DATA DARI SUPABASE
   ========================================================= */

async function ambilDataSupabase() {

    if (!SUPABASE_KEY) {
        throw new Error(
            "Publishable Key Supabase belum diisi."
        );
    }

    const url =
        `${SUPABASE_TABLE}?select=*&order=waktu.desc&limit=${JUMLAH_DATA}`;

    const response = await fetch(url, {
        method: "GET",
        headers: {
            "apikey": SUPABASE_KEY,
            "Authorization": `Bearer ${SUPABASE_KEY}`,
            "Accept": "application/json"
        },
        cache: "no-store"
    });

    if (!response.ok) {
        const errorText = await response.text();

        throw new Error(
            `Supabase ${response.status}: ${errorText}`
        );
    }

    const hasil = await response.json();

    if (!Array.isArray(hasil)) {
        throw new Error(
            "Format data dari Supabase tidak sesuai."
        );
    }

    return hasil;
}


/* =========================================================
   7. MENGELOMPOKKAN DATA BERDASARKAN WAKTU
   ========================================================= */

function kelompokkanData(rows) {

    const kelompok = new Map();

    rows.forEach(row => {

        if (!row.waktu || !row.nama_sensor) {
            return;
        }

        const waktu = row.waktu;

        if (!kelompok.has(waktu)) {
            kelompok.set(waktu, {
                waktu,
                suhu: null,
                kelembapan_udara: null,
                kelembapan_tanah: null,
                tcs3200_red: null,
                tcs3200_green: null,
                tcs3200_blue: null,
                status_risiko: null,
                status_tcs3200: null,
                keterangan_tcs3200: null
            });
        }

        const item = kelompok.get(waktu);

        const nama = String(row.nama_sensor)
            .toLowerCase()
            .trim();

        const nilai = angkaValid(row.nilai);

        switch (nama) {

            case "suhu":
                item.suhu = nilai;
                break;

            case "kelembapan_udara":
                item.kelembapan_udara = nilai;
                break;

            case "kelembapan_tanah":
                item.kelembapan_tanah = nilai;
                break;

            case "tcs3200_red":
                item.tcs3200_red = nilai;
                break;

            case "tcs3200_green":
                item.tcs3200_green = nilai;
                break;

            case "tcs3200_blue":
                item.tcs3200_blue = nilai;
                break;
        }

        if (row.status_risiko) {
            item.status_risiko = row.status_risiko;
        }

        if (row.status_tcs3200) {
            item.status_tcs3200 = row.status_tcs3200;
        }

        if (row.keterangan_tcs3200) {
            item.keterangan_tcs3200 =
                row.keterangan_tcs3200;
        }
    });

    return Array.from(kelompok.values())
        .sort((a, b) =>
            new Date(b.waktu) - new Date(a.waktu)
        );
}


/* =========================================================
   8. ANALISIS SUHU
   ========================================================= */

function analisisSuhu(nilai) {

    if (nilai === null) {
        return {
            status: "Belum ada data",
            kelas: "info",
            detail: "Data suhu belum tersedia."
        };
    }

    if (nilai < 23) {
        return {
            status: "WASPADA",
            kelas: "waspada",
            detail: "Suhu terlalu rendah."
        };
    }

    if (nilai < 26) {
        return {
            status: "WASPADA",
            kelas: "waspada",
            detail: "Suhu berada di bawah rentang normal."
        };
    }

    if (
        nilai >= SUHU_MIN_NORMAL &&
        nilai <= SUHU_MAX_NORMAL
    ) {
        return {
            status: "NORMAL",
            kelas: "normal",
            detail: "Suhu berada dalam rentang normal."
        };
    }

    return {
        status: "WASPADA",
        kelas: "waspada",
        detail: "Suhu berada di atas rentang normal."
    };
}


/* =========================================================
   9. ANALISIS KELEMBAPAN UDARA
   ========================================================= */

function analisisUdara(nilai) {

    if (nilai === null) {
        return {
            status: "Belum ada data",
            kelas: "info",
            detail: "Data kelembapan udara belum tersedia."
        };
    }

    if (nilai < UDARA_MIN_NORMAL) {
        return {
            status: "WASPADA",
            kelas: "waspada",
            detail: "Kelembapan udara terlalu rendah."
        };
    }

    if (nilai <= UDARA_MAX_NORMAL) {
        return {
            status: "NORMAL",
            kelas: "normal",
            detail: "Kelembapan udara berada dalam rentang normal."
        };
    }

    if (nilai < UDARA_KRITIS) {
        return {
            status: "WASPADA",
            kelas: "waspada",
            detail: "Kelembapan udara cukup tinggi."
        };
    }

    return {
        status: "KRITIS",
        kelas: "bahaya",
        detail: "Kelembapan udara sangat tinggi."
    };
}


/* =========================================================
   10. ANALISIS KELEMBAPAN TANAH
   ========================================================= */

function analisisTanah(nilai) {

    if (nilai === null) {
        return {
            status: "Belum ada data",
            kelas: "info",
            detail: "Data kelembapan tanah belum tersedia."
        };
    }

    if (nilai < TANAH_MIN_NORMAL) {
        return {
            status: "KRITIS",
            kelas: "bahaya",
            detail: "Kondisi tanah terlalu kering."
        };
    }

    if (nilai <= TANAH_MAX_NORMAL) {
        return {
            status: "NORMAL",
            kelas: "normal",
            detail: "Kelembapan tanah berada dalam rentang normal."
        };
    }

    if (nilai <= TANAH_MAX_WASPADA) {
        return {
            status: "WASPADA",
            kelas: "waspada",
            detail: "Kelembapan tanah cukup tinggi."
        };
    }

    return {
        status: "KRITIS",
        kelas: "bahaya",
        detail: "Kondisi tanah terlalu basah."
    };
}


/* =========================================================
   11. ANALISIS WARNA DAUN TCS3200
   ========================================================= */

function analisisTCS(data) {

    const kode = String(
        data.status_tcs3200 || ""
    ).toUpperCase().trim();

    if (kode === "K0") {
        return {
            label: "Warna Daun Sehat",
            kelas: "normal",
            detail:
                "Karakteristik warna daun berada dalam rentang referensi."
        };
    }

    if (kode === "K1") {
        return {
            label: "Perubahan Warna Daun Terdeteksi",
            kelas: "waspada",
            detail:
                "Terdapat penyimpangan warna dibandingkan dengan rentang acuan."
        };
    }

    if (kode === "K2") {
        return {
            label: "Penyimpangan Warna Tinggi",
            kelas: "bahaya",
            detail:
                "Perbedaan karakteristik warna daun cukup besar dari rentang acuan."
        };
    }

    return {
        label: "Belum Ada Klasifikasi",
        kelas: "info",
        detail:
            "Klasifikasi warna daun belum tersedia."
    };
}


/* =========================================================
   12. STATUS KESELURUHAN LINGKUNGAN
   ========================================================= */

function analisisKeseluruhan(suhu, udara, tanah) {

    const analisis = [
        analisisSuhu(suhu),
        analisisUdara(udara),
        analisisTanah(tanah)
    ];

    const jumlahData = [
        suhu,
        udara,
        tanah
    ].filter(nilai => nilai !== null).length;

    if (jumlahData === 0) {
        return {
            status: "BELUM ADA DATA",
            kelas: "info",
            pesan: "Belum tersedia pembacaan sensor."
        };
    }

    const kritis = analisis.filter(
        item => item.status === "KRITIS"
    );

    const waspada = analisis.filter(
        item => item.status === "WASPADA"
    );

    if (kritis.length > 0) {

        const penyebab = [];

        if (analisis[0].status === "KRITIS") {
            penyebab.push("suhu");
        }

        if (analisis[1].status === "KRITIS") {
            penyebab.push("kelembapan udara");
        }

        if (analisis[2].status === "KRITIS") {
            penyebab.push("kelembapan tanah");
        }

        return {
            status: "KRITIS",
            kelas: "berisiko",
            pesan:
                "Perlu perhatian: " +
                penyebab.join(", ") +
                " berada pada kondisi kritis."
        };
    }

    if (waspada.length > 0) {

        const penyebab = [];

        if (analisis[0].status === "WASPADA") {
            penyebab.push("suhu");
        }

        if (analisis[1].status === "WASPADA") {
            penyebab.push("kelembapan udara");
        }

        if (analisis[2].status === "WASPADA") {
            penyebab.push("kelembapan tanah");
        }

        return {
            status: "WASPADA",
            kelas: "waspada",
            pesan:
                "Perlu pemantauan: " +
                penyebab.join(", ") +
                " berada di luar rentang normal."
        };
    }

    if (jumlahData < 3) {
        return {
            status: "DATA BELUM LENGKAP",
            kelas: "info",
            pesan:
                "Sebagian parameter sensor belum memiliki data."
        };
    }

    return {
        status: "NORMAL",
        kelas: "normal",
        pesan:
            "Seluruh parameter lingkungan berada dalam rentang normal."
    };
}


/* =========================================================
   13. MENAMPILKAN KARTU SENSOR
   ========================================================= */

function tampilkanKartuSensor(data) {

    const suhu = data.suhu;
    const udara = data.kelembapan_udara;
    const tanah = data.kelembapan_tanah;

    const hasilSuhu = analisisSuhu(suhu);
    const hasilUdara = analisisUdara(udara);
    const hasilTanah = analisisTanah(tanah);
    const hasilTCS = analisisTCS(data);

    // Suhu
    ubahTeks(
        "suhu",
        suhu === null ? "-- °C" : `${formatAngka(suhu)} °C`
    );

    setStatusTampilan(
        "suhuKondisi",
        hasilSuhu.status,
        hasilSuhu.kelas
    );

    ubahTeks("suhuStatus", hasilSuhu.status);
    ubahTeks("suhuStatusDetail", hasilSuhu.detail);


    // Kelembapan udara
    ubahTeks(
        "kelembapanUdara",
        udara === null ? "-- %" : `${formatAngka(udara)} %`
    );

    setStatusTampilan(
        "udaraKondisi",
        hasilUdara.status,
        hasilUdara.kelas
    );

    ubahTeks("udaraStatus", hasilUdara.status);
    ubahTeks("udaraStatusDetail", hasilUdara.detail);


    // Kelembapan tanah
    ubahTeks(
        "kelembapanTanah",
        tanah === null ? "-- %" : `${formatAngka(tanah)} %`
    );

    setStatusTampilan(
        "tanahKondisi",
        hasilTanah.status,
        hasilTanah.kelas
    );

    ubahTeks("tanahStatus", hasilTanah.status);
    ubahTeks("tanahStatusDetail", hasilTanah.detail);


    // Sensor warna daun
    ubahTeks("tcs3200", hasilTCS.label);

    setStatusTampilan(
        "tcsKondisi",
        hasilTCS.label,
        hasilTCS.kelas
    );

    ubahTeks("tcsStatusDetail", hasilTCS.label);

    ubahTeks(
        "tcsPanelKeterangan",
        data.keterangan_tcs3200 || hasilTCS.detail
    );


    // Nilai RGB
    ubahTeks("tcsRed", formatAngka(data.tcs3200_red, 2));
    ubahTeks("tcsGreen", formatAngka(data.tcs3200_green, 2));
    ubahTeks("tcsBlue", formatAngka(data.tcs3200_blue, 2));


    // Status keseluruhan
    const keseluruhan = analisisKeseluruhan(
        suhu,
        udara,
        tanah
    );

    setStatusTampilan(
        "statusRisiko",
        keseluruhan.status,
        keseluruhan.kelas
    );

    ubahTeks("pesanKesimpulan", keseluruhan.pesan);

    ubahTeks(
        "lastUpdate",
        `Pembaruan terakhir: ${formatWaktu(data.waktu)} WIB`
    );
}


/* =========================================================
   14. MEMBUAT GRAFIK SENSOR
   ========================================================= */

function buatGrafik(data) {

    const canvas = elemen("sensorChart");

    if (!canvas || typeof Chart === "undefined") {
        console.warn("Canvas grafik atau Chart.js tidak ditemukan.");
        return;
    }

    const urut = [...data].reverse();

    const labels = urut.map(item =>
        formatJam(item.waktu)
    );

    if (chartSensor) {
        chartSensor.destroy();
    }

    chartSensor = new Chart(canvas, {
        type: "line",

        data: {
            labels,

            datasets: [
                {
                    label: "Suhu (°C)",
                    data: urut.map(item => item.suhu),
                    borderColor: "#e67e22",
                    backgroundColor: "rgba(230,126,34,0.10)",
                    tension: 0.35,
                    spanGaps: true
                },
                {
                    label: "Kelembapan Udara (%)",
                    data: urut.map(item => item.kelembapan_udara),
                    borderColor: "#2980b9",
                    backgroundColor: "rgba(41,128,185,0.10)",
                    tension: 0.35,
                    spanGaps: true
                },
                {
                    label: "Kelembapan Tanah (%)",
                    data: urut.map(item => item.kelembapan_tanah),
                    borderColor: "#16803c",
                    backgroundColor: "rgba(22,128,60,0.10)",
                    tension: 0.35,
                    spanGaps: true
                }
            ]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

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
                x: {
                    title: {
                        display: true,
                        text: "Waktu Pembacaan"
                    }
                },

                y: {
                    beginAtZero: false,
                    title: {
                        display: true,
                        text: "Nilai Sensor"
                    }
                }
            }
        }
    });
}


/* =========================================================
   15. MENAMPILKAN TABEL RIWAYAT
   ========================================================= */

function tampilkanRiwayat(data) {

    const tbody = elemen("historyTable");

    if (!tbody) return;

    tbody.innerHTML = "";

    if (!data || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8">Belum ada data sensor.</td>
            </tr>
        `;
        return;
    }

    data.forEach(item => {

        const tr = document.createElement("tr");

        const nilai = [
            formatWaktu(item.waktu),
            item.suhu === null ? "--" : formatAngka(item.suhu),
            item.kelembapan_udara === null
                ? "--"
                : formatAngka(item.kelembapan_udara),
            item.kelembapan_tanah === null
                ? "--"
                : formatAngka(item.kelembapan_tanah),
            formatAngka(item.tcs3200_red, 2),
            formatAngka(item.tcs3200_green, 2),
            formatAngka(item.tcs3200_blue, 2),
            analisisTCS(item).label
        ];

        nilai.forEach((teks, index) => {

            const td = document.createElement("td");

            td.textContent = teks;

            if (index === 7) {
                td.className = "table-status";
            }

            tr.appendChild(td);
        });

        tbody.appendChild(tr);
    });
}


/* =========================================================
   16. DOWNLOAD DATA CSV
   ========================================================= */

function downloadCSV() {

    if (!dataTerbaru || dataTerbaru.length === 0) {
        alert("Belum ada data yang dapat diunduh.");
        return;
    }

    const header = [
        "Waktu",
        "Suhu Terkoreksi (C)",
        "Kelembapan Udara Terkoreksi (%)",
        "Kelembapan Tanah Terkoreksi (%)",
        "TCS3200 Red",
        "TCS3200 Green",
        "TCS3200 Blue",
        "Status Lingkungan",
        "Hasil Pemeriksaan Warna Daun"
    ];

    const baris = dataTerbaru.map(item => {

        const statusLingkungan = analisisKeseluruhan(
            item.suhu,
            item.kelembapan_udara,
            item.kelembapan_tanah
        );

        return [
            formatWaktu(item.waktu),
            item.suhu ?? "",
            item.kelembapan_udara ?? "",
            item.kelembapan_tanah ?? "",
            item.tcs3200_red ?? "",
            item.tcs3200_green ?? "",
            item.tcs3200_blue ?? "",
            statusLingkungan.status,
            analisisTCS(item).label
        ];
    });

    const semuaBaris = [header, ...baris];

    const csv = semuaBaris.map(row =>
        row.map(nilai => {
            const teks = String(nilai ?? "")
                .replace(/"/g, '""');

            return `"${teks}"`;
        }).join(",")
    ).join("\n");

    const blob = new Blob(
        ["\uFEFF" + csv],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download =
        `RubberGuard_Riwayat_${new Date().toISOString().slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
}


/* =========================================================
   17. STATUS KONEKSI DASHBOARD
   ========================================================= */

function statusKoneksi(berhasil) {

    const el = elemen("connectionStatus");

    if (!el) return;

    if (berhasil) {
        el.textContent = "Terhubung ke Supabase";
    } else {
        el.textContent = "Gagal terhubung ke Supabase";
    }
}


/* =========================================================
   18. REFRESH DASHBOARD
   ========================================================= */

async function refreshDashboard() {

    if (sedangMemuat) return;

    sedangMemuat = true;

    try {

        const rows = await ambilDataSupabase();

        const hasilMentah = kelompokkanData(rows);

        if (hasilMentah.length === 0) {

            statusKoneksi(false);

            ubahTeks(
                "pesanKesimpulan",
                "Belum ada data sensor di Supabase."
            );

            tampilkanRiwayat([]);

            return;
        }

        // Terapkan offset sebelum ditampilkan dan dianalisis.
        dataTerbaru = terapkanOffset(hasilMentah);

        const terbaru = dataTerbaru[0];

        tampilkanKartuSensor(terbaru);

        dataGrafik = [...dataTerbaru];

        buatGrafik(dataGrafik);

        tampilkanRiwayat(dataTerbaru);

        statusKoneksi(true);

        console.log(
            "Data RubberGuard berhasil diperbarui:",
            terbaru
        );

    } catch (error) {

        console.error(
            "Kesalahan mengambil data Supabase:",
            error
        );

        statusKoneksi(false);

        ubahTeks(
            "pesanKesimpulan",
            error.message
        );

    } finally {

        sedangMemuat = false;

    }
}


/* =========================================================
   19. INISIALISASI DASHBOARD
   ========================================================= */

document.addEventListener("DOMContentLoaded", () => {

    const tombolDownload = elemen("downloadCSV");

    if (tombolDownload) {
        tombolDownload.addEventListener(
            "click",
            downloadCSV
        );
    }

    refreshDashboard();

    setInterval(
        refreshDashboard,
        REFRESH_INTERVAL
    );

});
