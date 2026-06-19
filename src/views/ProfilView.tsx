import { useEffect, useState } from 'react';
import { User, Users, GraduationCap, Award, Percent, ClipboardCheck, Calendar, ShieldCheck, Heart, Info, RefreshCw, Settings, FileSpreadsheet } from 'lucide-react';
import AdminView from './AdminView';
import RekapView from './RekapView';
import { Kelas, Pengguna } from '../types';

interface StatsModel {
  total_kelas: number;
  total_siswa: number;
  total_l: number;
  total_p: number;
  total_absensi: number;
  rata_rata_nilai: number;
  persen_remedial: number;
  total_remedial: number;
}

interface ProfilViewProps {
  currentUser: Pengguna;
  classes: Kelas[];
  onRefreshClasses: () => Promise<void>;
  onNavigateToTab: (tab: string, classId?: number) => void;
  loadingClasses: boolean;
  selectedClassId: number | null;
  onClassChange: (id: number) => void;
}

export default function ProfilView({
  currentUser,
  classes,
  onRefreshClasses,
  onNavigateToTab,
  loadingClasses,
  selectedClassId,
  onClassChange
}: ProfilViewProps) {
  const [profileTab, setProfileTab] = useState<'stats' | 'rekap' | 'admin'>('stats');
  const [stats, setStats] = useState<StatsModel | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/stats');
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Error fetching stats:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  return (
    <div className="space-y-6">
      {/* Subtab Selector */}
      <div className="flex bg-[#161b22] p-1.5 rounded-2xl border border-slate-800 self-start w-fit select-none">
        <button
          onClick={() => setProfileTab('stats')}
          className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center space-x-2 transition-all cursor-pointer ${
            profileTab === 'stats'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Profil &amp; Statistik</span>
        </button>

        <button
          onClick={() => setProfileTab('rekap')}
          className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center space-x-2 transition-all cursor-pointer ${
            profileTab === 'rekap'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Rekap &amp; Cetak</span>
        </button>

        {currentUser.role === 'admin' && (
          <button
            onClick={() => setProfileTab('admin')}
            className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center space-x-2 transition-all cursor-pointer ${
              profileTab === 'admin'
                ? 'bg-blue-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Manajemen Sistem (Admin)</span>
          </button>
        )}
      </div>

      {profileTab === 'admin' && currentUser.role === 'admin' ? (
        <AdminView
          classes={classes}
          onRefreshClasses={onRefreshClasses}
          currentUser={currentUser}
          onNavigateToTab={onNavigateToTab}
        />
      ) : profileTab === 'rekap' ? (
        <RekapView
          classes={classes}
          loadingClasses={loadingClasses}
          selectedClassId={selectedClassId}
          onClassChange={onClassChange}
        />
      ) : (
        <>
      {/* Teacher Profile Card */}
      <div className="bg-[#161b22] rounded-3xl p-6 border border-slate-800 shadow-xl flex flex-col sm:flex-row items-center sm:items-start space-y-4 sm:space-y-0 sm:space-x-5 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-4 shrink-0">
          <button 
            onClick={fetchStats}
            title="Muat Ulang Statistik"
            className="p-2 hover:bg-slate-800/60 text-slate-500 hover:text-slate-300 rounded-full transition-all cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : ''}`} />
          </button>
        </div>

        <div className="w-20 h-20 bg-blue-950/40 text-blue-400 rounded-full flex items-center justify-center text-4xl font-extrabold font-sans shrink-0 border-4 border-slate-800">
          G
        </div>

        <div className="text-center sm:text-left flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-col sm:flex-row sm:items-center p-0.5 gap-1.5 justify-center sm:justify-start">
            <h3 className="text-lg font-extrabold text-slate-100">Guru Pintar SMK Ibu</h3>
            <span className="px-2.5 py-0.5 bg-emerald-950/30 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold rounded-full w-fit mx-auto sm:mx-0">
              Pengajar Aktif
            </span>
          </div>
          <p className="text-xs text-slate-400 font-semibold font-mono">NIP. 198506122010121003 • Pengajar Produktif Rekayasa Perangkat Lunak</p>
          <p className="text-xs text-slate-400 max-w-md leading-relaxed">
            Mengampu mata pelajaran Pemrograman Web, Pemrograman Perangkat Bergerak, dan Basis Data di bawah naungan SMK Ibu.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <h4 className="text-xs font-extrabold text-slate-400 tracking-wider uppercase font-mono">Dasbor Kinerja Kelas &amp; KKM</h4>
        
        {loading ? (
          <div className="py-12 text-center text-slate-500 bg-[#161b22] rounded-3xl border border-slate-800">
            Sedang menghitung statistik...
          </div>
        ) : !stats ? (
          <div className="py-12 text-center text-slate-500 bg-[#161b22] rounded-3xl border border-slate-800 text-sm">
            Gagal mengambil rangkuman statistik.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Class counts */}
            <div className="bg-[#161b22] p-5 rounded-3xl border border-slate-800 space-y-3.5 shadow-md">
              <div className="flex items-center justify-between">
                <span className="text-2xs font-extrabold uppercase text-slate-500 tracking-wide">Daftar Kelas</span>
                <div className="p-1.5 bg-blue-950/40 text-blue-400 border border-blue-500/10 rounded-xl">
                  <GraduationCap className="w-4 h-4" />
                </div>
              </div>
              <div>
                <span className="text-3xl font-extrabold font-sans text-slate-100 block leading-none">{stats.total_kelas}</span>
                <span className="text-xs text-slate-400 mt-1 inline-block">Kelas Aktif Semester Ganjil</span>
              </div>
            </div>

            {/* Student counts */}
            <div className="bg-[#161b22] p-5 rounded-3xl border border-slate-800 space-y-3.5 shadow-md">
              <div className="flex items-center justify-between">
                <span className="text-2xs font-extrabold uppercase text-slate-500 tracking-wide">Total Siswa Bina</span>
                <div className="p-1.5 bg-indigo-950/40 text-indigo-400 border border-indigo-500/10 rounded-xl">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div>
                <span className="text-3xl font-extrabold font-sans text-slate-100 block leading-none">{stats.total_siswa}</span>
                <span className="text-2xs text-slate-400 mt-1 leading-none inline-block">
                  Laki-laki: <strong className="text-blue-400 font-mono">{stats.total_l}</strong> | Perempuan: <strong className="text-pink-400 font-mono">{stats.total_p}</strong>
                </span>
              </div>
            </div>

            {/* Average Grades */}
            <div className="bg-[#161b22] p-5 rounded-3xl border border-slate-800 space-y-3.5 shadow-md">
              <div className="flex items-center justify-between">
                <span className="text-2xs font-extrabold uppercase text-slate-500 tracking-wide">Rataan Nilai</span>
                <div className="p-1.5 bg-emerald-950/40 text-emerald-400 border border-emerald-500/10 rounded-xl">
                  <Award className="w-4 h-4" />
                </div>
              </div>
              <div>
                <span className="text-3xl font-extrabold font-sans text-slate-100 block leading-none">{stats.rata_rata_nilai}</span>
                <span className="text-xs text-slate-400 mt-1 inline-block">Acuan KKM Default: <strong className="text-emerald-400 font-mono">75</strong> (Dapat diubah guru)</span>
              </div>
            </div>

            {/* Remedial Ratio */}
            <div className="bg-[#161b22] p-5 rounded-3xl border border-slate-800 space-y-3.5 shadow-md">
              <div className="flex items-center justify-between">
                <span className="text-2xs font-extrabold uppercase text-slate-500 tracking-wide">Remedial Rate</span>
                <div className="p-1.5 bg-rose-950/40 text-rose-400 border border-rose-500/10 rounded-xl">
                  <Percent className="w-4 h-4" />
                </div>
              </div>
              <div>
                <span className="text-3xl font-extrabold font-sans text-slate-100 block leading-none">{stats.persen_remedial}%</span>
                <span className="text-2xs text-slate-400 mt-1 leading-none inline-block">
                  Total: <strong className="text-rose-450 font-mono">{stats.total_remedial}</strong> Jiwa Remedial ({stats.total_siswa - stats.total_remedial} Tuntas)
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Visual Progress Meters for School Identity */}
      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
            <h5 className="font-bold text-slate-200 text-sm">Rasio Kepadatan Kelas Berdasarkan Gender</h5>
            
            <div className="space-y-3.5">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span className="text-blue-400">Siswa Laki-laki ({stats.total_l})</span>
                <span className="text-pink-400">Siswa Perempuan ({stats.total_p})</span>
              </div>

              {/* Progress bar container */}
              <div className="h-3.5 w-full bg-[#0f1219] rounded-full overflow-hidden flex border border-slate-800">
                <div 
                  className="bg-blue-500 h-full transition-all duration-500" 
                  style={{ width: `${stats.total_siswa ? (stats.total_l / stats.total_siswa) * 100 : 50}%` }}
                />
                <div 
                  className="bg-pink-500 h-full transition-all duration-500" 
                  style={{ width: `${stats.total_siswa ? (stats.total_p / stats.total_siswa) * 100 : 50}%` }}
                />
              </div>

              <div className="text-[10px] text-slate-500 leading-relaxed">
                Diperoleh dari total data siswa aktif di SQLite. Rasio seimbang membantu guru merumuskan metode pembagian kelompok kerja yang merata di kelas.
              </div>
            </div>
          </div>

          <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
            <h5 className="font-bold text-slate-200 text-sm">Persentase Tingkat Ketuntasan Siswa</h5>
            
            <div className="space-y-3.5">
              <div className="flex justify-between items-center text-xs font-medium">
                <span className="text-slate-400">Mencapai KKM Aktif</span>
                <span className="font-extrabold text-emerald-400">{100 - stats.persen_remedial}%</span>
              </div>

              <div className="h-3 w-full bg-[#0f1219] rounded-full overflow-hidden border border-slate-800">
                <div 
                  className="bg-emerald-500 h-full rounded-full transition-all" 
                  style={{ width: `${100 - stats.persen_remedial}%` }}
                />
              </div>

              <div className="text-[10px] text-slate-500 leading-relaxed flex items-start space-x-1.5">
                <Info className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
                <span>Angka ini menunjukkan presentasi kelulusan dari total seluruh tes yang dimasukkan guru ke database. Semakin tinggi angka ketuntasan, semakin baik serapan materi.</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* About Application */}
      <div className="bg-gradient-to-br from-blue-900/15 via-slate-900/5 to-slate-900/10 p-5 rounded-3xl border border-slate-800 flex items-start space-x-3.5">
        <div className="bg-blue-600/20 text-blue-400 border border-blue-500/20 px-3 py-1.5 text-xs font-bold rounded-2xl flex items-center justify-center shrink-0 font-mono">
          SiGup
        </div>
        <div className="space-y-1">
          <h5 className="font-extrabold text-slate-200 text-sm">Sistem Guru Pintar (SiGup) v1.4</h5>
          <p className="text-slate-400 text-xs leading-relaxed">
            Dikembangkan untuk membantu efektivitas guru SMK Ibu dalam memantau presensi dan rekapitulasi KKM siswa secara langsung. Data disimpan secara instan di SQLite lokal berkecepatan tinggi.
          </p>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
