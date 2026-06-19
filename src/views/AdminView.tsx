import React, { useState, useEffect } from 'react';
import { 
  Users, Key, Plus, Trash2, Shield, Settings, Database, 
  RotateCcw, CheckCircle2, ShieldAlert, Edit, Save, X, 
  GraduationCap, Layers, Search, UserCheck, Upload, Download, Info, Calendar
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Kelas, Siswa, Pengguna, Jadwal } from '../types';

interface AdminViewProps {
  classes: Kelas[];
  onRefreshClasses: () => Promise<void>;
  currentUser: Pengguna;
  onNavigateToTab: (tab: string, classId?: number) => void;
}

interface AdminUser {
  id: number;
  username: string;
  nama: string;
  role: 'admin' | 'guru';
}

export default function AdminView({ classes, onRefreshClasses, currentUser, onNavigateToTab }: AdminViewProps) {
  const [adminTab, setAdminTab] = useState<'users' | 'catalog' | 'jadwal' | 'system'>('users');
  const [schedViewMode, setSchedViewMode] = useState<'grid' | 'flat'>('grid');
  const [schedSearchQuery, setSchedSearchQuery] = useState('');
  
  // Spreadsheet / Bulk Upload State
  const [selectedClassForImport, setSelectedClassForImport] = useState<string>('');
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreview, setCsvPreview] = useState<Array<{ nis: string; nama: string; jenis_kelamin: string }>>([]);
  const [parsedSiswaList, setParsedSiswaList] = useState<Array<{ nis: string; nama: string; jenis_kelamin: string }>>([]);
  const [importStatus, setImportStatus] = useState<{ type: 'success' | 'error' | ''; message: string }>({ type: '', message: '' });

  // Parse Excel / CSV client-side to preview and validate
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFile(file);
    setImportStatus({ type: '', message: '' });

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const ab = event.target?.result as ArrayBuffer;
        const workbook = XLSX.read(new Uint8Array(ab), { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        
        // Convert sheet to 2D array
        const rawRows = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1 });
        if (rawRows.length < 2) {
          setImportStatus({
            type: 'error',
            message: 'Spreadsheet tidak boleh kosong dan harus memiliki header kolom di baris pertama.'
          });
          return;
        }

        // Find header row or look for standard headers
        const headerRow = rawRows[0].map((h: any) => String(h || '').trim().toLowerCase());
        const nisIdx = headerRow.findIndex((h: string) => h.includes('nis') || h.includes('nomor induk') || h.includes('id'));
        const namaIdx = headerRow.findIndex((h: string) => h.includes('nama') || h.includes('name'));
        const jkIdx = headerRow.findIndex((h: string) => h.includes('jenis') || h.includes('kelamin') || h.includes('jk') || h.includes('gender'));

        if (nisIdx === -1 || namaIdx === -1) {
          setImportStatus({
            type: 'error',
            message: 'Kolom spreadsheet tidak valid. Harus memiliki header kolom "NIS" dan "Nama".'
          });
          return;
        }

        const previewList: typeof csvPreview = [];
        for (let i = 1; i < rawRows.length; i++) {
          const row = rawRows[i];
          if (!row || row.length === 0) continue;
          
          const nis = String(row[nisIdx] || '').trim();
          const nama = String(row[namaIdx] || '').trim();
          let jk = String(row[jkIdx] || 'L').trim();
          
          if (!nis || !nama) continue;
          
          jk = jk.toUpperCase().startsWith('P') || jk.toLowerCase().includes('perempuan') ? 'P' : 'L';
          previewList.push({ nis, nama, jenis_kelamin: jk });
        }

        if (previewList.length === 0) {
          setImportStatus({
            type: 'error',
            message: 'Tidak ada data siswa valid di baris berikutnya.'
          });
        } else {
          setParsedSiswaList(previewList);
          setCsvPreview(previewList.slice(0, 5)); // show first 5 preview rows
        }
      } catch (err: any) {
        setImportStatus({
          type: 'error',
          message: `Gagal membaca file spreadsheet: ${err.message}`
        });
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleUploadCSV = async () => {
    if (!csvFile || parsedSiswaList.length === 0) {
      setImportStatus({ type: 'error', message: 'Silakan pilih file spreadsheet .xlsx/.xls/.csv yang valid terlebih dahulu.' });
      return;
    }
    if (!selectedClassForImport) {
      setImportStatus({ type: 'error', message: 'Silakan pilih kelas penerima terlebih dahulu.' });
      return;
    }

    try {
      const response = await fetch(`/api/import-siswa/${selectedClassForImport}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siswa: parsedSiswaList }),
      });

      const resData = await response.json();
      if (response.ok) {
        setImportStatus({ type: 'success', message: resData.message || 'Daftar unggah siswa dari spreadsheet sukses diimpor!' });
        setCsvFile(null);
        setCsvPreview([]);
        setParsedSiswaList([]);
        // clear input
        const fileInput = document.getElementById('admin-csv-file-input') as HTMLInputElement;
        if (fileInput) fileInput.value = '';
        
        // refresh catalog and stats
        fetchAllStudents();
        fetchSystemSummary();
        onRefreshClasses();
      } else {
        setImportStatus({ type: 'error', message: resData.error || 'Gagal memproses file spreadsheet.' });
      }
    } catch (error: any) {
      setImportStatus({ type: 'error', message: `Kesalahan: ${error.message}` });
    }
  };

  const downloadSampleCSV = () => {
    try {
      const data = [
        { "NIS": "24001", "Nama": "Andi Hermawan", "Jenis_Kelamin": "L" },
        { "NIS": "24002", "Nama": "Bella Safira", "Jenis_Kelamin": "P" },
        { "NIS": "24003", "Nama": "Candra Wijaya", "Jenis_Kelamin": "L" },
        { "NIS": "24004", "Nama": "Dewi Lestari", "Jenis_Kelamin": "P" }
      ];
      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Format Siswa");
      
      const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "format_siswa_sigup.xlsx";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error generating Excel template:', err);
    }
  };

  const exportStudentsToExcel = () => {
    try {
      if (filteredSiswa.length === 0) {
        alert('Tidak ada data siswa untuk diekspor.');
        return;
      }
      
      const exportData = filteredSiswa.map(s => {
        const cl = classes.find(c => c.id === s.kelas_id);
        return {
          "NIS": s.nis,
          "Nama Siswa": s.nama,
          "Jenis Kelamin": s.jenis_kelamin === 'L' ? 'L (Laki-laki)' : 'P (Perempuan)',
          "Kelas": cl ? cl.nama_kelas : 'Tanpa Kelas',
          "Sekolah": cl ? cl.sekolah : 'SMK Ibu'
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(exportData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Daftar Siswa");
      
      // Auto-fit column widths
      const maxLens = Object.keys(exportData[0] || {}).map(key => {
        return Math.max(
          key.length,
          ...exportData.map(row => String((row as any)[key] || '').length)
        );
      });
      worksheet['!cols'] = maxLens.map(len => ({ wch: len + 3 }));

      const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      
      const link = document.createElement("a");
      link.href = url;
      
      let filename = "daftar_siswa_sigup_all.xlsx";
      if (selectedClassFilter) {
        const targetClassObj = classes.find(c => String(c.id) === String(selectedClassFilter));
        if (targetClassObj) {
          filename = `daftar_siswa_${targetClassObj.nama_kelas.replace(/\s+/g, '_').toLowerCase()}.xlsx`;
        }
      }
      
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Gagal mengekspor data: ${err.message}`);
    }
  };

  // User accounts list state
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSuccessMsg, setUserSuccessMsg] = useState('');
  const [userErrorMsg, setUserErrorMsg] = useState('');

  // User form state (Add / Edit)
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState(''); // can be left empty in edit
  const [formNama, setFormNama] = useState('');
  const [formRole, setFormRole] = useState<'admin' | 'guru'>('guru');
  const [showAddForm, setShowAddForm] = useState(false);

  // System stats
  const [stats, setStats] = useState<{
    classes: number;
    students: number;
    grades: number;
    attendance: number;
    users: number;
  } | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [systemAlert, setSystemAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Search & Filter students list
  const [catalogSiswa, setCatalogSiswa] = useState<Siswa[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('');

  // Schedule management states
  const [schedules, setSchedules] = useState<Jadwal[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [scheduleAlert, setScheduleAlert] = useState<{ type: 'success' | 'error' | ''; message: string }>({ type: '', message: '' });
  
  // Schedule edit states
  const [editingScheduleId, setEditingScheduleId] = useState<number | null>(null);
  const [scheduleDeleteConfirmId, setScheduleDeleteConfirmId] = useState<number | null>(null);

  // New schedule form state
  const [newSchedClassId, setNewSchedClassId] = useState('');
  const [newSchedGuruId, setNewSchedGuruId] = useState('');
  const [newSchedMatpel, setNewSchedMatpel] = useState('');
  const [newSchedHari, setNewSchedHari] = useState('Senin');
  const [newSchedMulai, setNewSchedMulai] = useState('07:30');
  const [newSchedSelesai, setNewSchedSelesai] = useState('09:00');

  const fetchSchedules = async () => {
    setLoadingSchedules(true);
    try {
      const res = await fetch('/api/jadwal');
      if (res.ok) {
        const data = await res.json();
        setSchedules(data);
      }
    } catch (e) {
      console.error('Error fetching schedules:', e);
    } finally {
      setLoadingSchedules(false);
    }
  };

  const handleEditScheduleClick = (s: Jadwal) => {
    setEditingScheduleId(s.id);
    setNewSchedClassId(String(s.kelas_id));
    setNewSchedGuruId(String(s.guru_id));
    setNewSchedMatpel(s.mata_pelajaran);
    setNewSchedHari(s.hari);
    setNewSchedMulai(s.waktu_mulai);
    setNewSchedSelesai(s.waktu_selesai);
    setScheduleAlert({ type: '', message: '' });
  };

  const resetScheduleForm = () => {
    setEditingScheduleId(null);
    setNewSchedMatpel('');
    setNewSchedHari('Senin');
    setNewSchedMulai('07:30');
    setNewSchedSelesai('09:00');
    setScheduleAlert({ type: '', message: '' });
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setScheduleAlert({ type: '', message: '' });

    if (!newSchedClassId || !newSchedGuruId || !newSchedMatpel.trim() || !newSchedHari || !newSchedMulai || !newSchedSelesai) {
      setScheduleAlert({ type: 'error', message: 'Semua kolom jadwal wajib diisi.' });
      return;
    }

    try {
      const isEdit = editingScheduleId !== null;
      const url = isEdit ? `/api/jadwal/${editingScheduleId}` : '/api/jadwal';
      const method = isEdit ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kelas_id: parseInt(newSchedClassId),
          guru_id: parseInt(newSchedGuruId),
          mata_pelajaran: newSchedMatpel.trim(),
          hari: newSchedHari,
          waktu_mulai: newSchedMulai,
          waktu_selesai: newSchedSelesai
        })
      });

      const resData = await response.json();
      if (response.ok) {
        setScheduleAlert({ 
          type: 'success', 
          message: isEdit ? 'Jadwal pelajaran berhasil diperbarui!' : 'Jadwal guru berhasil dipetakan ke kelas ini!' 
        });
        resetScheduleForm();
        fetchSchedules();
      } else {
        setScheduleAlert({ type: 'error', message: resData.error || 'Gagal menyimpan jadwal' });
      }
    } catch (err: any) {
      setScheduleAlert({ type: 'error', message: `Kesalahan: ${err.message}` });
    }
  };

  const handleDeleteSchedule = async (id: number) => {
    setScheduleAlert({ type: '', message: '' });
    try {
      const response = await fetch(`/api/jadwal/${id}`, { method: 'DELETE' });
      const resData = await response.json();
      if (response.ok) {
        setScheduleAlert({ type: 'success', message: 'Jadwal berhasil dihapus.' });
        fetchSchedules();
        setScheduleDeleteConfirmId(null);
      } else {
        setScheduleAlert({ type: 'error', message: resData.error || 'Gagal menghapus jadwal' });
      }
    } catch (err: any) {
      setScheduleAlert({ type: 'error', message: `Kesalahan: ${err.message}` });
    }
  };

  // Fetch administrator summary and accounts
  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await fetch('/api/admin/users', {
        headers: {
          'Authorization': `Bearer ${currentUser.token || ''}`,
          'X-User-Id': String(currentUser.id),
          'X-User-Role': currentUser.role
        }
      });
      if (res.ok) {
        const data = await res.json();
        setUsers(data);
        const firstGuru = data.find((u: any) => u.role === 'guru');
        if (firstGuru && !newSchedGuruId) {
          setNewSchedGuruId(String(firstGuru.id));
        }
      }
    } catch (e) {
      console.error('Error fetching users:', e);
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchSystemSummary = async () => {
    setLoadingStats(true);
    try {
      const res = await fetch('/api/admin/summary', {
        headers: {
          'Authorization': `Bearer ${currentUser.token || ''}`,
          'X-User-Id': String(currentUser.id),
          'X-User-Role': currentUser.role
        }
      });
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (e) {
      console.error('Error fetching summary:', e);
    } finally {
      setLoadingStats(false);
    }
  };

  const fetchAllStudents = async () => {
    setLoadingCatalog(true);
    try {
      const res = await fetch('/api/siswa-all');
      if (res.ok) {
        const sList = await res.json();
        setCatalogSiswa(sList);
      }
    } catch (e) {
      console.error('Error listing all students:', e);
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchSystemSummary();
    fetchSchedules();
    if (classes.length > 0) {
      fetchAllStudents();
      if (!newSchedClassId) {
        setNewSchedClassId(String(classes[0].id));
      }
    }
  }, [classes]);

  // Handle user submit (Create & Update)
  const handleUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserErrorMsg('');
    setUserSuccessMsg('');

    if (!formUsername.trim() || !formNama.trim()) {
      setUserErrorMsg('Username dan Nama lengkap wajib diisi');
      return;
    }

    if (!editingUserId && !formPassword.trim()) {
      setUserErrorMsg('Password wajib diisi untuk akun baru');
      return;
    }

    try {
      const isEdit = editingUserId !== null;
      const url = isEdit ? `/api/admin/users/${editingUserId}` : '/api/admin/users';
      const method = isEdit ? 'PUT' : 'POST';
      
      const payload = {
        username: formUsername.trim(),
        nama: formNama.trim(),
        role: formRole,
        password: formPassword.trim() || undefined
      };

      const res = await fetch(url, {
        method,
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${currentUser.token || ''}`,
          'X-User-Id': String(currentUser.id),
          'X-User-Role': currentUser.role
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Terjadi kesalahan');
      }

      setUserSuccessMsg(isEdit ? 'Akun pengguna berhasil diperbarui!' : 'Akun pengguna baru berhasil dibuat!');
      
      // Reset forms
      resetUserForm();
      fetchUsers();
      fetchSystemSummary();
    } catch (err: any) {
      setUserErrorMsg(err.message || 'Gagal memproses permintaan');
    }
  };

  const resetUserForm = () => {
    setEditingUserId(null);
    setFormUsername('');
    setFormPassword('');
    setFormNama('');
    setFormRole('guru');
    setShowAddForm(false);
  };

  const handleEditClick = (u: AdminUser) => {
    setEditingUserId(u.id);
    setFormUsername(u.username);
    setFormNama(u.nama);
    setFormRole(u.role);
    setFormPassword(''); // leave blank by default
    setShowAddForm(true);
    setUserErrorMsg('');
    setUserSuccessMsg('');
  };

  const handleDeleteUser = async (id: number) => {
    if (!window.confirm('Apakah Anda yakin ingin menghapus akun pengguna ini?')) return;
    setUserErrorMsg('');
    setUserSuccessMsg('');

    try {
      const res = await fetch(`/api/admin/users/${id}`, { 
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${currentUser.token || ''}`,
          'X-User-Id': String(currentUser.id),
          'X-User-Role': currentUser.role
        }
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus');
      }
      setUserSuccessMsg('Akun pengguna berhasil dihapus');
      fetchUsers();
      fetchSystemSummary();
    } catch (err: any) {
      setUserErrorMsg(err.message);
    }
  };

  // Delete student directly
  const handleDeleteStudent = async (nis: string) => {
    if (!window.confirm(`Hapus siswa dengan NIS ${nis}? Seluruh data absensi dan nilai siswa ini juga akan terhapus secara permanen.`)) return;
    try {
      const res = await fetch(`/api/siswa/${nis}`, { method: 'DELETE' });
      if (res.ok) {
        setCatalogSiswa(prev => prev.filter(s => s.nis !== nis));
        fetchSystemSummary();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Delete class directly
  const handleDeleteClass = async (id: number, nama: string) => {
    if (!window.confirm(`PERINGATAN: Menghapus kelas "${nama}" akan melenyapkan SELURUH data siswa, absensi, dan nilai di kelas tersebut. Lanjutkan?`)) return;
    try {
      const res = await fetch(`/api/kelas/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await onRefreshClasses();
        fetchSystemSummary();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Database Wipe Utility
  const handleResetDatabase = async () => {
    const confirmation = window.prompt(
      'PERINGATAN BERDAYA TINGGI!\n\nSeluruh konfigurasi Kategori Kelas, Siswa, Presensi Siswa, dan Histori Penilaian akan DIHAPUS & RE-SEEDING ULANG dari basis data awal.\n\nKetik kata kunci "RESTART" untuk menyetujui reset:'
    );
    
    if (confirmation !== 'RESTART') {
      alert('Reset dibatalkan. Kata kunci tidak cocok.');
      return;
    }

    setSystemAlert(null);
    try {
      const res = await fetch('/api/admin/reset-db', { 
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${currentUser.token || ''}`,
          'X-User-Id': String(currentUser.id),
          'X-User-Role': currentUser.role
        }
      });
      const data = await res.json();
      if (res.ok) {
        setSystemAlert({ type: 'success', message: data.message });
        await onRefreshClasses();
        resetUserForm();
        fetchUsers();
        fetchSystemSummary();
      } else {
        throw new Error(data.error || 'Reset gagal');
      }
    } catch (err: any) {
      setSystemAlert({ type: 'error', message: err.message || 'Koneksi error' });
    }
  };

  // Filtering list computations
  const filteredSiswa = catalogSiswa.filter(s => {
    const sQuery = searchQuery.toLowerCase();
    const matchSearch = s.nama.toLowerCase().includes(sQuery) || s.nis.includes(sQuery);
    const matchClass = selectedClassFilter === '' || s.kelas_id === Number(selectedClassFilter);
    return matchSearch && matchClass;
  });

  return (
    <div className="space-y-6">
      
      {/* Top Welcome Card */}
      <div className="bg-[#161b22] px-6 py-5 rounded-3xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h4 className="text-lg font-bold text-slate-100">Super Panel Administrasi (Owner)</h4>
            <span className="bg-emerald-950/40 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold px-2 py-0.5 rounded-full font-mono uppercase">
              Root Active
            </span>
          </div>
          <p className="text-xs text-slate-400 font-medium">
            Halo <strong className="text-slate-200">{currentUser.nama}</strong>, Anda memiliki izin penuh untuk mengelola pengguna, menghapus entitas sekolah, serta mengontrol status database.
          </p>
        </div>

        {/* Database Icon Pill */}
        <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 p-2 rounded-2xl">
          <Shield className="w-5 h-5 text-indigo-400 shrink-0" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">Owner Dashboard</span>
        </div>
      </div>

      {/* Admin Mode Navigaion Menu */}
      <div className="flex bg-[#161b22] p-1.5 rounded-2xl border border-slate-800 gap-2 overflow-x-auto">
        <button
          onClick={() => setAdminTab('users')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
            adminTab === 'users' 
              ? 'bg-[#0f1219] text-blue-400 border border-blue-500/20 shadow-md' 
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Manajemen Pengguna ({users.length})</span>
        </button>

        <button
          onClick={() => setAdminTab('catalog')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
            adminTab === 'catalog' 
              ? 'bg-[#0f1219] text-blue-400 border border-blue-500/20 shadow-md' 
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Katalog Sekolah &amp; Siswa</span>
        </button>

        <button
          onClick={() => setAdminTab('jadwal')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
            adminTab === 'jadwal' 
              ? 'bg-[#0f1219] text-blue-400 border border-blue-500/20 shadow-md' 
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Setup Jadwal Mengajar</span>
        </button>

        <button
          onClick={() => setAdminTab('system')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
            adminTab === 'system' 
              ? 'bg-[#0f1219] text-blue-400 border border-blue-500/20 shadow-md' 
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>Utilitas Sistem &amp; Reset</span>
        </button>
      </div>

      {/* Tab CONTENT 1: User Logins Management */}
      {adminTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* User list */}
          <div className="lg:col-span-7 bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <h5 className="font-bold text-slate-200 text-sm">Akun Pengguna Terdaftar</h5>
                <p className="text-3xs text-slate-500 font-bold uppercase tracking-wider font-mono">Daftar Akun Server</p>
              </div>
              
              {!showAddForm && (
                <button
                  onClick={() => { resetUserForm(); setShowAddForm(true); }}
                  className="bg-blue-600/20 text-blue-400 border border-blue-500/20 hover:bg-blue-600/30 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Guru/Admin</span>
                </button>
              )}
            </div>

            {loadingUsers ? (
              <div className="py-12 text-center text-slate-500 text-xs">Mengambil list user...</div>
            ) : users.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-xs">Belum ada akun guru terdaftar.</div>
            ) : (
              <div className="space-y-2.5">
                {users.map(u => (
                  <div 
                    key={u.id}
                    className="p-4 bg-[#0f1219] border border-slate-800 rounded-2xl flex items-center justify-between hover:border-slate-700 transition"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-200 text-sm">{u.nama}</span>
                        <span className={`text-[9px] px-2 py-0.5 font-bold uppercase tracking-wider rounded font-mono border ${
                          u.role === 'admin' 
                            ? 'bg-emerald-950/40 text-emerald-400 border-emerald-500/10' 
                            : 'bg-indigo-950/40 text-indigo-400 border-indigo-500/10'
                        }`}>
                          {u.role}
                        </span>
                      </div>
                      <p className="text-2xs text-slate-500 font-mono">
                        Username: <strong className="text-slate-400">{u.username}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleEditClick(u)}
                        className="p-2 hover:bg-slate-800/80 text-slate-400 hover:text-slate-250 rounded-xl transition cursor-pointer"
                        title="Edit Profil/Password"
                      >
                        <Edit className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => handleDeleteUser(u.id)}
                        disabled={u.username === 'admin' || u.id === currentUser.id}
                        className="p-2 hover:bg-rose-950/40 text-slate-500 hover:text-rose-400 rounded-xl transition cursor-pointer disabled:opacity-20"
                        title="Hapus Pengguna"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* User Form Box */}
          <div className="lg:col-span-5">
            {showAddForm ? (
              <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl animate-in zoom-in-95 duration-150">
                <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                  <span className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
                    {editingUserId ? <Edit className="w-4 h-4 text-blue-400" /> : <Plus className="w-4 h-4 text-blue-400" />}
                    <span>{editingUserId ? 'Edit Akun Pengguna' : 'Buat Akun Pengguna'}</span>
                  </span>
                  <button
                    onClick={resetUserForm}
                    className="p-1 hover:bg-slate-800 rounded-full text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleUserSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-2xs font-extrabold uppercase text-slate-500 tracking-wider">Nama Lengkap</label>
                    <input
                      type="text"
                      className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-xs focus:outline-none focus:border-blue-500 font-semibold text-slate-200"
                      placeholder="Masukkan nama lengkap..."
                      value={formNama}
                      onChange={(e) => setFormNama(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-2xs font-extrabold uppercase text-slate-500 tracking-wider">Username login</label>
                    <input
                      type="text"
                      className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-xs focus:outline-none focus:border-blue-500 font-semibold text-slate-200"
                      placeholder="Masukkan username unik..."
                      value={formUsername}
                      onChange={(e) => setFormUsername(e.target.value)}
                      disabled={editingUserId !== null && formUsername === 'admin'} // lock core admin rename
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-2xs font-extrabold uppercase text-slate-500 tracking-wider">
                      Password {editingUserId && '(Kosongkan jika tidak diganti)'}
                    </label>
                    <input
                      type="password"
                      className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-xs focus:outline-none focus:border-blue-500 font-semibold text-slate-200"
                      placeholder={editingUserId ? "Biarkan kosong..." : "Masukkan password baru..."}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-2xs font-extrabold uppercase text-slate-500 tracking-wider">Role Kewenangan</label>
                    <select
                      className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-xs focus:outline-none focus:border-blue-500 font-semibold text-slate-350"
                      value={formRole}
                      onChange={(e) => setFormRole(e.target.value as any)}
                      disabled={editingUserId !== null && formUsername === 'admin'} // lock core admin role change
                    >
                      <option value="guru">Guru (Hanya Kelas Bimbingan &amp; Nilai)</option>
                      <option value="admin">Administrator (Akses Penuh Kelola Akun &amp; DB)</option>
                    </select>
                  </div>

                  {userErrorMsg && (
                    <div className="p-3 bg-rose-950/20 border border-rose-500/25 rounded-xl text-rose-455 text-xs flex gap-2">
                      <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{userErrorMsg}</span>
                    </div>
                  )}

                  {userSuccessMsg && (
                    <div className="p-3 bg-emerald-950/30 border border-emerald-500/20 rounded-xl text-emerald-400 text-xs flex gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{userSuccessMsg}</span>
                    </div>
                  )}

                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={resetUserForm}
                      className="flex-1 py-2.5 text-center border border-slate-800 rounded-xl text-xs font-bold text-slate-400 hover:bg-slate-850/40 transition cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold shadow-md hover:bg-blue-500 transition cursor-pointer"
                    >
                      {editingUserId ? 'Simpan Perubahan' : 'Simpan User'}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="bg-slate-900/60 p-8 rounded-3xl border border-slate-800 border-dashed text-center text-slate-500 text-xs space-y-2">
                <Settings className="w-8 h-8 text-slate-600 mx-auto animate-spin" style={{ animationDuration: '6s' }} />
                <p>Pilih atau edit salah satu akun user guru di samping, atau tambahkan akun pengajar baru ke server.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab CONTENT 2: Catalogue Management */}
      {adminTab === 'catalog' && (
        <div className="space-y-6">

          {/* Spreadsheet Upload Section */}
          <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-5 shadow-2xl relative overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h4 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Upload className="w-5 h-5 text-blue-400" />
                  <span>Unggah Daftar Siswa (Spreadsheet Excel / CSV)</span>
                </h4>
                <p className="text-slate-400 text-xs mt-0.5">Tambah hingga puluhan siswa sekaligus ke kelas tertentu lewat file .xlsx, .xls, atau .csv.</p>
              </div>
              <button 
                onClick={downloadSampleCSV}
                className="flex items-center space-x-1.5 text-xs text-blue-400 bg-blue-900/30 border border-blue-500/30 px-3 py-2 rounded-xl hover:bg-blue-900/50 font-bold transition cursor-pointer self-start sm:self-auto shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Format Excel (.xlsx)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Select target class */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 block">1. Pilih Kelas Target</label>
                <select
                  value={selectedClassForImport}
                  onChange={(e) => setSelectedClassForImport(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-slate-300 text-xs focus:outline-none focus:border-blue-500 font-medium"
                >
                  <option value="">-- Pilih Kelas Target --</option>
                  {classes.map((k) => (
                    <option key={k.id} value={k.id} className="bg-[#0f1219] text-slate-300">{k.nama_kelas}</option>
                  ))}
                </select>
              </div>

              {/* Upload file button replacement */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 block">2. Ambil File Spreadsheet (.xlsx, .xls, .csv)</label>
                <div className="relative">
                  <input
                    type="file"
                    id="admin-csv-file-input"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleFileChange}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                  <div className="w-full bg-[#0f1219] border border-slate-800 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs text-[#8fa0ba]">
                    <span className="truncate font-medium max-w-[200px] text-slate-350">
                      {csvFile ? csvFile.name : 'Pilih file excel / csv...'}
                    </span>
                    <Upload className="w-4 h-4 text-slate-500" />
                  </div>
                </div>
              </div>
            </div>

            {/* CSV File Parser Preview */}
            {csvPreview.length > 0 && (
              <div className="bg-[#0f1219] p-4 rounded-2xl border border-slate-800 space-y-2">
                <span className="text-2xs font-bold uppercase tracking-wider text-slate-500">Pratinjau Data (Maks. 5 baris pertama)</span>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-800">
                        <th className="pb-1.5 font-medium">NIS</th>
                        <th className="pb-1.5 font-medium">Nama Siswa</th>
                        <th className="pb-1.5 font-medium text-center font-mono">L/P</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {csvPreview.map((item, idx) => (
                        <tr key={idx} className="text-slate-300">
                          <td className="py-2 font-mono text-slate-400">{item.nis}</td>
                          <td className="py-2 font-semibold text-slate-200">{item.nama}</td>
                          <td className="py-2 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-3xs font-bold leading-none ${
                              item.jenis_kelamin === 'L' ? 'bg-blue-900/40 text-blue-400 border border-blue-500/20' : 'bg-pink-900/40 text-pink-400 border border-pink-500/20'
                            }`} title={item.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'}>
                              {item.jenis_kelamin}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Upload Button action */}
            <button
              onClick={handleUploadCSV}
              disabled={!csvFile || !selectedClassForImport}
              className={`w-full py-3 rounded-xl font-bold flex items-center justify-center space-x-2 shadow-sm transition duration-300 text-xs ${
                csvFile && selectedClassForImport
                  ? 'bg-blue-600 text-white hover:bg-blue-500 cursor-pointer'
                  : 'bg-[#111622] border border-slate-850 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Upload className="w-4 h-4" />
              <span>Unggah Spreadsheet ke Database</span>
            </button>

            {importStatus.message && (
              <div className={`p-4 rounded-xl border text-xs flex items-start space-x-2.5 ${
                importStatus.type === 'success'
                  ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-950/20 border-rose-500/30 text-rose-450'
              }`}>
                <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${
                  importStatus.type === 'success' ? 'text-emerald-500' : 'text-rose-500'
                }`} />
                <span>{importStatus.message}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Class directory catalog list */}
            <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
              <div>
                <h5 className="font-bold text-slate-200 text-sm">Direktori Kelas Aktif</h5>
                <p className="text-3xs text-slate-500 font-bold uppercase tracking-wider font-mono">Penghapusan Kelas Berdaya Tinggi</p>
              </div>

              {classes.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-xs">Belum ada daftar kelas di database.</div>
              ) : (
                <div className="space-y-2">
                  {classes.map(k => (
                    <div 
                      key={k.id}
                      className="p-3 bg-[#0f1219] border border-slate-800 rounded-2xl flex items-center justify-between hover:border-slate-700 transition"
                    >
                      <div className="min-w-0 pr-4">
                        <h6 className="font-bold text-slate-200 text-xs truncate">{k.nama_kelas}</h6>
                        <span className="font-mono text-[9px] text-slate-500 font-bold uppercase tracking-wider">{k.sekolah}</span>
                      </div>

                      <button
                        onClick={() => handleDeleteClass(k.id, k.nama_kelas)}
                        className="p-2 hover:bg-rose-950/40 text-slate-550 hover:text-rose-450 rounded-xl transition cursor-pointer"
                        title="Hapus Kelas & Seluruh Isinya"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Students directory list search */}
            <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <h5 className="font-bold text-slate-200 text-sm">Direktori Siswa Nasional</h5>
                  <p className="text-3xs text-slate-500 font-bold uppercase tracking-wider font-mono">Pencarian &amp; Admin Siswa</p>
                </div>
                <button
                  onClick={exportStudentsToExcel}
                  className="flex items-center space-x-1.5 text-xs text-emerald-400 bg-emerald-990/30 border border-emerald-500/25 px-3 py-2 rounded-xl hover:bg-emerald-900/50 font-bold transition cursor-pointer self-start sm:self-auto shrink-0"
                  title="Ekspor daftar siswa saat ini ke Excel"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Ekspor Excel (.xlsx)</span>
                </button>
              </div>

              {/* Filtering utility tools */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex bg-[#0f1219] border border-slate-800 px-3 py-1.5 rounded-xl gap-2 items-center">
                  <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <input
                    type="text"
                    className="bg-transparent border-none text-xs focus:outline-none w-full text-slate-200 placeholder:text-slate-600"
                    placeholder="Cari NIS / Nama Siswa..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                <select
                  className="bg-[#0f1219] border border-slate-800 px-3 py-1.5 rounded-xl text-xs text-slate-350 focus:outline-none focus:border-blue-500 font-semibold"
                  value={selectedClassFilter}
                  onChange={(e) => setSelectedClassFilter(e.target.value)}
                >
                  <option value="">Semua Kelas</option>
                  {classes.map(k => (
                    <option key={k.id} value={k.id}>{k.nama_kelas}</option>
                  ))}
                </select>
              </div>

              {loadingCatalog ? (
                <div className="py-8 text-center text-slate-500 text-xs">Membaca katalog siswa sekolah...</div>
              ) : filteredSiswa.length === 0 ? (
                <div className="py-8 text-center text-slate-550 text-xs">Siswa tidak ditemukan.</div>
              ) : (
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {filteredSiswa.map(s => {
                    const cl = classes.find(c => c.id === s.kelas_id);
                    return (
                      <div 
                        key={s.nis}
                        className="p-3 bg-[#0f1219] border border-slate-800 rounded-xl flex items-center justify-between hover:border-slate-700 transition"
                      >
                        <div className="min-w-0 pr-3">
                          <div className="flex items-center gap-1.5 font-bold text-xs">
                            <span className="text-slate-250 truncate block max-w-[120px]">{s.nama}</span>
                            <span className={`text-[8px] font-bold px-1.5 py-0.2 rounded shrink-0 ${
                              s.jenis_kelamin === 'L' 
                                ? 'bg-blue-950/40 text-blue-400 border border-blue-500/10' 
                                : 'bg-pink-950/40 text-pink-400 border border-pink-500/10'
                            }`}>
                              {s.jenis_kelamin}
                            </span>
                          </div>
                          <p className="text-[10px] font-mono font-medium text-slate-500">
                            NIS: {s.nis} | <span className="text-indigo-400 font-sans">{cl ? cl.nama_kelas : 'Tanpa Kelas'}</span>
                          </p>
                        </div>

                        <button
                          onClick={() => handleDeleteStudent(s.nis)}
                          className="p-1.5 hover:bg-rose-950/40 text-slate-550 hover:text-rose-450 rounded-lg transition cursor-pointer"
                          title="Hapus Siswa Permanen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {/* Tab CONTENT: Scheduling & Teacher Assignment */}
      {adminTab === 'jadwal' && (
        <div className="space-y-6">
          <div id="form-jadwal" className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 space-y-5 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4">
              <Calendar className="w-16 h-16 text-blue-500/5" />
            </div>
            
            <div className="flex justify-between items-center">
              <div>
                <h4 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-blue-400" />
                  <span>{editingScheduleId !== null ? 'Ubah Sesi Jadwal Pelajaran' : 'Petakan Jadwal Mengajar Guru'}</span>
                </h4>
                <p className="text-slate-400 text-xs mt-0.5">
                  {editingScheduleId !== null 
                    ? 'Modifikasi data mata pelajaran, hari, waktu belajar, dan guru untuk sesi jadwal terpilih.'
                    : 'Petakan mata pelajaran, hari, waktu belajar, dan guru pengajar pada masing-masing kelas SMK Ibu.'}
                </p>
              </div>
              {editingScheduleId !== null && (
                <button
                  type="button"
                  onClick={resetScheduleForm}
                  className="px-3 py-1.5 text-xs font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl transition cursor-pointer flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Batal Edit</span>
                </button>
              )}
            </div>

            <form onSubmit={handleAddSchedule} className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Select target class */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 block">Pilih Kelas</label>
                <select
                  value={newSchedClassId}
                  onChange={(e) => setNewSchedClassId(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-slate-300 text-xs focus:outline-none focus:border-blue-500 font-medium"
                >
                  {classes.map((k) => (
                    <option key={k.id} value={k.id} className="bg-[#0f1219] text-slate-300">{k.nama_kelas}</option>
                  ))}
                </select>
              </div>

              {/* Select Guru */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 block">Guru Pengajar</label>
                <select
                  value={newSchedGuruId}
                  onChange={(e) => setNewSchedGuruId(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-slate-300 text-xs focus:outline-none focus:border-blue-500 font-medium"
                >
                  {users.filter(u => u.role === 'guru').map((g) => (
                    <option key={g.id} value={g.id} className="bg-[#0f1219] text-slate-300">{g.nama} ({g.username})</option>
                  ))}
                  {users.filter(u => u.role === 'guru').length === 0 && (
                    <option value="" disabled>Belum ada user ber-role "guru"</option>
                  )}
                </select>
              </div>

              {/* Mata Pelajaran */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 block">Mata Pelajaran</label>
                <input
                  type="text"
                  placeholder="Misal: Pemrograman Web, Fisika..."
                  value={newSchedMatpel}
                  onChange={(e) => setNewSchedMatpel(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-slate-200 text-xs placeholder:text-slate-600 focus:outline-none focus:border-blue-500 font-medium"
                />
              </div>

              {/* Hari */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 block">Hari</label>
                <select
                  value={newSchedHari}
                  onChange={(e) => setNewSchedHari(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-slate-300 text-xs focus:outline-none focus:border-blue-500 font-medium"
                >
                  {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {/* Waktu Mulai */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 block">Waktu Mulai</label>
                <input
                  type="text"
                  placeholder="Misal: 07:30"
                  value={newSchedMulai}
                  onChange={(e) => setNewSchedMulai(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-slate-200 text-xs placeholder:text-slate-600 focus:outline-none focus:border-blue-500 font-mono font-medium"
                />
              </div>

              {/* Waktu Selesai */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-400 block">Waktu Selesai</label>
                <input
                  type="text"
                  placeholder="Misal: 09:00"
                  value={newSchedSelesai}
                  onChange={(e) => setNewSchedSelesai(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#0f1219] border border-slate-800 rounded-xl text-slate-200 text-xs placeholder:text-slate-600 focus:outline-none focus:border-blue-500 font-mono font-medium"
                />
              </div>

              {/* Submit button */}
              <div className="md:col-span-3 pt-2 flex gap-3">
                {editingScheduleId !== null && (
                  <button
                    type="button"
                    onClick={resetScheduleForm}
                    className="flex-1 py-3 border border-slate-800 hover:bg-slate-850 rounded-xl font-bold text-xs text-slate-300 transition duration-300 cursor-pointer text-center"
                  >
                    Batal Edit
                  </button>
                )}
                <button
                  type="submit"
                  className={`py-3 bg-blue-600 text-white hover:bg-blue-500 rounded-xl font-bold text-xs transition duration-300 flex items-center justify-center space-x-1.5 cursor-pointer shadow-lg active:scale-95 ${editingScheduleId !== null ? 'flex-[2]' : 'w-full'}`}
                >
                  {editingScheduleId !== null ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  <span>{editingScheduleId !== null ? 'Simpan Perubahan Sesi Jadwal' : 'Tambahkan Jadwal Mengajar'}</span>
                </button>
              </div>
            </form>

            {scheduleAlert.message && (
              <div className={`p-4 rounded-xl border text-xs flex items-start space-x-2.5 ${
                scheduleAlert.type === 'success'
                  ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-950/20 border-rose-500/30 text-rose-450'
              }`}>
                <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${
                  scheduleAlert.type === 'success' ? 'text-emerald-500' : 'text-rose-500'
                }`} />
                <span>{scheduleAlert.message}</span>
              </div>
            )}
          </div>

          {/* Schedule directory sections */}
          <div className="space-y-4">
            {/* Header controls with grouping tabs and search */}
            <div className="bg-[#161b22] px-6 py-4.5 rounded-3xl border border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-lg">
              <div>
                <h5 className="font-bold text-slate-200 text-sm flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-400" />
                  <span>Direktori Jadwal Aktif Sekolah</span>
                </h5>
                <p className="text-3xs text-slate-500 font-extrabold uppercase tracking-widest font-mono mt-0.5">
                  Total Terpetakan: {schedules.length} Sesi Belajar
                </p>
              </div>

              {/* Controls */}
              <div className="flex flex-wrap items-center gap-3">
                {/* Search Bar */}
                <div className="relative w-full sm:w-60">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Search className="h-3.5 w-3.5 text-slate-500" />
                  </span>
                  <input
                    type="text"
                    placeholder="Cari matpel, guru, hari..."
                    value={schedSearchQuery}
                    onChange={(e) => setSchedSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-[#0f1219] border border-slate-800 rounded-xl text-slate-300 text-xs focus:outline-none focus:border-blue-500 font-medium placeholder:text-slate-600 transition"
                  />
                  {schedSearchQuery && (
                    <button
                      onClick={() => setSchedSearchQuery('')}
                      className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-500 hover:text-slate-300 text-3xs font-mono font-bold"
                    >
                      CLEAR
                    </button>
                  )}
                </div>

                {/* View Mode Switcher */}
                <div className="bg-[#0f1219] p-1 border border-slate-800 rounded-xl flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSchedViewMode('grid')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      schedViewMode === 'grid'
                        ? 'bg-blue-600/20 text-blue-400 border border-blue-500/10'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Tampilan Per-Kelas
                  </button>
                  <button
                    type="button"
                    onClick={() => setSchedViewMode('flat')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      schedViewMode === 'flat'
                        ? 'bg-blue-600/20 text-blue-400 border border-blue-500/10'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Daftar Semua
                  </button>
                </div>
              </div>
            </div>

            {loadingSchedules ? (
              <div className="bg-[#161b22] p-12 rounded-3xl border border-slate-800 text-center text-slate-500 text-xs font-medium">
                Memuat jadwal mengajar guru...
              </div>
            ) : schedules.length === 0 ? (
              <div className="bg-[#161b22] p-12 border-2 border-dashed border-slate-800/60 rounded-3xl text-center text-slate-500 text-xs font-semibold">
                Belum ada jadwal mengajar yang dikonfigurasikan di sekolah.
              </div>
            ) : schedViewMode === 'grid' ? (
              /* Grouped by Class Grid Mode */
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {classes.map((k) => {
                  const classSchedulesOriginal = schedules.filter(s => s.kelas_id === k.id);
                  const classSchedulesFiltered = classSchedulesOriginal.filter(s => {
                    if (!schedSearchQuery) return true;
                    const q = schedSearchQuery.toLowerCase();
                    return (
                      s.mata_pelajaran.toLowerCase().includes(q) ||
                      s.hari.toLowerCase().includes(q) ||
                      (s.nama_guru && s.nama_guru.toLowerCase().includes(q))
                    );
                  });

                  // If search has input & class doesn't match and has no schedules containing search input, skip class card
                  if (schedSearchQuery && classSchedulesFiltered.length === 0 && !k.nama_kelas.toLowerCase().includes(schedSearchQuery.toLowerCase())) {
                    return null;
                  }

                  const dayOrder: Record<string, number> = {
                    'Senin': 1, 'Selasa': 2, 'Rabu': 3, 'Kamis': 4, 'Jumat': 5, 'Sabtu': 6
                  };

                  const sortedClassScheds = [...classSchedulesFiltered].sort((a, b) => {
                    const diff = (dayOrder[a.hari] || 9) - (dayOrder[b.hari] || 9);
                    if (diff !== 0) return diff;
                    return a.waktu_mulai.localeCompare(b.waktu_mulai);
                  });

                  const getDayBadgeColor = (hari: string) => {
                    switch (hari) {
                      case 'Senin': return 'bg-rose-950/40 text-rose-400 border-rose-500/20';
                      case 'Selasa': return 'bg-amber-950/40 text-amber-400 border-amber-500/20';
                      case 'Rabu': return 'bg-emerald-950/40 text-emerald-400 border-emerald-500/20';
                      case 'Kamis': return 'bg-teal-950/40 text-teal-400 border-teal-500/20';
                      case 'Jumat': return 'bg-blue-950/40 text-blue-400 border-blue-500/20';
                      case 'Sabtu': return 'bg-purple-950/40 text-purple-400 border-purple-500/20';
                      default: return 'bg-slate-950/40 text-slate-400 border-slate-500/20';
                    }
                  };

                  return (
                    <div key={k.id} className="bg-[#161b22] border border-slate-800 rounded-3xl p-5 shadow-md flex flex-col justify-between space-y-4">
                      {/* Class Card Header */}
                      <div className="flex items-center justify-between border-b border-slate-850 pb-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 bg-blue-600/10 text-blue-400 border border-blue-500/15 rounded-xl flex items-center justify-center font-bold text-xs">
                            <GraduationCap className="w-4 h-4" />
                          </div>
                          <div>
                            <h6 className="font-extrabold text-slate-200 text-xs tracking-tight uppercase leading-none">{k.nama_kelas}</h6>
                            <p className="text-[10px] font-bold text-slate-500 mt-1 uppercase font-mono tracking-wider">{classSchedulesOriginal.length} Sesi Terdaftar</p>
                          </div>
                        </div>

                        {/* Quick fill button */}
                        <button
                          type="button"
                          onClick={() => {
                            setNewSchedClassId(String(k.id));
                            const formEl = document.getElementById('form-jadwal');
                            if (formEl) {
                              formEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              // Flash input a bit or offer quick alert feedback
                              setScheduleAlert({
                                type: 'success',
                                message: `Kelas "${k.nama_kelas}" terpilih! Isi form untuk memetakan guru.`
                              });
                            }
                          }}
                          className="px-2.5 py-1.5 text-[10px] font-bold text-blue-400 hover:text-blue-300 bg-blue-950/40 hover:bg-blue-900/40 border border-blue-500/15 rounded-lg transition active:scale-95 cursor-pointer flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Isi Jadwal</span>
                        </button>
                      </div>

                      {/* Class Schedules List */}
                      <div className="flex-1 space-y-2.5 max-h-72 overflow-y-auto pr-1">
                        {sortedClassScheds.length === 0 ? (
                          <div className="py-8 text-center text-slate-500 text-[11px] border border-dashed border-slate-850 rounded-2xl">
                            {classSchedulesOriginal.length === 0 
                              ? 'Belum ada jadwal terdaftar untuk kelas ini.'
                              : 'Tidak ada jadwal cocok dengan kata kunci pencarian.'}
                          </div>
                        ) : (
                          sortedClassScheds.map((s) => (
                            <div key={s.id} className="bg-[#0f1219]/60 hover:bg-[#0f1219]/90 border border-slate-850 rounded-2xl p-3.5 transition flex justify-between items-start gap-4">
                              <div className="space-y-2 flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className={`px-2 py-0.5 border rounded-lg text-4xs font-mono font-bold leading-none uppercase tracking-wider ${getDayBadgeColor(s.hari)}`}>
                                    {s.hari}
                                  </span>
                                  <span className="font-mono text-4xs text-indigo-400 font-semibold leading-none">
                                    {s.waktu_mulai} - {s.waktu_selesai}
                                  </span>
                                </div>
                                <div>
                                  <h6 className="font-extrabold text-slate-100 text-xs truncate italic">{s.mata_pelajaran}</h6>
                                  <p className="text-[10px] font-bold text-slate-400 truncate mt-0.5">Guru: {s.nama_guru}</p>
                                </div>
                              </div>

                              {/* Actions inside compact item */}
                              <div className="shrink-0 flex items-center">
                                {scheduleDeleteConfirmId === s.id ? (
                                  <div className="flex items-center gap-1 bg-[#161b22] px-2 py-1 border border-rose-500/20 rounded-xl animate-in fade-in zoom-in-95 duration-100">
                                    <span className="text-rose-450 text-4xs font-bold font-mono">Hapus?</span>
                                    <button
                                      onClick={() => handleDeleteSchedule(s.id)}
                                      className="px-1.5 py-0.5 bg-rose-600 text-white rounded-md text-[9px] font-extrabold cursor-pointer hover:bg-rose-500 transition active:scale-95 leading-none"
                                    >
                                      YA
                                    </button>
                                    <button
                                      onClick={() => setScheduleDeleteConfirmId(null)}
                                      className="px-1 py-0.5 bg-slate-800 text-slate-300 rounded-md text-[9px] font-extrabold cursor-pointer hover:bg-slate-700 transition leading-none"
                                    >
                                      X
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      onClick={() => handleEditScheduleClick(s)}
                                      className="p-1.5 bg-blue-950/20 hover:bg-blue-950/40 text-blue-400 border border-slate-850 hover:border-blue-500/10 rounded-lg transition cursor-pointer"
                                      title="Edit"
                                    >
                                      <Edit className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => setScheduleDeleteConfirmId(s.id)}
                                      className="p-1.5 bg-rose-955/20 hover:bg-rose-955/40 text-rose-450 border border-slate-850 hover:border-rose-500/10 rounded-lg transition cursor-pointer"
                                      title="Hapus"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Flat Standard Table Mode */
              <div className="bg-[#161b22] p-6 rounded-3xl border border-slate-800 shadow-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-800">
                      <th className="pb-3 font-semibold pl-2">Hari</th>
                      <th className="pb-3 font-semibold text-center">Waktu</th>
                      <th className="pb-3 font-semibold pl-4">Kelas</th>
                      <th className="pb-3 font-semibold">Mata Pelajaran</th>
                      <th className="pb-3 font-semibold">Guru Pengajar</th>
                      <th className="pb-3 font-semibold text-right pr-2">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-850">
                    {schedules
                      .filter(s => {
                        if (!schedSearchQuery) return true;
                        const q = schedSearchQuery.toLowerCase();
                        return (
                          s.mata_pelajaran.toLowerCase().includes(q) ||
                          s.hari.toLowerCase().includes(q) ||
                          (s.nama_kelas && s.nama_kelas.toLowerCase().includes(q)) ||
                          (s.nama_guru && s.nama_guru.toLowerCase().includes(q))
                        );
                      })
                      .map((s) => (
                        <tr key={s.id} className="text-slate-350 hover:bg-[#0f1219]/40 transition">
                          <td className="py-3 pl-2 font-bold text-slate-250">
                            <span className="px-2 py-1 bg-blue-950/40 text-blue-400 border border-blue-500/10 rounded-lg text-3xs font-mono font-bold leading-none">
                              {s.hari}
                            </span>
                          </td>
                          <td className="py-3 text-center font-mono text-3xs text-indigo-400 font-semibold">
                            {s.waktu_mulai} - {s.waktu_selesai}
                          </td>
                          <td className="py-3 pl-4 font-bold text-indigo-300">
                            {s.nama_kelas}
                          </td>
                          <td className="py-3 font-extrabold text-slate-100 italic">
                            {s.mata_pelajaran}
                          </td>
                          <td className="py-3">
                            <div className="font-bold text-slate-200">{s.nama_guru}</div>
                            <div className="text-4xs font-mono text-slate-500 uppercase tracking-widest font-extrabold">Username: {s.username_guru}</div>
                          </td>
                          <td className="py-3 text-right pr-2">
                            {scheduleDeleteConfirmId === s.id ? (
                              <div className="flex items-center justify-end gap-1.5 animate-in fade-in zoom-in-95 duration-105">
                                <span className="text-rose-450 text-[10px] font-bold font-mono">Hapus?</span>
                                <button
                                  onClick={() => handleDeleteSchedule(s.id)}
                                  className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-[10px] font-extrabold cursor-pointer transition active:scale-95 duration-100"
                                  title="Konfirmasi Hapus"
                                >
                                  YA
                                </button>
                                <button
                                  onClick={() => setScheduleDeleteConfirmId(null)}
                                  className="px-2 py-1 bg-slate-800 hover:bg-slate-705 text-slate-350 rounded-lg text-[10px] font-extrabold cursor-pointer transition duration-100"
                                  title="Batal Hapus"
                                >
                                  BATAL
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => handleEditScheduleClick(s)}
                                  className="p-2 bg-blue-950/20 hover:bg-blue-950/40 text-blue-400 hover:text-blue-300 border border-slate-800 hover:border-blue-500/20 rounded-xl transition cursor-pointer"
                                  title="Edit Jadwal"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setScheduleDeleteConfirmId(s.id)}
                                  className="p-2 bg-rose-955/20 hover:bg-rose-950/40 text-slate-550 hover:text-rose-450 border border-slate-800 hover:border-rose-500/20 rounded-xl transition cursor-pointer"
                                  title="Hapus Jadwal"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab CONTENT 3: System Stats & Resets */}
      {adminTab === 'system' && (
        <div className="space-y-6">
          
          {/* Metadata Cards */}
          {stats ? (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-[#161b22] border border-slate-800 p-4 rounded-2xl text-center space-y-1 shadow-md">
                <span className="text-2xs font-bold uppercase text-slate-500 tracking-wider block font-mono">Grup Kelas</span>
                <strong className="text-2xl font-bold font-mono text-blue-400 block">{stats.classes}</strong>
              </div>

              <div className="bg-[#161b22] border border-slate-800 p-4 rounded-2xl text-center space-y-1 shadow-md">
                <span className="text-2xs font-bold uppercase text-slate-500 tracking-wider block font-mono">Siswa Bina</span>
                <strong className="text-2xl font-bold font-mono text-purple-400 block">{stats.students}</strong>
              </div>

              <div className="bg-[#161b22] border border-slate-800 p-4 rounded-2xl text-center space-y-1 shadow-md">
                <span className="text-2xs font-bold uppercase text-slate-500 tracking-wider block font-mono">Nilai Terinput</span>
                <strong className="text-2xl font-bold font-mono text-indigo-400 block">{stats.grades}</strong>
              </div>

              <div className="bg-[#161b22] border border-slate-800 p-4 rounded-2xl text-center space-y-1 shadow-md">
                <span className="text-2xs font-bold uppercase text-slate-500 tracking-wider block font-mono">Data Absensi</span>
                <strong className="text-2xl font-bold font-mono text-emerald-400 block">{stats.attendance}</strong>
              </div>

              <div className="bg-[#161b22] border border-slate-800 p-4 rounded-2xl text-center space-y-1 shadow-md">
                <span className="text-2xs font-bold uppercase text-slate-500 tracking-wider block font-mono">User Aktif</span>
                <strong className="text-2xl font-bold font-mono text-amber-500 block">{stats.users}</strong>
              </div>
            </div>
          ) : (
            <div className="p-4 bg-[#161b22] border border-slate-800 rounded-2xl text-center text-slate-500 text-xs">
              Membaca status rincian database server...
            </div>
          )}

          {/* Wipe data / System Alert Box */}
          <div className="bg-[#161b22] border border-slate-850 p-6 rounded-3xl space-y-5 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4">
              <Database className="w-16 h-16 text-rose-500/10" />
            </div>

            <div className="space-y-1.5 max-w-lg">
              <h5 className="font-extrabold text-rose-400 text-base flex items-center gap-1.5 uppercase font-mono tracking-wide">
                <RotateCcw className="w-5 h-5 animate-spin" style={{ animationDuration: '8s' }} />
                Utilitas Reset Sekolah (Wipe Out)
              </h5>
              <p className="text-xs text-slate-400 leading-normal">
                Menu ini digunakan untuk mengosongkan seluruh riwayat belajar, menghapus daftar absensi harian dan rekap ulangan di semua kelas, lalu mengunduh sample demo siswa default (15+ siswa teladan terdata) dari katalog sekolah.
              </p>
            </div>

            <div className="p-4.5 bg-rose-950/20 border border-rose-500/20 rounded-2xl max-w-2xl space-y-2">
              <div className="flex items-start gap-2 text-rose-400 font-bold text-xs">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Informasi Penting Sebelum Melakukan Reset</span>
              </div>
              <ul className="text-[10px] text-slate-400 list-disc list-inside space-y-1 leading-snug">
                <li>Seluruh kelas (X PPLG 1, dsb.) akan dikembalikan ke data default pabrik instansi SMK Ibu.</li>
                <li>Setiap absensi harian siswa yang telah dicentang guru akan dimusnahkan.</li>
                <li>Data akun pengguna terdaftar (selain guru / admin primer) <strong>tetap dipertahankan</strong> agar Anda tidak keluar dari sesi login ini secara tidak sengaja.</li>
              </ul>
            </div>

            {systemAlert && (
              <div className={`p-4 rounded-2xl max-w-2xl text-xs flex gap-2.5 border ${
                systemAlert.type === 'success' 
                  ? 'bg-emerald-950/30 border-emerald-500/20 text-emerald-400' 
                  : 'bg-rose-950/30 border-rose-500/20 text-rose-400'
              }`}>
                {systemAlert.type === 'success' ? (
                  <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4.5 h-4.5 text-rose-500 shrink-0" />
                )}
                <span>{systemAlert.message}</span>
              </div>
            )}

            <button
              onClick={handleResetDatabase}
              className="px-6 py-3.5 bg-rose-600 text-white rounded-2xl text-xs font-bold shadow-lg hover:bg-rose-500 hover:scale-[1.02] transition cursor-pointer flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Bersihkan &amp; Seeding Ulang Database SQL</span>
            </button>
          </div>

        </div>
      )}

    </div>
  );
}
