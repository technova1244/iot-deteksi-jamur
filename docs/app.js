
// ============================================================
// RUBBERGUARD IoT
// Dashboard monitoring pohon karet
// Sumber data: Supabase
// Fitur: Monitoring, grafik, riwayat, dan DOWNLOAD CSV
// ============================================================

// KONFIGURASI SUPABASE
const SUPABASE_URL = "https://bzpylhtsehhvruwswkza.supabase.co";
const SUPABASE_KEY = "sb_publishable_lyFWwiSfXRcG4Mncr9qBqQ_WZYOQoOt";
const SUPABASE_TABLE = "data_sensor";

const TIME_ZONE = "Asia/Jakarta";
const REFRESH_INTERVAL = 5000;
const DASHBOARD_LIMIT = 1000;

let sensorChart = null;
let dashboardData = [];
let isLoading = false;

// ============================================================
// FORMAT WAKTU
// ============================================================

function formatWaktu(waktu) {
  if (!waktu) return "--";

  const date = new Date(waktu);
  if (Number.isNaN(date.getTime())) return String(waktu);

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

function formatAngka(nilai, digit = 1) {
  if (nilai === null || nilai === undefined || nilai === "") return "--";

  const angka = Number(nilai);
  if (!Number.isFinite(angka)) return "--";

  return angka.toFixed(digit);
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function setStatusBadge(id, teks, jenis) {
  const element = document.getElementById(id);
  if (!element) return;

  element.textContent = teks;
  element.className = "sensor-state " + jenis;
}

function setConnection(status, waktu = "") {
  setText("connectionStatus", status);
  setText("lastUpdate", waktu);
}

// ============================================================
// MENGAMBIL DATA DARI SUPABASE
// ============================================================

async function ambilDataSupabase(limit = DASHBOARD_LIMIT, offset = 0) {
  const url = new URL(`${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}`);

  url.searchParams.set(
    "select",
    "id,nama_sensor,nilai,satuan,waktu,status_risiko"
  );

  url.searchParams.set("order", "waktu.desc,id.desc");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json"
    }
  });

  if (!response.ok) {
    const pesan = await response.text();
    throw new Error(`Supabase HTTP ${response.status}: ${pesan}`);
  }

  return await response.json();
}

// ============================================================
// MENGELOMPOKKAN DATA SENSOR BERDASARKAN WAKTU
// ============================================================

function normalisasiNamaSensor(nama) {
  return String(nama || "")
    .trim()
    .toLowerCase()
    .replaceAll(" ", "_");
}

function kelompokkanData(rows) {
  const kelompok = new Map();

  rows.forEach(row => {
    const waktu = row.waktu;
    const nama = normalisasiNamaSensor(row.nama_sensor);
    const nilai = Number(row.nilai);

    if (!waktu || !Number.isFinite(nilai)) return;

    if (!kelompok.has(waktu)) {
      kelompok.set(waktu, {
        waktu,
        suhu: null,
        kelembapan_udara: null,
        kelembapan_tanah: null,
        mq135_adc: null,
        mq135_respon_persen: null,
        status_risiko: "NORMAL"
      });
    }

    const item = kelompok.get(waktu);

    if (nama === "suhu" || nama === "temperature") {
      item.suhu = nilai;
    } else if (
      nama === "kelembapan_udara" ||
      nama === "humidity" ||
      nama === "hum"
    ) {
      item.kelembapan_udara = nilai;
    } else if (
      nama === "kelembapan_tanah" ||
      nama === "soil_moisture" ||
      nama === "soil"
    ) {
      item.kelembapan_tanah = nilai;
    } else if (
      nama === "mq135_adc" ||
      nama === "mq135"
    ) {
      item.mq135_adc = nilai;
    } else if (
      nama === "mq135_respon_persen" ||
      nama === "indeks_gas" ||
      nama === "respons_gas"
    ) {
      item.mq135_respon_persen = nilai;
    }

    if (row.status_risiko) {
      item.status_risiko = String(row.status_risiko).toUpperCase();
    }
  });

  return Array.from(kelompok.values())
    .sort((a, b) => new Date(b.waktu) - new Date(a.waktu));
}

// ============================================================
// MENGAMBIL NILAI TERBARU DARI KELOMPOK DATA
// ============================================================

function cariNilaiTerbaru(data, field) {
  for (const item of data) {
    if (item[field] !== null && item[field] !== undefined) {
      return item[field];
    }
  }

  return null;
}

// ============================================================
// ANALISIS STATUS SENSOR
// ============================================================

