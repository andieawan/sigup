export interface Kelas {
  id: number;
  nama_kelas: string;
  sekolah: string;
}

export interface Siswa {
  nis: string;
  nama: string;
  jenis_kelamin: 'L' | 'P';
  kelas_id: number;
  status_aktif?: number;
}

export interface AktivitasNilai {
  id: number;
  nama_aktivitas: string;
  tanggal: string;
  kelas_id: number;
}

export interface DetailNilai {
  id: number;
  aktivitas_id: number;
  siswa_nis: string;
  nilai: number;
  catatan: string;
}

export interface Absensi {
  id: number;
  tanggal: string;
  kelas_id: number;
}

export interface DetailAbsensi {
  id: number;
  absensi_id: number;
  siswa_nis: string;
  status: 'Hadir' | 'Izin' | 'Sakit' | 'Alfa';
  updated_at: string;
}

export interface Pengguna {
  id: number;
  username: string;
  nama: string;
  role: 'guru' | 'admin';
  token?: string;
}

export interface Jadwal {
  id: number;
  kelas_id: number;
  guru_id: number;
  mata_pelajaran: string;
  hari: string;
  waktu_mulai: string;
  waktu_selesai: string;
  nama_kelas?: string;
  nama_guru?: string;
  username_guru?: string;
}


