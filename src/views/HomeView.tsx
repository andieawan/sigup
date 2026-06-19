import React, { useState, useEffect } from 'react';
import { School, Layers, Upload, Download, Users, Trash2, ArrowRight, CheckCircle2, UserPlus, Info, Calendar, UserX, UserCheck } from 'lucide-react';
import { Kelas, Siswa, Pengguna, Jadwal } from '../types';
import { ResponsiveContainer, ComposedChart, CartesianGrid, XAxis, YAxis, Tooltip, Legend, Bar, Line } from 'recharts';

interface HomeViewProps {
  currentUser: Pengguna;
  classes: Kelas[];
  loadingClasses: boolean;
  onRefreshClasses: () => void;
  onNavigateToTab: (tab: string, classId?: number) => void;
  onOpenAddKelasModal: () => void;
  onOpenAddSiswaModal: () => void;
}

export default function HomeView({
  currentUser,
  classes,
  loadingClasses,
  onRefreshClasses,
  onNavigateToTab,
  onOpenAddKelasModal,
  onOpenAddSiswaModal,
}: HomeViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'sekolah' | 'kelas'>('sekolah');
  const [selectedClassForImport, setSelectedClassForImport] = useState<string>('');
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreview, setCsvPreview] = useState<Array<{ nis: string; nama: string; jenis_kelamin: string }>>([]);
  const [importStatus, setImportStatus] = useState<{ type: 'success' | 'error' | ''; message: string }>({ type: '', message: '' });
  const [selectedClassForView, setSelectedClassForView] = useState<number | null>(null);
  const [siswaListForView, setSiswaListForView] = useState<Siswa[]>([]);
  const [loadingSiswa, setLoadingSiswa] = useState<boolean>(false);
  const [classStats, setClassStats] = useState<Array<{
    name: string;
    fullName: string;
    'Kehadiran (%)': number;
    'Tugas Kosong': number;
  }>>([]);
  const [loadingStats, setLoadingStats] = useState<boolean>(false);

  // Schedules state for home view
  const [schedules, setSchedules] = useState<Jadwal[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState<boolean>(false);

  const fetchSchedules = async () => {
    setLoadingSchedules(true);
    try {
      const res = await fetch('/api/jadwal');
      if (res.ok) {
        const data = await res.json();
        setSchedules(data);
      }
    } catch (e) {
      console.error('Error fetching schedules at HomeView:', e);
    } finally {
      setLoadingSchedules(false);
    }
  };

  useEffect(() => {
    fetchSchedules();
  }, []);

  // Filter classes taught by teacher (if not admin)
  const taughtClassIds = new Set(
    schedules
      .filter(s => String(s.guru_id) === String(currentUser.id) || s.username_guru === currentUser.username)
      .map(s => s.kelas_id)
  );
  
  const displayedClasses = currentUser.role === 'admin'
    ? classes
    : classes.filter(k => taughtClassIds.has(k.id));

  // Parse CSV client side to preview and validate
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFile(file);
    setImportStatus({ type: '', message: '' });

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const lines = text.split(/\r?\n/);
      if (lines.length > 1) {
        const preview: typeof csvPreview = [];
        let delimiter = ',';
        if (lines[0].includes(';') && !lines[0].includes(',')) {
          delimiter = ';';
        }
        const headers = lines[0].split(delimiter).map(h => h.trim().toLowerCase());
        const nisIdx = headers.findIndex(h => h.includes('nis'));
        const namaIdx = headers.findIndex(h => h.includes('nama'));
        const jkIdx = headers.findIndex(h => h.includes('jenis') || h.includes('kelamin') || h.includes('jk') || h.includes('gender'));

        if (nisIdx === -1 || namaIdx === -1) {
          setImportStatus({
            type: 'error',
            message: 'Kolom CSV tidak valid. Harus ada header "NIS" dan "Nama".',
          });
          return;
        }

        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          
          const cols: string[] = [];
          let currentVal = '';
          let inQuotes = false;
          for (let c = 0; c < line.length; c++) {
            const char = line[c];
            if (char === '"') {
              inQuotes = !inQuotes;
            } else if (char === delimiter && !inQuotes) {
              cols.push(currentVal.trim());
              currentVal = '';
            } else {
              currentVal += char;
            }
          }
          cols.push(currentVal.trim());

          if (cols.length > Math.max(nisIdx, namaIdx)) {
            const nis = cols[nisIdx];
            const nama = cols[namaIdx];
            let jk = cols[jkIdx] || 'L';
            jk = jk.toUpperCase().startsWith('P') || jk.toLowerCase().includes('perempuan') ? 'P' : 'L';
            
            if (nis && nama) {
              preview.push({ nis, nama, jenis_kelamin: jk });
            }
          }
        }
        setCsvPreview(preview.slice(0, 5)); // show first 5 preview rows
      }
    };
    reader.readAsText(file);
  };

  const handleUploadCSV = async () => {
    if (!csvFile) {
      setImportStatus({ type: 'error', message: 'Silakan pilih file CSV terlebih dahulu.' });
      return;
    }
    if (!selectedClassForImport) {
      setImportStatus({ type: 'error', message: 'Silakan hubungkan file dengan kelas terlebih dahulu.' });
      return;
    }

    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const text = reader.result as string;
        const response = await fetch(`/api/import-siswa/${selectedClassForImport}`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: text,
        });

        const resData = await response.json();
        if (response.ok) {
          setImportStatus({ type: 'success', message: resData.message || 'Data siswa berhasil diimpor!' });
          setCsvFile(null);
          setCsvPreview([]);
          // clear input
          const fileInput = document.getElementById('csv-file-input') as HTMLInputElement;
          if (fileInput) fileInput.value = '';
          if (selectedClassForView === parseInt(selectedClassForImport)) {
            handleViewSiswa(parseInt(selectedClassForImport));
          }
        } else {
          setImportStatus({ type: 'error', message: resData.error || 'Gagal mengimpor file.' });
        }
      };
      reader.readAsText(csvFile);
    } catch (error: any) {
      setImportStatus({ type: 'error', message: `Kesalahan: ${error.message}` });
    }
  };

  const downloadSampleCSV = () => {
    const csvContent = "data:text/csv;charset=utf-8,NIS,Nama,Jenis_Kelamin\n1001,Budi Santoso,L\n1002,Siti Aminah,P\n1003,Doni Setiawan,L\n1004,Amelia Kusuma,P";
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "sample_siswa_sigup.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleViewSiswa = async (classId: number) => {
    setSelectedClassForView(classId);
    setLoadingSiswa(true);
    setLoadingStats(true);
    try {
      const res = await fetch(`/api/siswa/${classId}`);
      if (res.ok) {
        const data = await res.json();
        setSiswaListForView(data);
      }

      const statsRes = await fetch(`/api/class-stats/${classId}`);
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        const mapped = statsData.map((d: any) => ({
          name: d.nama.split(' ').slice(0, 2).join(' '),
          fullName: d.nama,
          'Kehadiran (%)': d.attendance_rate,
          'Tugas Kosong': d.missing_grades
        }));
        setClassStats(mapped);
      } else {
        setClassStats([]);
      }
    } catch (err) {
      console.error('Error fetching class stats:', err);
      setClassStats([]);
    } finally {
      setLoadingSiswa(false);
      setLoadingStats(false);
    }
  };

  const handleDeactivateSiswa = async (nis: string) => {
    if (!confirm('Apakah Anda yakin ingin menonaktifkan siswa ini? (Siswa Berhenti / Pindah)')) return;
    try {
      const res = await fetch(`/api/siswa/${nis}`, { method: 'DELETE' });
      if (res.ok) {
        setSiswaListForView(prev => prev.map(s => s.nis === nis ? { ...s, status_aktif: 0 } : s));
        if (selectedClassForView) {
          const statsRes = await fetch(`/api/class-stats/${selectedClassForView}`);
          if (statsRes.ok) {
            const statsData = await statsRes.json();
            const mapped = statsData.map((d: any) => ({
              name: d.nama.split(' ').slice(0, 2).join(' '),
              fullName: d.nama,
              'Kehadiran (%)': d.attendance_rate,
              'Tugas Kosong': d.missing_grades
            }));
            setClassStats(mapped);
          }
        }
      }
    } catch (error) {
      console.error(error);
    }
  };

  const handleReactivateSiswa = async (nis: string) => {
    if (!confirm('Apakah Anda yakin ingin mengaktifkan kembali siswa ini?')) return;
    try {
      const res = await fetch(`/api/siswa/${nis}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status_aktif: 1 }),
      });
      if (res.ok) {
        setSiswaListForView(prev => prev.map(s => s.nis === nis ? { ...s, status_aktif: 1 } : s));
        if (selectedClassForView) {
          const statsRes = await fetch(`/api/class-stats/${selectedClassForView}`);
          if (statsRes.ok) {
            const statsData = await statsRes.json();
            const mapped = statsData.map((d: any) => ({
              name: d.nama.split(' ').slice(0, 2).join(' '),
              fullName: d.nama,
              'Kehadiran (%)': d.attendance_rate,
              'Tugas Kosong': d.missing_grades
            }));
            setClassStats(mapped);
          }
        }
      }
    } catch (error) {
      console.error(error);
    }
  };

  const handleDeleteKelas = async (id: number) => {
    if (!confirm('Menghapus kelas akan menghapus semua siswa dan riwayat di dalamnya. Anda yakin?')) return;
    try {
      const res = await fetch(`/api/kelas/${id}`, { method: 'DELETE' });
      if (res.ok) {
        onRefreshClasses();
        if (selectedClassForView === id) {
          setSelectedClassForView(null);
          setSiswaListForView([]);
        }
      }
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className="space-y-6">
      {/* Upper Tab Navigation */}
      <div className="flex bg-[#161b22] p-1.5 rounded-2xl border border-slate-800">
        <button
          onClick={() => setActiveSubTab('sekolah')}
          id="tab-sekolah"
          className={`flex-1 py-3 text-center rounded-xl font-bold transition-all duration-300 flex items-center justify-center space-x-2 text-xs ${
            activeSubTab === 'sekolah'
              ? 'bg-blue-600 text-white shadow-inner'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <School className="w-4 h-4" />
          <span>INFORMASI SEKOLAH</span>
        </button>
        <button
          onClick={() => setActiveSubTab('kelas')}
          id="tab-kelas"
          className={`flex-1 py-3 text-center rounded-xl font-bold transition-all duration-300 flex items-center justify-center space-x-2 text-xs ${
            activeSubTab === 'kelas'
              ? 'bg-blue-600 text-white shadow-inner'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>MANAJEMEN KELAS ({displayedClasses.length})</span>
        </button>
      </div>

      {activeSubTab === 'sekolah' && (
        <div className="space-y-6">
          {/* School Information Card */}
          <div className="bg-gradient-to-br from-blue-600/20 via-indigo-950/10 to-blue-950/30 text-white rounded-3xl p-6 border border-blue-500/30 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/5 rounded-full blur-2xl -mr-12 -mt-12" />
            <div className="relative z-10 space-y-4">
              <span className="bg-blue-600/30 text-blue-400 border border-blue-500/30 text-xs px-3 py-1 rounded-full font-bold inline-block uppercase tracking-wider font-mono">
                Sistem Sekolah Aktif
              </span>
              <div>
                <h3 className="text-2xl font-extrabold text-slate-100 font-sans">SMK Ibu</h3>
                <p className="text-slate-400 text-sm mt-1">Platform Manajemen Absensi &amp; Nilai Praktis Khusus Guru</p>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-800 text-center">
                <div className="bg-[#161b22]/85 border border-slate-800 rounded-2xl p-3">
                  <span className="text-xs text-slate-500 block font-semibold uppercase tracking-wider">Total Kelas</span>
                  <span className="text-xl font-bold text-blue-400">{displayedClasses.length}</span>
                </div>
                <div className="bg-[#161b22]/85 border border-slate-800 rounded-2xl p-3">
                  <span className="text-xs text-slate-500 block font-semibold uppercase tracking-wider">Identitas Instansi</span>
                  <span className="text-xs font-bold truncate text-slate-300 font-mono">SMK IBU</span>
                </div>
              </div>
            </div>
          </div>

          {/* Personalized Schedule Container */}
          <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4">
              <Calendar className="w-16 h-16 text-emerald-500/5" />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Calendar className="w-4.5 h-4.5 text-emerald-400" />
                  <span>Jadwal Mengajar Saya</span>
                </h4>
                <p className="text-slate-400 text-xs mt-0.5">
                  {currentUser.role === 'admin' 
                    ? 'Menampilkan seluruh pemetaan mata pelajaran aktif di SMK Ibu.' 
                    : `Menampilkan jadwal mengajar terdaftar untuk guru bernama ${currentUser.nama}.`}
                </p>
              </div>
              <span className="px-2.5 py-1 bg-[#0f1219] text-emerald-400 text-[10px] font-bold rounded-lg border border-emerald-500/10 font-mono">
                {schedules.filter(s => {
                  if (currentUser.role === 'admin') return true;
                  return String(s.guru_id) === String(currentUser.id) || s.username_guru === currentUser.username;
                }).length} SESI BELAJAR
              </span>
            </div>

            {loadingSchedules ? (
              <div className="py-10 text-center text-slate-500 text-xs">Memuat daftar tugas mengajar...</div>
            ) : schedules.filter(s => {
              if (currentUser.role === 'admin') return true;
              return String(s.guru_id) === String(currentUser.id) || s.username_guru === currentUser.username;
            }).length === 0 ? (
              <div className="p-6 border border-dashed border-slate-800 rounded-2xl text-center text-slate-500 text-xs leading-relaxed space-y-1">
                <p className="font-semibold text-slate-400">Tidak Ada Jadwal Mengajar Terdaftar</p>
                <p className="text-4xs text-slate-600 uppercase tracking-widest font-mono font-bold">Harap hubungi Administrator untuk memetakan Anda ke kelas pelaksana.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {schedules.filter(s => {
                  if (currentUser.role === 'admin') return true;
                  return String(s.guru_id) === String(currentUser.id) || s.username_guru === currentUser.username;
                }).map((s) => (
                  <div key={s.id} className="bg-[#0f1219] p-4.5 rounded-2xl border border-slate-850 hover:border-slate-800/80 transition-all flex flex-col justify-between space-y-3 shadow-md group">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 bg-blue-950/40 text-blue-400 border border-blue-500/10 rounded-md text-[10px] font-extrabold font-mono uppercase tracking-wider leading-none">
                          {s.hari}
                        </span>
                        <span className="text-3xs font-semibold font-mono text-slate-500">
                          {s.waktu_mulai} - {s.waktu_selesai}
                        </span>
                      </div>
                      <div>
                        <h5 className="font-extrabold text-slate-200 group-hover:text-slate-100 transition truncate text-sm">{s.mata_pelajaran}</h5>
                        <p className="text-xs font-semibold text-indigo-400 mt-0.5 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 inline-block" />
                          Kelas: <strong className="font-bold">{s.nama_kelas}</strong>
                        </p>
                      </div>
                      
                      {currentUser.role === 'admin' && (
                        <div className="text-4xs font-mono text-slate-500 pt-1 border-t border-slate-900 leading-none">
                          GURU: <span className="font-bold text-slate-400">{s.nama_guru} ({s.username_guru})</span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-900/60">
                      <button
                        onClick={() => onNavigateToTab('absensi', s.kelas_id)}
                        className="py-1.5 px-2.5 bg-blue-900/40 hover:bg-blue-900/70 text-blue-400 border border-blue-500/10 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3 h-3 text-blue-400" />
                        <span>Mulai Absensi</span>
                      </button>
                      <button
                        onClick={() => onNavigateToTab('nilai', s.kelas_id)}
                        className="py-1.5 px-2.5 bg-indigo-900/40 hover:bg-indigo-900/70 text-indigo-400 border border-indigo-500/10 rounded-lg text-[10px] font-bold transition flex items-center justify-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap"
                      >
                        <ArrowRight className="w-3 h-3 text-indigo-400" />
                        <span>Input Nilai</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Guide and Manual entry cards */}
          <div className={`grid grid-cols-1 ${currentUser.role === 'admin' ? 'sm:grid-cols-2' : ''} gap-4`}>
            {currentUser.role === 'admin' && (
              <div className="bg-[#161b22] p-5 rounded-3xl border border-slate-800 flex items-start space-x-3.5 shadow-md">
                <div className="bg-blue-600/20 text-blue-400 border border-blue-500/20 p-2.5 rounded-2xl">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h5 className="font-bold text-slate-200 text-sm">Ingin Tambah Satu per Satu?</h5>
                  <p className="text-slate-400 text-xs leading-relaxed">Klik tombol floating action (+) di bawah untuk menambah kelas baru atau entri siswa mandiri lewat formulir cepat.</p>
                </div>
              </div>
            )}

            <div className="bg-[#161b22] p-5 rounded-3xl border border-slate-800 flex items-start space-x-3.5 shadow-md">
              <div className="bg-emerald-600/20 text-emerald-400 border border-emerald-500/20 p-2.5 rounded-2xl">
                <Info className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h5 className="font-bold text-slate-200 text-sm">Sinkronisasi Siap Offline</h5>
                <p className="text-slate-400 text-xs leading-relaxed">Tiap absensi dan nilai yang diubah diinstalasi dengan timestamp lokal otomatis untuk mendeteksi status bentrok data.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'kelas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Class List Column */}
          <div className={`${selectedClassForView ? 'lg:col-span-4' : 'lg:col-span-12'} space-y-4`}>
            <div className="flex justify-between items-center">
              <h4 className="text-lg font-bold text-slate-100">Daftar Kelas Tersedia</h4>
              {currentUser.role === 'admin' && (
                <button
                  onClick={onOpenAddKelasModal}
                  className="text-xs text-blue-400 font-bold bg-blue-900/40 border border-blue-500/30 hover:bg-blue-900/60 px-3 py-1.5 rounded-full"
                >
                  + Kelas
                </button>
              )}
            </div>

            {loadingClasses ? (
              <div className="py-12 text-center text-slate-500 font-medium">Loading kelas...</div>
            ) : displayedClasses.length === 0 ? (
              <div className="py-12 bg-[#161b22] rounded-3xl border border-dashed border-slate-800 text-center text-slate-400 text-sm">
                Belum ada kelas terdaftar. {currentUser.role === 'admin' && 'Klik + Kelas untuk memulai.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5">
                {displayedClasses.map((k) => (
                  <div
                    key={k.id}
                    onClick={() => handleViewSiswa(k.id)}
                    className={`p-4 rounded-2xl border text-left cursor-pointer transition-all duration-300 relative overflow-hidden flex items-center justify-between ${
                      selectedClassForView === k.id
                        ? 'bg-gradient-to-br from-blue-600/20 to-blue-900/10 border border-blue-500/30 shadow-md'
                        : 'bg-[#161b22] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-1">
                      <h5 className="font-bold text-slate-200">{k.nama_kelas}</h5>
                      <span className="text-2xs font-semibold px-2 py-0.5 bg-[#0f1219] text-slate-400 rounded-full border border-slate-800">
                        {k.sekolah}
                      </span>
                    </div>

                    <div className="flex items-center space-x-3">
                      {currentUser.role === 'admin' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteKelas(k.id);
                          }}
                          className="p-1.5 text-slate-500 hover:text-rose-500 rounded-md transition"
                          title="Hapus Kelas"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <ArrowRight className={`w-4 h-4 ${selectedClassForView === k.id ? 'text-blue-400 translate-x-1' : 'text-slate-500'} transition-all`} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Student Grid Detail Column */}
          {selectedClassForView && (
            <div className="lg:col-span-8 bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-4 shadow-2xl">
              <div className="flex justify-between items-center pb-3 border-b border-slate-800">
                <div>
                  <h4 className="text-lg font-bold text-slate-100">
                    Siswa di Kelas {classes.find(k => k.id === selectedClassForView)?.nama_kelas}
                  </h4>
                  <span className="text-xs text-slate-500">Total: {siswaListForView.length} siswa terdaftar</span>
                </div>
                <div className="flex space-x-2">
                  {currentUser.role === 'admin' && (
                    <button
                      onClick={onOpenAddSiswaModal}
                      className="bg-blue-600 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-md hover:bg-blue-500"
                    >
                      + Siswa
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setSelectedClassForView(null);
                      setSiswaListForView([]);
                    }}
                    className="text-xs text-slate-400 hover:text-slate-205 px-3 py-1.5"
                  >
                    Tutup Detail
                  </button>
                </div>
              </div>

              {/* View/Edit Actions */}
              <div className="flex gap-2.5">
                <button
                  onClick={() => onNavigateToTab('absensi', selectedClassForView)}
                  className="flex-1 py-2 text-center text-xs font-bold text-blue-400 bg-blue-900/30 border border-blue-500/20 rounded-xl hover:bg-blue-900/50 cursor-pointer"
                >
                  Isi Absensi Kelas
                </button>
                <button
                  onClick={() => onNavigateToTab('nilai', selectedClassForView)}
                  className="flex-1 py-2 text-center text-xs font-bold text-indigo-400 bg-indigo-900/30 border border-indigo-500/20 rounded-xl hover:bg-indigo-900/50 cursor-pointer"
                >
                  Input Nilai Kelas
                </button>
              </div>

              {/* Summary Statistics Section (Recharts) */}
              {classStats && classStats.length > 0 && (
                <div className="bg-[#0f1219] p-4 text-slate-300 rounded-2xl border border-slate-800 space-y-3 shadow-inner">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold text-emerald-450 uppercase tracking-wider font-mono flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse"></span>
                      Statistik Kelas: Kehadiran vs Nilai Kosong
                    </span>
                    <span className="text-3xs text-slate-500 font-bold font-mono">RECHARTS ENGINE</span>
                  </div>

                  <div className="h-[200px] w-full font-mono text-slate-400">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={classStats} margin={{ top: 10, right: -5, left: -25, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" opacity={0.3} />
                        <XAxis dataKey="name" stroke="#4b5563" tick={{ fontSize: 9 }} />
                        <YAxis yAxisId="left" stroke="#3b82f6" tick={{ fontSize: 9 }} domain={[0, 100]} />
                        <YAxis yAxisId="right" orientation="right" stroke="#f43f5e" tick={{ fontSize: 9 }} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#161b22', borderColor: '#374151', borderRadius: '12px', fontSize: '10px', color: '#e5e7eb' }}
                        />
                        <Legend wrapperStyle={{ fontSize: '9px', paddingTop: '4px' }} />
                        <Bar yAxisId="left" dataKey="Kehadiran (%)" fill="#2563eb" radius={[3, 3, 0, 0]} barSize={14} />
                        <Line yAxisId="right" type="monotone" dataKey="Tugas Kosong" stroke="#f43f5e" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="text-[9px] text-slate-550 leading-relaxed">
                    * Komparasi performa per siswa: Batang Biru adalah <strong>Persentase Kehadiran</strong> (skala kiri 0-100%). Garis Merah adalah <strong>Total Ulangan/Tugas Kosong</strong> (skala kanan). Membantu guru melacak penurunan nilai akibat absensi.
                  </p>
                </div>
              )}

              {loadingSiswa ? (
                <div className="py-12 text-center text-slate-500 font-medium">Loading siswa...</div>
              ) : siswaListForView.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-sm space-y-2">
                  <p>Belum ada siswa di kelas ini.</p>
                  <p className="text-xs text-slate-600">Gunakan tab info sekolah untuk mengimpor daftar siswa lewat CSV atau klik + Siswa.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-800 pb-2 text-xs">
                        <th className="pb-2 font-bold text-left uppercase tracking-wider text-[10px]">NIS</th>
                        <th className="pb-2 font-bold text-left uppercase tracking-wider text-[10px]">Nama Lengkap</th>
                        <th className="pb-2 font-bold text-center uppercase tracking-wider text-[10px]">L/P</th>
                        <th className="pb-2 font-bold text-center uppercase tracking-wider text-[10px]">Status</th>
                        {currentUser.role === 'admin' && (
                          <th className="pb-2 font-bold text-center uppercase tracking-wider text-[10px]">Aksi</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {siswaListForView.map((s) => (
                        <tr key={s.nis} className="hover:bg-[#1c2129] transition-colors">
                          <td className="py-3 font-mono font-medium text-slate-400">{s.nis}</td>
                          <td className="py-3 font-bold text-slate-200">{s.nama}</td>
                          <td className="py-3 text-center">
                            <span className={`px-2.5 py-0.5 rounded-full text-3xs font-bold ${
                              s.jenis_kelamin === 'L' ? 'bg-blue-900/40 text-blue-400 border border-blue-500/20' : 'bg-pink-900/40 text-pink-400 border border-pink-500/20'
                            }`} title={s.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'}>
                              {s.jenis_kelamin}
                            </span>
                          </td>
                          <td className="py-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-3xs font-bold ${
                              s.status_aktif !== 0
                                ? 'bg-emerald-950/50 text-emerald-450 border border-emerald-500/20'
                                : 'bg-amber-950/50 text-amber-500 border border-amber-500/20'
                            }`}>
                              {s.status_aktif !== 0 ? 'Aktif' : 'Nonaktif / Keluar'}
                            </span>
                          </td>
                          {currentUser.role === 'admin' && (
                            <td className="py-3 text-center">
                              {s.status_aktif !== 0 ? (
                                <button
                                  onClick={() => handleDeactivateSiswa(s.nis)}
                                  className="text-slate-500 hover:text-amber-500 p-1 transition-colors"
                                  title="Nonaktifkan Siswa (Berhenti/Pindah)"
                                >
                                  <UserX className="w-4 h-4 text-amber-500 hover:text-amber-400" />
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleReactivateSiswa(s.nis)}
                                  className="text-slate-500 hover:text-blue-500 p-1 transition-colors"
                                  title="Aktifkan Kembali Siswa"
                                >
                                  <UserCheck className="w-4 h-4 text-blue-450 hover:text-blue-400" />
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
