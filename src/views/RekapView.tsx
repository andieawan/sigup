import { useState, useEffect } from 'react';
import { Printer, Download, BookOpen, Calendar, Award, Loader2, RefreshCw, CheckCircle2 } from 'lucide-react';
import { Kelas } from '../types';
import * as XLSX from 'xlsx';

interface RekapViewProps {
  classes: Kelas[];
  loadingClasses: boolean;
  selectedClassId: number | null;
  onClassChange: (id: number) => void;
}

interface AbsensiSummary {
  hadir: number;
  izin: number;
  sakit: number;
  alfa: number;
  total: number;
  rate: number;
}

interface AbsensiSiswaRow {
  nis: string;
  nama: string;
  jenis_kelamin: string;
  summary: AbsensiSummary;
  details: Record<string, string>;
}

interface NilaiSiswaRow {
  nis: string;
  nama: string;
  jenis_kelamin: string;
  average: number;
  grades: Record<number, number>;
  notes: Record<number, string>;
}

interface Aktivitas {
  id: number;
  nama_aktivitas: string;
  tanggal: string;
  kkm?: number;
}

export default function RekapView({
  classes,
  loadingClasses,
  selectedClassId,
  onClassChange,
}: RekapViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'absensi' | 'nilai'>('absensi');
  
  // State for Absensi recap
  const [absDates, setAbsDates] = useState<string[]>([]);
  const [absStudents, setAbsStudents] = useState<AbsensiSiswaRow[]>([]);
  const [loadingAbs, setLoadingAbs] = useState<boolean>(false);

  // State for Nilai recap
  const [activities, setActivities] = useState<Aktivitas[]>([]);
  const [nilaiStudents, setNilaiStudents] = useState<NilaiSiswaRow[]>([]);
  const [loadingNilai, setLoadingNilai] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');

  // Fetch Absensi matrix
  const loadAbsensiMatrix = async (classId: number) => {
    setLoadingAbs(true);
    try {
      const res = await fetch(`/api/rekap/absensi/${classId}`);
      if (res.ok) {
        const data = await res.json();
        setAbsDates(data.dates || []);
        setAbsStudents(data.students || []);
      }
    } catch (err) {
      console.error('Error fetching attendance recap:', err);
    } finally {
      setLoadingAbs(false);
    }
  };

  // Fetch Nilai matrix
  const loadNilaiMatrix = async (classId: number) => {
    setLoadingNilai(true);
    try {
      const res = await fetch(`/api/rekap/nilai/${classId}`);
      if (res.ok) {
        const data = await res.json();
        setActivities(data.activities || []);
        setNilaiStudents(data.students || []);
      }
    } catch (err) {
      console.error('Error fetching grade recap:', err);
    } finally {
      setLoadingNilai(false);
    }
  };

  useEffect(() => {
    if (selectedClassId) {
      if (activeSubTab === 'absensi') {
        loadAbsensiMatrix(selectedClassId);
      } else {
        loadNilaiMatrix(selectedClassId);
      }
    }
  }, [selectedClassId, activeSubTab]);

  const handleRefresh = () => {
    if (selectedClassId) {
      if (activeSubTab === 'absensi') {
        loadAbsensiMatrix(selectedClassId);
      } else {
        loadNilaiMatrix(selectedClassId);
      }
    }
  };

  const getSelectedClassName = () => {
    const cl = classes.find(c => c.id === selectedClassId);
    return cl ? cl.nama_kelas : 'Tidak Diketahui';
  };

  const getSelectedClassSekolah = () => {
    const cl = classes.find(c => c.id === selectedClassId);
    return cl ? cl.sekolah || 'SMK Ibu' : 'SMK Ibu';
  };

  // Export Absensi to Excel
  const exportAbsensiXLS = () => {
    try {
      if (absStudents.length === 0) {
        alert('Tidak ada data absensi untuk diekspor.');
        return;
      }

      const className = getSelectedClassName();
      const schoolName = getSelectedClassSekolah();

      // Flat data construction
      const exportRows = absStudents.map((s, index) => {
        const base: Record<string, any> = {
          "No": index + 1,
          "NIS": s.nis,
          "Nama Siswa": s.nama,
          "L/P": s.jenis_kelamin
        };

        // Add daily status columns
        absDates.forEach(date => {
          base[date] = s.details[date] || '-';
        });

        // Add summaries
        base["Hadir (H)"] = s.summary.hadir;
        base["Izin (I)"] = s.summary.izin;
        base["Sakit (S)"] = s.summary.sakit;
        base["Alfa (A)"] = s.summary.alfa;
        base["Total Hari"] = s.summary.total;
        base["% Kehadiran"] = `${s.summary.rate}%`;

        return base;
      });

      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Rekap Presensi");

      // Auto column widths
      if (exportRows.length > 0) {
        const colWidths = Object.keys(exportRows[0] || {}).map(key => {
          const maxLen = Math.max(
            key.length,
            ...exportRows.map(row => String(row[key] || '').length)
          );
          return { wch: maxLen + 3 };
        });
        worksheet['!cols'] = colWidths;
      }

      const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = `rekap_presensi_${className.replace(/\s+/g, '_').toLowerCase()}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Gagal mengekspor data: ${err.message}`);
    }
  };

  // Export Nilai to Excel
  const exportNilaiXLS = () => {
    try {
      if (nilaiStudents.length === 0) {
        alert('Tidak ada data nilai untuk diekspor.');
        return;
      }

      const className = getSelectedClassName();

      // Flat data construction for grading
      const exportRows = nilaiStudents.map((s, index) => {
        const base: Record<string, any> = {
          "No": index + 1,
          "NIS": s.nis,
          "Nama Siswa": s.nama,
          "L/P": s.jenis_kelamin
        };

        // Add grading columns
        activities.forEach(act => {
          const score = s.grades[act.id];
          base[`${act.nama_aktivitas} (${act.tanggal})`] = score !== undefined ? score : '-';
        });

        const averageKkm = activities.length > 0
          ? activities.reduce((acc, curr) => acc + (curr.kkm ?? 75), 0) / activities.length
          : 75;

        base["Rata-rata"] = s.average;
        base["Keterangan KKM"] = s.average >= averageKkm ? 'Tuntas' : 'Remedial';

        return base;
      });

      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Rekap Penilaian");

      // Auto column widths
      if (exportRows.length > 0) {
        const colWidths = Object.keys(exportRows[0] || {}).map(key => {
          const maxLen = Math.max(
            key.length,
            ...exportRows.map(row => String(row[key] || '').length)
          );
          return { wch: maxLen + 3 };
        });
        worksheet['!cols'] = colWidths;
      }

      const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = `rekap_nilai_kelas_${className.replace(/\s+/g, '_').toLowerCase()}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Gagal mengekspor data: ${err.message}`);
    }
  };

  // Print trigger
  const handlePrint = () => {
    window.print();
  };

  const filteredAbsStudents = absStudents.filter(s =>
    s.nama.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.nis.includes(searchQuery)
  );

  const filteredNilaiStudents = nilaiStudents.filter(s =>
    s.nama.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.nis.includes(searchQuery)
  );

  return (
    <div className="space-y-6">
      {/* Stylesheet specifically designed for high-resolution standard landscape report printing */}
      <style>{`
        @media print {
          body {
            background: white !important;
            color: black !important;
          }
          nav, header, footer, button, select, input, .no-print, #fab-master-btn {
            display: none !important;
          }
          .print-container {
            display: block !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 20px !important;
          }
          .rekap-print-title {
            display: block !important;
            font-family: Arial, sans-serif;
            text-align: center;
            margin-bottom: 25px;
          }
          table {
            width: 100% !important;
            border-collapse: collapse !important;
            color: black !important;
            font-family: Arial, sans-serif;
            font-size: 11px !important;
          }
          th, td {
            border: 1px solid #333 !important;
            padding: 6px 8px !important;
            text-align: left !important;
          }
          th {
            background-color: #f2f2f2 !important;
            font-weight: bold !important;
          }
          .text-rose-400, .text-rose-450 {
            color: #d32f2f !important;
            font-weight: bold !important;
          }
          .text-emerald-400 {
            color: #2e7d32 !important;
          }
          .bg-[#161b22], .bg-[#0f1219], .shadow-xl, .shadow-2xl {
            background: transparent !important;
            border: none !important;
            box-shadow: none !important;
          }
          .rounded-3xl, .rounded-2xl, .rounded-xl {
            border-radius: 0 !important;
          }
        }
      `}</style>

      {/* Title block */}
      <div className="bg-[#161b22] p-5 rounded-3xl border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl no-print">
        <div className="space-y-1">
          <h4 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            <BookOpen className="w-5.5 h-5.5 text-blue-400" />
            <span>Rekapitulasi Data Kelas</span>
          </h4>
          <p className="text-xs text-slate-500">
            Tinjau seluruh matrix presensi dan penilaian mata pelajaran siswa secara makro untuk dicetak atau diunduh.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedClassId || ''}
            onChange={(e) => onClassChange(Number(e.target.value))}
            className="px-3.5 py-2.5 bg-blue-950/40 border border-blue-500/30 rounded-xl text-xs font-bold text-blue-400 focus:outline-none"
          >
            <option value="" className="bg-[#161b22] text-slate-300">-- Pilih Kelas --</option>
            {classes.map((k) => (
              <option key={k.id} value={k.id} className="bg-[#161b22] text-slate-300">{k.nama_kelas}</option>
            ))}
          </select>

          {selectedClassId && (
            <button
              onClick={handleRefresh}
              className="p-2.5 bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 transition cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {selectedClassId ? (
        <div className="space-y-6 print-container">
          
          {/* Printable Header - hidden on screen, visible only when printing */}
          <div className="hidden rekap-print-title">
            <h2 className="text-xl font-extrabold uppercase tracking-wide">LAPORAN REKAPITULASI DATA BELAJAR</h2>
            <h3 className="text-lg font-bold text-gray-700 mt-1">{getSelectedClassSekolah()}</h3>
            <p className="text-xs mt-2 text-gray-600">
              Kelas: <strong>{getSelectedClassName()}</strong> | Tanggal Cetak: {new Date().toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
            <p className="text-xs text-gray-500">Tipe Laporan: {activeSubTab === 'absensi' ? 'Buku Presensi Kehadiran' : 'Kumpulan Nilai Ujian & KKM'}</p>
            <hr className="my-4 border-gray-400" />
          </div>

          {/* Sub Navbar Selector and Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#161b22] p-4 rounded-3xl border border-slate-800 shadow-lg no-print">
            <div className="flex bg-[#0f1219] p-1 rounded-xl border border-slate-800 self-start sm:self-auto">
              <button
                onClick={() => setActiveSubTab('absensi')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center space-x-2 transition-all ${
                  activeSubTab === 'absensi'
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Buku Presensi</span>
              </button>

              <button
                onClick={() => setActiveSubTab('nilai')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center space-x-2 transition-all ${
                  activeSubTab === 'nilai'
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>Buku Nilai</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Cari nama / NIS siswa..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="px-3.5 py-2 bg-[#0f1219] border border-slate-800 rounded-xl text-xs text-slate-350 focus:outline-none focus:border-slate-700 w-full sm:w-[200px]"
              />

              <button
                onClick={activeSubTab === 'absensi' ? exportAbsensiXLS : exportNilaiXLS}
                className="flex items-center space-x-1.5 text-xs font-bold bg-emerald-950/30 border border-emerald-500/25 text-emerald-400 px-4 py-2 rounded-xl hover:bg-emerald-900/40 transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Excel (.xlsx)</span>
              </button>

              <button
                onClick={handlePrint}
                className="flex items-center space-x-1.5 text-xs font-bold bg-blue-950/40 border border-blue-500/25 text-blue-400 px-4 py-2 rounded-xl hover:bg-blue-900/40 transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak / PDF</span>
              </button>
            </div>
          </div>

          {/* Matrix data presentation table */}
          {activeSubTab === 'absensi' ? (
            <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4 no-print">
                <span className="text-xs font-bold text-slate-400 tracking-wider uppercase">
                  Matrix Kehadiran Siswa Kelas {getSelectedClassName()}
                </span>
                <span className="text-3xs font-mono font-bold bg-[#0f1219] px-2.5 py-1 text-slate-500 border border-slate-800 rounded-full">
                  {absDates.length} Hari Pertemuan Tercetak
                </span>
              </div>

              {loadingAbs ? (
                <div className="py-24 text-center text-slate-500 space-y-2">
                  <Loader2 className="w-7 h-7 mx-auto animate-spin text-blue-500" />
                  <p className="text-xs">Mengkalkulasi persentase data absensi kelas...</p>
                </div>
              ) : absStudents.length === 0 ? (
                <div className="py-20 text-center text-slate-550 text-sm">
                  Belum ada data riwayat absensi kelas atau siswa terdaftar.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs text-slate-300 min-w-[700px]">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0f1219] text-slate-400 font-bold">
                        <th className="p-3 font-semibold text-center w-[50px] no-print">No</th>
                        <th className="p-3 font-semibold">NIS</th>
                        <th className="p-3 font-semibold">Nama Siswa</th>
                        <th className="p-3 font-semibold text-center w-[60px]">L/P</th>
                        
                        {/* Daily dates header */}
                        {absDates.map((date) => (
                          <th key={date} className="p-2 text-center text-[10px] font-mono min-w-[75px]">
                            {(() => {
                              const parts = date.replace(/-/g, '/').split('/');
                              return parts.length === 3 ? `${parts[2]}/${parts[1]}` : date;
                            })()}
                          </th>
                        ))}

                        <th className="p-3 text-center text-emerald-400 font-semibold bg-emerald-950/10 border-l border-slate-800">H</th>
                        <th className="p-3 text-center text-amber-400 font-semibold bg-amber-950/10">I</th>
                        <th className="p-3 text-center text-blue-400 font-semibold bg-blue-950/10">S</th>
                        <th className="p-3 text-center text-rose-455 font-semibold bg-rose-950/10">A</th>
                        <th className="p-3 text-center font-bold text-slate-200 border-l border-slate-800">%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {filteredAbsStudents.map((siswa, i) => (
                        <tr key={siswa.nis} className="hover:bg-slate-900/35 transition duration-150">
                          <td className="p-3 text-center text-slate-500 font-mono no-print">{i + 1}</td>
                          <td className="p-3 font-mono text-slate-400">{siswa.nis}</td>
                          <td className="p-3 font-bold text-slate-200">{siswa.nama}</td>
                          <td className="p-3 text-center font-semibold text-slate-400">{siswa.jenis_kelamin}</td>

                          {/* Daily attendance markers */}
                          {absDates.map((date) => {
                            const stat = siswa.details[date];
                            const badgeColor = 
                              stat === 'Hadir' ? 'text-emerald-400 font-bold bg-emerald-950/20 px-1 py-0.5 rounded' :
                              stat === 'Izin' ? 'text-amber-500 font-bold bg-amber-950/20 px-1 py-0.5 rounded' :
                              stat === 'Sakit' ? 'text-blue-400 font-bold bg-blue-950/20 px-1 py-0.5 rounded' :
                              stat === 'Alfa' ? 'text-rose-450 font-bold bg-rose-950/20 px-1 py-0.5 rounded' : 'text-slate-600';
                            return (
                              <td key={date} className="p-2 text-center font-bold text-[11px]">
                                <span className={badgeColor}>
                                  {stat ? stat[0] : '-'}
                                </span>
                              </td>
                            );
                          })}

                          {/* Summaries */}
                          <td className="p-3 text-center font-mono font-bold text-emerald-400 bg-emerald-990/5 border-l border-slate-850">{siswa.summary.hadir}</td>
                          <td className="p-3 text-center font-mono font-bold text-amber-500 bg-amber-990/5">{siswa.summary.izin}</td>
                          <td className="p-3 text-center font-mono font-bold text-blue-400 bg-blue-990/5">{siswa.summary.sakit}</td>
                          <td className="p-3 text-center font-mono font-bold text-rose-455 bg-rose-990/5">{siswa.summary.alfa}</td>
                          <td className="p-3 text-center font-mono font-extrabold text-blue-400 border-l border-slate-850 bg-blue-950/10">
                            {siswa.summary.rate}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4 no-print">
                <span className="text-xs font-bold text-slate-400 tracking-wider uppercase">
                  Matrix Penilaian Akademis &amp; Capaian KKM Kelas {getSelectedClassName()}
                </span>
                <span className="text-3xs font-mono font-bold bg-[#0f1219] px-2.5 py-1 text-slate-500 border border-slate-800 rounded-full">
                  {activities.length} Kegiatan Tugas/Ujian Tercatat
                </span>
              </div>

              {loadingNilai ? (
                <div className="py-24 text-center text-slate-500 space-y-2">
                  <Loader2 className="w-7 h-7 mx-auto animate-spin text-blue-500" />
                  <p className="text-xs">Menyusun matrix akumulasi rincian kompetensi siswa...</p>
                </div>
              ) : nilaiStudents.length === 0 ? (
                <div className="py-20 text-center text-slate-550 text-sm">
                  Belum ada data nilai ulangan/kegiatan terdaftar untuk kelas ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs text-slate-300 min-w-[700px]">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0f1219] text-slate-400 font-bold">
                        <th className="p-3 font-semibold text-center w-[50px] no-print">No</th>
                        <th className="p-3 font-semibold">NIS</th>
                        <th className="p-3 font-semibold">Nama Siswa</th>
                        <th className="p-3 font-semibold text-center w-[60px]">L/P</th>

                        {/* Activities columns */}
                        {activities.map(act => (
                          <th key={act.id} className="p-2 text-center text-[10.5px] font-sans min-w-[100px] leading-tight">
                            <span className="block truncate max-w-[120px] mx-auto" title={act.nama_aktivitas}>
                              {act.nama_aktivitas}
                            </span>
                            <span className="block text-[9px] font-mono text-slate-550 mt-0.5">
                              {(() => {
                                const parts = act.tanggal.replace(/-/g, '/').split('/');
                                return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : act.tanggal;
                              })()}
                            </span>
                          </th>
                        ))}

                        <th className="p-3 text-center font-extrabold text-slate-100 bg-blue-950/20 border-l border-slate-800 min-w-[80px]">Rata-rata</th>
                        <th className="p-3 text-center font-bold text-slate-400">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {filteredNilaiStudents.map((siswa, i) => {
                        const averageKkm = activities.length > 0
                          ? activities.reduce((acc, curr) => acc + (curr.kkm ?? 75), 0) / activities.length
                          : 75;
                        const isUnderKkm = siswa.average < averageKkm;
                        return (
                          <tr key={siswa.nis} className="hover:bg-slate-900/35 transition duration-150">
                            <td className="p-3 text-center text-slate-500 font-mono no-print">{i + 1}</td>
                            <td className="p-3 font-mono text-slate-400">{siswa.nis}</td>
                            <td className="p-3 font-bold text-slate-200">{siswa.nama}</td>
                            <td className="p-3 text-center font-semibold text-slate-400">{siswa.jenis_kelamin}</td>

                            {/* Scores */}
                            {activities.map(act => {
                              const score = siswa.grades[act.id];
                              const remark = siswa.notes[act.id];
                              const activityKkm = act.kkm ?? 75;
                              const lowScore = score !== undefined && score < activityKkm;
                              return (
                                <td key={act.id} className="p-2 text-center">
                                  <span className={`block font-mono font-bold text-sm ${
                                    lowScore ? 'text-rose-450' : score !== undefined ? 'text-emerald-400' : 'text-slate-600'
                                  }`}>
                                    {score !== undefined ? score : '-'}
                                  </span>
                                  {remark && (
                                    <span className="block text-[8.5px] text-slate-500 italic truncate max-w-[100px] mx-auto no-print" title={remark}>
                                      "{remark}"
                                    </span>
                                  )}
                                </td>
                              );
                            })}

                            {/* Aggregates */}
                            <td className={`p-3 text-center font-mono font-extrabold text-sm border-l border-slate-850 ${
                              isUnderKkm ? 'text-rose-400 bg-rose-950/10' : 'text-emerald-400 bg-emerald-950/10'
                            }`}>
                              {siswa.average}
                            </td>

                            <td className="p-3 text-center">
                              <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                isUnderKkm 
                                  ? 'bg-rose-950/30 text-rose-450 border-rose-500/20' 
                                  : 'bg-emerald-950/30 text-emerald-400 border-emerald-500/20'
                              }`}>
                                {isUnderKkm ? 'Remedial' : 'Tuntas'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Simple Printable Sign-off area */}
          <div className="hidden sm:block md:hidden lg:hidden xl:hidden print:flex justify-between items-center mt-12 text-xs pt-12 border-t border-gray-300 font-sans print:text-black">
            <div className="text-center w-[200px]">
              <p>Mengetahui,</p>
              <p className="font-bold mt-16">Kepala Sekolah {getSelectedClassSekolah()}</p>
              <div className="border-b border-black w-40 mx-auto mt-4"></div>
              <p className="text-[10px] mt-1">NIP. ..................................</p>
            </div>
            <div className="text-center w-[200px]">
              <p>Guru Kelas / Penguji,</p>
              <p className="font-bold mt-16">Guru Bidang Studi</p>
              <div className="border-b border-black w-40 mx-auto mt-4"></div>
              <p className="text-[10px] mt-1">NIP. ..................................</p>
            </div>
          </div>

        </div>
      ) : (
        <div className="bg-[#161b22] p-12 text-center rounded-3xl border border-dashed border-slate-800 text-slate-550 text-sm">
          Silakan pilih kelas terlebih dahulu untuk mempersiapkan lembar rekapitulasi data.
        </div>
      )}
    </div>
  );
}