function analisisTanah(nilai) {
  if (nilai === null) {
    return {
      teks: "Tidak ada data",
      jenis: "state-info",
      detail: "Data kelembapan tanah belum tersedia."
    };
  }

  if (nilai < 30) {
    return {
      teks: "WASPADA - KERING",
      jenis: "state-warning",
      detail: `Kelembapan tanah ${formatAngka(nilai)}%. Nilai di bawah 30% menunjukkan tanah relatif kering.`
    };
  }

  if (nilai > 80) {
    return {
      teks: "BAHAYA - TERLALU BASAH",
      jenis: "state-danger",
      detail: `Kelembapan tanah ${formatAngka(nilai)}%. Nilai di atas 80% menunjukkan tanah sangat basah.`
    };
  }

  return {
    teks: "NORMAL",
    jenis: "state-normal",
    detail: `Kelembapan tanah ${formatAngka(nilai)}% berada pada rentang 30–80%.`
  };
}

function analisisUdara(nilai) {
  if (nilai === null) {
    return {
      teks: "Tidak ada data",
      jenis: "state-info",
      detail: "Data kelembapan udara belum tersedia."
    };
  }

  if (nilai > 85) {
    return {
      teks: "WASPADA",
      jenis: "state-warning",
      detail: `Kelembapan udara ${formatAngka(nilai)}%. Kelembapan di atas 85% dapat mendukung kondisi lingkungan yang sesuai bagi pertumbuhan jamur.`
    };
  }

  return {
    teks: "NORMAL",
    jenis: "state-normal",
    detail: `Kelembapan udara ${formatAngka(nilai)}%. Belum melewati batas kewaspadaan 85%.`
  };
}

function analisisGas(nilai) {
  if (nilai === null) {
    return {
      teks: "Tidak ada data",
      jenis: "state-info",
      detail: "Data respons gas MQ-135 belum tersedia."
    };
  }

  if (nilai >= 20) {
    return {
      teks: "ANOMALI GAS",
      jenis: "state-warning",
      detail: `Respons gas MQ-135 meningkat sebesar ${formatAngka(nilai)}%. Nilai ≥20% ditandai sebagai anomali respons gas, bukan bukti langsung adanya jamur.`
    };
  }

  return {
    teks: "NORMAL",
    jenis: "state-normal",
    detail: `Respons gas MQ-135 sebesar ${formatAngka(nilai)}%. Belum melewati batas anomali 20%.`
  };
}

function analisisSuhu(nilai) {
  if (nilai === null) {
    return {
      teks: "Tidak ada data",
      jenis: "state-info",
      detail: "Data suhu udara belum tersedia."
    };
  }

  if (nilai >= 20 && nilai <= 28) {
    return {
      teks: "KONDISI PENDUKUNG",
      jenis: "state-info",
      detail: `Suhu ${formatAngka(nilai)}°C berada pada rentang informasi 20–28°C yang dipantau sebagai kondisi lingkungan pendukung.`
    };
  }

  return {
    teks: "TERPANTAU",
    jenis: "state-normal",
    detail: `Suhu udara ${formatAngka(nilai)}°C. Parameter suhu tetap dipantau sebagai informasi lingkungan.`
  };
}

// ============================================================
// MENAMPILKAN DATA TERBARU
// ============================================================

