import { useState, useEffect } from 'react';
import { Layers, Plus, X, GraduationCap, Sparkles, BookOpen, LogOut, Palette, Sun, Moon } from 'lucide-react';
import { Kelas, Pengguna } from './types';
import Navbar from './components/Navbar';
import HomeView from './views/HomeView';
import AbsensiView from './views/AbsensiView';
import NilaiView from './views/NilaiView';
import ProfilView from './views/ProfilView';
import Modals from './components/Modals';
import LoginView from './views/LoginView';
import AdminView from './views/AdminView';
import RekapView from './views/RekapView';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('sigup_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'dark';
  });

  const [currentUser, setCurrentUser] = useState<Pengguna | null>(() => {
    const saved = sessionStorage.getItem('sigup_user');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (_) {
        return null;
      }
    }
    return null;
  });

  const [currentTab, setCurrentTab] = useState<string>('beranda');
  const [classes, setClasses] = useState<Kelas[]>([]);
  const [loadingClasses, setLoadingClasses] = useState<boolean>(true);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);

  // Modal displays
  const [showAddKelas, setShowAddKelas] = useState<boolean>(false);
  const [showAddSiswa, setShowAddSiswa] = useState<boolean>(false);
  
  // FAB overlay menu state
  const [showFabMenu, setShowFabMenu] = useState<boolean>(false);

  const fetchClasses = async () => {
    setLoadingClasses(true);
    try {
      const res = await fetch('/api/kelas');
      if (res.ok) {
        const data = await res.json();
        setClasses(data);
        if (data.length > 0 && !selectedClassId) {
          setSelectedClassId(data[0].id);
        }
      }
    } catch (err) {
      console.error('Error fetching classes:', err);
    } finally {
      setLoadingClasses(false);
    }
  };

  useEffect(() => {
    fetchClasses();
  }, []);

  const handleNavigateToTab = (tab: string, classId?: number) => {
    setCurrentTab(tab);
    if (classId) {
      setSelectedClassId(classId);
    }
  };

  const getHeaderTitle = () => {
    switch (currentTab) {
      case 'beranda':
        return 'Beranda';
      case 'absensi':
        return 'Absensi Kehadiran';
      case 'nilai':
        return 'Rekap Nilai & KKM';
      case 'rekap':
        return 'Rekapitulasi Data Sekolah';
      case 'profil':
        return 'Profil Pengajar';
      case 'admin':
        return 'Panel Admin';
      default:
        return 'SiGup';
    }
  };

  const getHeaderSub = () => {
    switch (currentTab) {
      case 'beranda':
        return 'Selamat bertugas kembali, Guru!';
      case 'absensi':
        return 'Memantau presensi harian kelas bimbingan';
      case 'nilai':
        return 'Penilaian tuntas dengan pengaturan KKM mandiri oleh pengajar';
      case 'rekap':
        return 'Unduh berkas Excel laporan & cetak kelulusan semester';
      case 'profil':
        return 'Statistik rekapitulasi database sekolah';
      case 'admin':
        return 'Pengelolaan akun pengguna dan server sekolah';
      default:
        return '';
    }
  };

  if (!currentUser) {
    return (
      <LoginView
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          sessionStorage.setItem('sigup_user', JSON.stringify(user));
        }}
      />
    );
  }

  return (
    <div className={`min-h-screen ${theme === 'light' ? 'theme-light' : 'theme-dark'} bg-[#0b0e14] text-slate-200 font-sans pb-28 antialiased selection:bg-blue-600/20 selection:text-blue-400`}>
      
      {/* Top Header Card */}
      <header className="bg-[#0f1219] border-b border-slate-800 sticky top-0 z-40 px-5 py-4 shadow-lg flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-xl flex items-center justify-center font-bold shadow-md">
            <GraduationCap className="w-5.5 h-5.5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-slate-100 leading-none uppercase tracking-tight">{getHeaderTitle()}</h1>
            <p className="text-[10px] sm:text-xs font-semibold text-slate-500 mt-0.5">{getHeaderSub()}</p>
          </div>
        </div>

        {/* User Identity and Theme / Logout */}
        <div className="flex items-center space-x-2 sm:space-x-3">
          <div className="hidden md:flex flex-col text-right pr-1">
            <span className="text-xs font-bold text-slate-200 leading-none">{currentUser.nama}</span>
            <span className="text-[9px] font-mono font-bold text-blue-400 uppercase tracking-widest leading-none mt-1">{currentUser.role}</span>
          </div>

          {/* Theme Toggle Button with Symbol */}
          <button
            onClick={() => {
              const newTheme = theme === 'dark' ? 'light' : 'dark';
              setTheme(newTheme);
              localStorage.setItem('sigup_theme', newTheme);
            }}
            className="p-2 bg-[#161b22] hover:bg-slate-800 text-slate-400 hover:text-slate-100 border border-slate-800 rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 shadow-sm"
            title={theme === 'dark' ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : (
              <Moon className="w-4 h-4 text-blue-400" />
            )}
          </button>

          <button
            onClick={() => {
              setCurrentUser(null);
              sessionStorage.removeItem('sigup_user');
              setCurrentTab('beranda');
            }}
            id="header-logout-btn"
            className="p-2 hover:bg-rose-950/40 text-slate-500 hover:text-rose-400 border border-slate-800 rounded-xl transition cursor-pointer flex items-center justify-center gap-1 text-2xs font-bold font-mono"
            title="Keluar Sesi"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">LOGOUT</span>
          </button>
        </div>
      </header>

      {/* Main Container Stage */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {currentTab === 'beranda' && (
          <HomeView
            currentUser={currentUser!}
            classes={classes}
            loadingClasses={loadingClasses}
            onRefreshClasses={fetchClasses}
            onNavigateToTab={handleNavigateToTab}
            onOpenAddKelasModal={() => { setShowAddKelas(true); setShowFabMenu(false); }}
            onOpenAddSiswaModal={() => { setShowAddSiswa(true); setShowFabMenu(false); }}
          />
        )}

        {currentTab === 'absensi' && (
          <AbsensiView
            classes={classes}
            loadingClasses={loadingClasses}
            selectedClassId={selectedClassId}
            onClassChange={setSelectedClassId}
          />
        )}

        {currentTab === 'nilai' && (
          <NilaiView
            classes={classes}
            loadingClasses={loadingClasses}
            selectedClassId={selectedClassId}
            onClassChange={setSelectedClassId}
          />
        )}

        {currentTab === 'profil' && (
          <ProfilView
            currentUser={currentUser}
            classes={classes}
            onRefreshClasses={fetchClasses}
            onNavigateToTab={handleNavigateToTab}
            loadingClasses={loadingClasses}
            selectedClassId={selectedClassId}
            onClassChange={setSelectedClassId}
          />
        )}

        {currentTab === 'rekap' && (
          <RekapView
            classes={classes}
            loadingClasses={loadingClasses}
            selectedClassId={selectedClassId}
            onClassChange={setSelectedClassId}
          />
        )}

        {currentTab === 'admin' && (
          <AdminView
            classes={classes}
            onRefreshClasses={fetchClasses}
            currentUser={currentUser}
            onNavigateToTab={handleNavigateToTab}
          />
        )}

      </main>

      {/* Blue Floating Action Button (+) */}
      {currentUser.role === 'admin' && (
        <div className="fixed bottom-24 right-5 sm:right-8 z-40 flex flex-col items-center space-y-3">
          {/* FAB Overlay menu with transition */}
          {showFabMenu && (
            <div className="bg-[#161b22] rounded-2xl border border-slate-800 p-2.5 shadow-2xl flex flex-col space-y-1.5 animate-in slide-in-from-bottom-6 fade-in duration-200 text-xs font-bold leading-none select-none">
              <button
                onClick={() => {
                  setShowAddKelas(true);
                  setShowFabMenu(false);
                }}
                className="flex items-center space-x-2 text-slate-300 hover:text-blue-400 hover:bg-[#1a212d] transition-all p-2 rounded-xl"
              >
                <div className="bg-blue-900/40 text-blue-400 border border-blue-500/30 p-1 rounded-lg shrink-0">
                  <Plus className="w-3.5 h-3.5 stroke-[2.5px]" />
                </div>
                <span className="pr-1 text-[11px]">Tambah Kelas Baru</span>
              </button>
              
              <button
                onClick={() => {
                  setShowAddSiswa(true);
                  setShowFabMenu(false);
                }}
                disabled={classes.length === 0}
                className="flex items-center space-x-2 text-slate-300 hover:text-blue-400 hover:bg-[#1a212d] transition-all p-2 rounded-xl disabled:opacity-50"
              >
                <div className="bg-indigo-900/40 text-indigo-400 border border-indigo-500/30 p-1 rounded-lg shrink-0">
                  <Plus className="w-3.5 h-3.5 stroke-[2.5px]" />
                </div>
                <span className="pr-1 text-[11px]">Tambah Siswa Baru</span>
              </button>
            </div>
          )}

          {/* Master click button */}
          <button
            onClick={() => setShowFabMenu(!showFabMenu)}
            id="fab-master-btn"
            className={`w-14 h-14 rounded-full flex items-center justify-center text-white font-bold transition-all duration-300 shadow-2xl border-4 border-slate-900 ring-4 ring-blue-600/20 ${
              showFabMenu 
                ? 'bg-rose-600 rotate-45 transform scale-105' 
                : 'bg-blue-600 hover:bg-blue-500 hover:scale-105'
            }`}
            title="Tambah Data Guru"
          >
            {showFabMenu ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6 stroke-[2.5px]" />}
          </button>
        </div>
      )}

      {/* Fast modular modals injection */}
      <Modals
        classes={classes}
        showAddKelas={showAddKelas}
        showAddSiswa={showAddSiswa}
        onClose={() => {
          setShowAddKelas(false);
          setShowAddSiswa(false);
        }}
        onSuccessAddKelas={() => {
          setShowAddKelas(false);
          fetchClasses();
        }}
        onSuccessAddSiswa={() => {
          setShowAddSiswa(false);
          fetchClasses();
        }}
      />

      {/* Global Bot navigational bar */}
      <Navbar currentTab={currentTab} setTab={setCurrentTab} isAdmin={currentUser.role === 'admin'} />

    </div>
  );
}