function loadLatestData(data) {
  const suhu = cariNilaiTerbaru(data, "suhu");
  const udara = cariNilaiTerbaru(data, "kelembapan_udara");
  const tanah = cariNilaiTerbaru(data, "kelembapan_tanah");
  const gas = cariNilaiTerbaru(data, "mq135_respon_persen");
  const adc = cariNilaiTerbaru(data, "mq135_adc");

  setText("suhu", formatAngka(suhu));
  setText("kelembapanUdara", formatAngka(udara));
  setText("kelembapanTanah", formatAngka(tanah));
  setText("mq135", formatAngka(gas));

  const statusSuhu = analisisSuhu(suhu);
  const statusUdara = analisisUdara(udara);
  const statusTanah = analisisTanah(tanah);
  const statusGas = analisisGas(gas);

  setStatusBadge("suhuKondisi", statusSuhu.teks, statusSuhu.jenis);
  setStatusBadge("udaraKondisi", statusUdara.teks, statusUdara.jenis);
  setStatusBadge("tanahKondisi", statusTanah.teks, statusTanah.jenis);
  setStatusBadge("gasKondisi", statusGas.teks, statusGas.jenis);

  setText("suhuStatusDetail", statusSuhu.detail);
  setText("udaraStatusDetail", statusUdara.detail);
  setText("tanahStatusDetail", statusTanah.detail);

  let detailGas = statusGas.detail;
  if (adc !== null) {
    detailGas += ` Nilai ADC MQ-135: ${formatAngka(adc, 0)}.`;
  }
  setText("gasStatusDetail", detailGas);

  const waktu = data.length ? formatWaktu(data[0].waktu) : "--";
  setText("waktuAnalisis", `Waktu pengukuran: ${waktu}`);

  // Status keseluruhan berdasarkan parameter risiko.
  const kondisiBerisiko =
    (tanah !== null && (tanah < 30 || tanah > 80)) ||
    (udara !== null && udara > 85) ||
    (gas !== null && gas >= 20);

  const statusBackend = data.find(item => item.status_risiko)?.status_risiko;
  const backendBerisiko =
    statusBackend && String(statusBackend).toUpperCase() === "BERISIKO";

  const berisiko = kondisiBerisiko || backendBerisiko;

  if (suhu === null && udara === null && tanah === null && gas === null) {
    setText("statusRisiko", "MENUNGGU DATA");
    setText("pesanKesimpulan", "Belum terdapat data sensor yang dapat dianalisis.");
    document.getElementById("riskBar").style.width = "0%";
  } else if (berisiko) {
    setText("statusRisiko", "WASPADA");
    setText(
      "pesanKesimpulan",
      "Terdapat satu atau lebih parameter lingkungan yang melewati batas pemantauan. Periksa kondisi tanah, kelembapan udara, dan respons gas. Status ini merupakan indikasi kondisi lingkungan, bukan diagnosis infeksi jamur."
    );
    document.getElementById("riskBar").style.width = "75%";
    document.getElementById("riskBar").style.background = "#e69a27";
  } else {
    setText("statusRisiko", "NORMAL");
    setText(
      "pesanKesimpulan",
      "Parameter lingkungan yang tersedia masih berada dalam batas pemantauan. Lanjutkan pemantauan secara berkala."
    );
    document.getElementById("riskBar").style.width = "25%";
    document.getElementById("riskBar").style.background = "#16834a";
  }
}

// ============================================================
// GRAFIK SENSOR
// ============================================================

function updateChart(data) {
  const canvas = document.getElementById("sensorChart");
  if (!canvas || typeof Chart === "undefined") return;

  const dataGrafik = [...data].reverse();

  const labels = dataGrafik.map(item => {
    const date = new Date(item.waktu);
    if (Number.isNaN(date.getTime())) return "--";

    return new Intl.DateTimeFormat("id-ID", {
      timeZone: TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).format(date);
  });

  const konfigurasi = {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Suhu (°C)",
          data: dataGrafik.map(item => item.suhu),
          borderColor: "#e69a27",
          backgroundColor: "rgba(230,154,39,.10)",
          tension: .35,
          spanGaps: true
        },
        {
          label: "Kelembapan Udara (%)",
          data: dataGrafik.map(item => item.kelembapan_udara),
          borderColor: "#3985d6",
          backgroundColor: "rgba(57,133,214,.10)",
          tension: .35,
          spanGaps: true
        },
        {
          label: "Kelembapan Tanah (%)",
          data: dataGrafik.map(item => item.kelembapan_tanah),
          borderColor: "#16834a",
          backgroundColor: "rgba(22,131,74,.10)",
          tension: .35,
          spanGaps: true
        },
        {
          label: "Respons Gas (%)",
          data: dataGrafik.map(item => item.mq135_respon_persen),
          borderColor: "#9b59b6",
          backgroundColor: "rgba(155,89,182,.10)",
          tension: .35,
          spanGaps: true
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        intersect: false,
        mode: "index"
      },
      plugins: {
        legend: {
          position: "bottom",
          labels: {
            usePointStyle: true,
            boxWidth: 7,
            font: { size: 10 }
          }
        }
      },
      scales: {
        x: {
          ticks: {
            maxTicksLimit: 8,
            font: { size: 9 }
          },
          grid: { display: false }
        },
        y: {
          beginAtZero: true,
          ticks: { font: { size: 9 } }
        }
      }
    }
  };

  if (sensorChart) {
    sensorChart.data = konfigurasi.data;
    sensorChart.update();
  } else {
    sensorChart = new Chart(canvas, konfigurasi);
  }
}

// ============================================================
// TABEL RIWAYAT
// ============================================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function loadHistory(data) {
  const tbody = document.getElementById("historyTable");
  if (!tbody) return;

  if (!data.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="empty-state">Belum ada data sensor.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = data.slice(0, 50).map(item => {
    const status = String(item.status_risiko || "NORMAL").toUpperCase();
    const berisiko = status === "BERISIKO";

    return `
      <tr>
        <td>${escapeHTML(formatWaktu(item.waktu))}</td>
        <td>${escapeHTML(formatAngka(item.suhu))}</td>
        <td>${escapeHTML(formatAngka(item.kelembapan_udara))}</td>
        <td>${escapeHTML(formatAngka(item.kelembapan_tanah))}</td>
        <td>${escapeHTML(formatAngka(item.mq135_adc, 0))}</td>
        <td>${escapeHTML(formatAngka(item.mq135_respon_persen))}</td>
        <td>
          <span class="table-status ${berisiko ? "state-warning" : "state-normal"}">
            ${escapeHTML(status)}
          </span>
        </td>
      </tr>
    `;
  }).join("");
}

// ============================================================
// REFRESH DASHBOARD
// ============================================================

async function refreshDashboard() {
  if (isLoading) return;

  isLoading = true;
  setConnection("Memuat data...", "Menghubungkan ke Supabase");

  try {
    const rows = await ambilDataSupabase(DASHBOARD_LIMIT, 0);
    dashboardData = kelompokkanData(rows);

    loadLatestData(dashboardData);
    loadHistory(dashboardData);
    updateChart(dashboardData);

    setConnection("Terhubung", `Pembaruan: ${formatWaktu(new Date().toISOString())}`);
  } catch (error) {
    console.error("Gagal mengambil data:", error);
    setConnection("Gagal terhubung", "Periksa koneksi atau konfigurasi Supabase");
  } finally {
    isLoading = false;
  }
}

// ============================================================
// DOWNLOAD SELURUH DATA CSV DARI SUPABASE
// ============================================================

async function ambilSemuaDataUntukCSV() {
  const batasHalaman = 1000;
  let offset = 0;
  let semuaRows = [];

  while (true) {
    const rows = await ambilDataSupabase(batasHalaman, offset);

    semuaRows = semuaRows.concat(rows);

    if (rows.length < batasHalaman) break;

    offset += batasHalaman;
  }

  return kelompokkanData(semuaRows);
}

function escapeCSV(value) {
  if (value === null || value === undefined) return "";

  let teks = String(value);

  // Mencegah isi CSV ditafsirkan Excel sebagai formula.
  if (/^[=+\-@\t\r]/.test(teks)) {
    teks = "'" + teks;
  }

  return `"${teks.replace(/"/g, '""')}"`;
}

function buatCSV(data) {
  const header = [
    "Waktu",
    "Suhu (C)",
    "Kelembapan Udara (%)",
    "Kelembapan Tanah (%)",
    "MQ135 ADC",
    "Respons Gas (%)",
    "Status Risiko"
  ];

  const baris = data.map(item => [
    formatWaktu(item.waktu),
    item.suhu ?? "",
    item.kelembapan_udara ?? "",
    item.kelembapan_tanah ?? "",
    item.mq135_adc ?? "",
    item.mq135_respon_persen ?? "",
    item.status_risiko ?? ""
  ]);

  const isi = [
    header.map(escapeCSV).join(";"),
    ...baris.map(row => row.map(escapeCSV).join(";"))
  ].join("\r\n");

  // BOM UTF-8 agar karakter Indonesia terbaca dengan baik di Excel.
  return "\uFEFF" + isi;
}

async function downloadCSV() {
  const tombol1 = document.getElementById("btnDownloadCSV");
  const tombol2 = document.getElementById("btnDownloadCSV2");

  if (tombol1) {
    tombol1.disabled = true;
    tombol1.textContent = "Mengambil data...";
  }

  if (tombol2) {
    tombol2.disabled = true;
    tombol2.textContent = "Mengambil data...";
  }

  try {
    const dataSemua = await ambilSemuaDataUntukCSV();

    if (!dataSemua.length) {
      alert("Belum ada data sensor di Supabase untuk diunduh.");
      return;
    }

    const csv = buatCSV(dataSemua);
    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const tanggal = new Date().toLocaleDateString("sv-SE", {
      timeZone: TIME_ZONE
    });

    link.href = url;
    link.download = `RubberGuard_Data_Sensor_${tanggal}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);

    alert(`Berhasil mengunduh ${dataSemua.length} baris waktu pengukuran dalam file CSV.`);
  } catch (error) {
    console.error("Download CSV gagal:", error);
    alert("Gagal mengunduh CSV. Periksa koneksi internet dan akses Supabase.");
  } finally {
    if (tombol1) {
      tombol1.disabled = false;
      tombol1.textContent = "↓ Download CSV";
    }

    if (tombol2) {
      tombol2.disabled = false;
      tombol2.textContent = "↓ Download CSV";
    }
  }
}

// ============================================================
// EVENT LISTENER
// ============================================================

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btnRefresh")?.addEventListener("click", refreshDashboard);
  document.getElementById("btnDownloadCSV")?.addEventListener("click", downloadCSV);
  document.getElementById("btnDownloadCSV2")?.addEventListener("click", downloadCSV);

  refreshDashboard();

  setInterval(refreshDashboard, REFRESH_INTERVAL);
});
