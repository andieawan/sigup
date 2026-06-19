import { Router } from 'express';
import { db, dbRun, dbAll, dbGet, initializeDatabase } from './db';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const router = Router();

if (!process.env.JWT_SECRET) {
  throw new Error("FATAL: JWT_SECRET environment variable is missing! Server crash prevented startup.");
}
const JWT_SECRET = process.env.JWT_SECRET;

// Helper to check if a string is a bcrypt hash
function isBcryptHash(str: string): boolean {
  return /^\$2[ayb]\$\d+\$[./A-Za-z0-9]{53}$/.test(str);
}

// In-Memory Login Rate Limiter (Brute-force protection)
const loginAttempts = new Map<string, { count: number; lockUntil: number }>();

function loginRateLimiter(req: any, res: any, next: any) {
  const rawIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  const ip = Array.isArray(rawIp) ? rawIp[0] : String(rawIp);
  const now = Date.now();
  const attempts = loginAttempts.get(ip);

  if (attempts && attempts.lockUntil > now) {
    const remainingSeconds = Math.ceil((attempts.lockUntil - now) / 1000);
    return res.status(429).json({
      error: `Terlalu banyak percobaan masuk. Silakan coba lagi dalam ${remainingSeconds} detik.`
    });
  }

  next();
}

// Middleware: Authenticate and authorize Admin role for all administration paths (JWT Protected)
router.use('/admin', async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Akses ditolak: Token autentikasi tidak ditemukan. Harap login kembali.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: number; username: string; role: string };

    const user = await dbGet<{ id: number; role: string }>(
      'SELECT id, role FROM pengguna WHERE id = ?',
      [decoded.id]
    );

    if (!user || user.role !== 'admin' || decoded.role !== 'admin') {
      return res.status(403).json({ error: 'Akses ditolak: Hanya pengguna dengan hak akses Admin yang diizinkan.' });
    }

    (req as any).user = decoded;
    next();
  } catch (error: any) {
    return res.status(401).json({ error: 'Sesi kedaluwarsa atau token tidak valid. Harap login kembali.' });
  }
});

// Middleware to authenticate general users using JWT
async function authenticateToken(req: any, res: any, next: any) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Akses ditolak: Token autentikasi tidak ditemukan. Harap login kembali.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: number; username: string; role: string };
    
    const user = await dbGet<{ id: number; role: string }>(
      'SELECT id, role FROM pengguna WHERE id = ?',
      [decoded.id]
    );

    if (!user) {
      return res.status(401).json({ error: 'Akses ditolak: Pengguna tidak ditemukan.' });
    }

    req.user = decoded;
    next();
  } catch (error: any) {
    return res.status(401).json({ error: 'Sesi kedaluwarsa atau token tidak valid. Harap login kembali.' });
  }
}

// Apply authentication middleware to absensi and nilai endpoints
router.use('/absensi', authenticateToken);
router.use('/absensi-history', authenticateToken);
router.use('/absensi-detail', authenticateToken);
router.use('/nilai', authenticateToken);
router.use('/nilai-history', authenticateToken);
router.use('/nilai-detail', authenticateToken);


// 1. Get List of Kelas
router.get('/kelas', async (req, res) => {
  try {
    const classes = await dbAll('SELECT * FROM kelas ORDER BY nama_kelas ASC');
    res.json(classes);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Create a Kelas
router.post('/kelas', async (req, res) => {
  try {
    const { nama_kelas, sekolah } = req.body;
    if (!nama_kelas) {
      return res.status(400).json({ error: 'Nama kelas wajib diisi' });
    }
    const result = await dbRun(
      'INSERT INTO kelas (nama_kelas, sekolah) VALUES (?, ?)',
      [nama_kelas, sekolah || 'SMK Ibu']
    );
    res.json({ id: result.id, nama_kelas, sekolah: sekolah || 'SMK Ibu', message: 'Kelas berhasil dibuat' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Delete a Kelas
router.delete('/kelas/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await dbRun('DELETE FROM kelas WHERE id = ?', [id]);
    res.json({ message: 'Kelas berhasil dihapus' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 4_all. Get All Siswa (Optimized endpoint to avoid N+1 query loops)
router.get('/siswa-all', async (req, res) => {
  try {
    const students = await dbAll('SELECT * FROM siswa ORDER BY nama ASC');
    res.json(students);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Get Siswa by Kelas
router.get('/siswa/:kelas_id', async (req, res) => {
  try {
    const { kelas_id } = req.params;
    const students = await dbAll('SELECT * FROM siswa WHERE kelas_id = ? ORDER BY nama ASC', [kelas_id]);
    res.json(students);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// 5. Create / Save Siswa manually
router.post('/siswa', async (req, res) => {
  try {
    const { nis, nama, jenis_kelamin, kelas_id } = req.body;
    if (!nis || !nama || !jenis_kelamin || !kelas_id) {
      return res.status(400).json({ error: 'Data mandatori (NIS, Nama, Jenis Kelamin, Kelas ID) harus lengkap' });
    }
    await dbRun(
      'INSERT OR REPLACE INTO siswa (nis, nama, jenis_kelamin, kelas_id) VALUES (?, ?, ?, ?)',
      [nis.trim(), nama.trim(), jenis_kelamin, kelas_id]
    );
    res.json({ message: 'Data siswa berhasil disimpan', data: { nis, nama, jenis_kelamin, kelas_id } });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 6. Delete (Deactivate) a Siswa
router.delete('/siswa/:nis', async (req, res) => {
  try {
    const { nis } = req.params;
    await dbRun('UPDATE siswa SET status_aktif = 0 WHERE nis = ?', [nis]);
    res.json({ message: 'Siswa berhasil dinonaktifkan (berhenti / pindah)' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 6b. Set Siswa Active Status (Reactivate / Deactivate manually)
router.put('/siswa/:nis/status', async (req, res) => {
  try {
    const { nis } = req.params;
    const { status_aktif } = req.body; // should be 1 for active, 0 for inactive
    await dbRun('UPDATE siswa SET status_aktif = ? WHERE nis = ?', [status_aktif === 0 ? 0 : 1, nis]);
    res.json({ message: `Siswa berhasil diubah statusnya menjadi ${status_aktif === 0 ? 'Nonaktif' : 'Aktif'}` });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 7. Bulk Import Siswa via parsed rows (JSON) or raw CSV string
router.post('/import-siswa/:kelas_id', async (req, res) => {
  try {
    const { kelas_id } = req.params;
    const classIdNum = parseInt(kelas_id);
    let siswaList: Array<{ nis: string; nama: string; jenis_kelamin: 'L' | 'P' }> = [];

    // If payload contains JSON list of siswa
    if (req.body && req.body.siswa && Array.isArray(req.body.siswa)) {
      siswaList = req.body.siswa;
    } else if (typeof req.body === 'string' || (req.body && req.body.csvText)) {
      // If it is raw CSV text
      const csvStr = typeof req.body === 'string' ? req.body : req.body.csvText;
      const lines = csvStr.split(/\r?\n/);
      if (lines.length > 1) {
        // Find columns from headers with delimiter autosensing
        let delimiter = ',';
        if (lines[0].includes(';') && !lines[0].includes(',')) {
          delimiter = ';';
        }
        const headers = lines[0].split(delimiter).map((h: string) => h.trim().toLowerCase());
        const nisIdx = headers.findIndex((h: string) => h.includes('nis'));
        const namaIdx = headers.findIndex((h: string) => h.includes('nama'));
        const jkIdx = headers.findIndex((h: string) => h.includes('jenis') || h.includes('kelamin') || h.includes('jk') || h.includes('gender'));

        if (nisIdx === -1 || namaIdx === -1) {
          return res.status(400).json({ error: 'Format CSV salah. Mohon sertakan kolom NIS dan Nama.' });
        }

        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          
          // Simple split by detected delimiter, respecting quotes if any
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
            
            // Normalize gender to 'L' or 'P'
            jk = jk.toUpperCase().startsWith('P') || jk.toLowerCase().includes('perempuan') ? 'P' : 'L';
            
            if (nis && nama) {
              siswaList.push({ nis, nama, jenis_kelamin: jk as 'L' | 'P' });
            }
          }
        }
      }
    }

    if (siswaList.length === 0) {
      return res.status(400).json({ error: 'Tidak ada data siswa valid yang ditemukan.' });
    }

    for (const s of siswaList) {
      if (!s.nis || !s.nama) continue;
      await dbRun(
        'INSERT OR REPLACE INTO siswa (nis, nama, jenis_kelamin, kelas_id) VALUES (?, ?, ?, ?)',
        [String(s.nis).trim(), String(s.nama).trim(), s.jenis_kelamin || 'L', classIdNum]
      );
    }

    res.json({ message: `Berhasil mengimpor ${siswaList.length} siswa secara massal.` });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 8. Save Absensi (Creates Absensi entry + DetailAbsensi entries)
router.post('/absensi', async (req, res) => {
  try {
    const { kelas_id, tanggal, records } = req.body;
    // records: [ { nis: string, status: string, updated_at?: string }, ... ]
    if (!kelas_id || !tanggal || !records || !Array.isArray(records)) {
      return res.status(400).json({ error: 'Data absensi tidak lengkap (kelas_id, tanggal, records required)' });
    }

    const normalizedTanggal = tanggal.replace(/-/g, '/');

    // 1. Check or insert Absensi record
    let abs = await dbGet<{ id: number }>('SELECT id FROM absensi WHERE tanggal = ? AND kelas_id = ?', [normalizedTanggal, kelas_id]);
    let absensiId = abs?.id;

    if (!absensiId) {
      const insRes = await dbRun('INSERT INTO absensi (tanggal, kelas_id) VALUES (?, ?)', [normalizedTanggal, kelas_id]);
      absensiId = insRes.id;
    }

    // 2. Insert or update student statuses
    for (const rec of records) {
      const timestamp = rec.updated_at || new Date().toISOString();
      await dbRun(`
        INSERT OR REPLACE INTO detail_absensi (absensi_id, siswa_nis, status, updated_at)
        VALUES (?, ?, ?, ?)
      `, [absensiId, rec.nis, rec.status, timestamp]);
    }

    res.json({ message: 'Absensi berhasil disimpan!', absensiId });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 9. Get Absensi History for a class
router.get('/absensi-history/:kelas_id', async (req, res) => {
  try {
    const { kelas_id } = req.params;
    const history = await dbAll(`
      SELECT a.id, a.tanggal,
             COUNT(CASE WHEN da.status = 'Hadir' THEN 1 END) as count_hadir,
             COUNT(CASE WHEN da.status = 'Izin' THEN 1 END) as count_izin,
             COUNT(CASE WHEN da.status = 'Sakit' THEN 1 END) as count_sakit,
             COUNT(CASE WHEN da.status = 'Alfa' THEN 1 END) as count_alfa,
             COUNT(da.id) as total_siswa
      FROM absensi a
      LEFT JOIN detail_absensi da ON a.id = da.absensi_id
      WHERE a.kelas_id = ?
      GROUP BY a.id, a.tanggal
      ORDER BY a.tanggal DESC
    `, [kelas_id]);
    res.json(history);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 10. Get Detail Absensi of a specific absensi session
router.get('/absensi-detail/:absensi_id', async (req, res) => {
  try {
    const { absensi_id } = req.params;
    const details = await dbAll(`
      SELECT da.id, da.siswa_nis, s.nama, s.jenis_kelamin, da.status, da.updated_at
      FROM detail_absensi da
      INNER JOIN siswa s ON da.siswa_nis = s.nis
      WHERE da.absensi_id = ?
      ORDER BY s.nama ASC
    `, [absensi_id]);
    res.json(details);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 11. Save Nilai (Creates AktivitasNilai entry + DetailNilai entries)
router.post('/nilai', async (req, res) => {
  try {
    const { kelas_id, nama_aktivitas, tanggal, records, kkm } = req.body;
    // records: [ { nis: string, nilai: number, catatan: string }, ... ]
    if (!kelas_id || !nama_aktivitas || !tanggal || !records || !Array.isArray(records)) {
      return res.status(400).json({ error: 'Data nilai tidak lengkap' });
    }

    const normalizedTanggal = tanggal.replace(/-/g, '/');
    const manualKkm = typeof kkm === 'number' ? kkm : parseFloat(kkm) || 75;

    // 1. Insert or get AktivitasNilai
    let akt = await dbGet<{ id: number }>('SELECT id FROM aktivitas_nilai WHERE nama_aktivitas = ? AND tanggal = ? AND kelas_id = ?', [nama_aktivitas, normalizedTanggal, kelas_id]);
    let aktivitasId = akt?.id;

    if (!aktivitasId) {
      const insRes = await dbRun('INSERT INTO aktivitas_nilai (nama_aktivitas, tanggal, kelas_id, kkm) VALUES (?, ?, ?, ?)', [nama_aktivitas, normalizedTanggal, kelas_id, manualKkm]);
      aktivitasId = insRes.id;
    } else {
      await dbRun('UPDATE aktivitas_nilai SET kkm = ? WHERE id = ?', [manualKkm, aktivitasId]);
    }

    // 2. Insert or update grades
    for (const rec of records) {
      await dbRun(`
        INSERT OR REPLACE INTO detail_nilai (aktivitas_id, siswa_nis, nilai, catatan)
        VALUES (?, ?, ?, ?)
      `, [aktivitasId, rec.nis, parseFloat(rec.nilai) || 0, rec.catatan || '']);
    }

    res.json({ message: 'Nilai berhasil disimpan!', aktivitasId });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 11b. Update Existing Nilai (Updates AktivitasNilai attributes & replaces/inserts student grades)
router.put('/nilai/:aktivitas_id', async (req, res) => {
  try {
    const { aktivitas_id } = req.params;
    const { nama_aktivitas, tanggal, kkm, records } = req.body;

    if (!records || !Array.isArray(records)) {
      return res.status(400).json({ error: 'Data rincian nilai tidak lengkap (records required)' });
    }

    const normalizedTanggal = tanggal ? tanggal.replace(/-/g, '/') : '';
    const manualKkm = typeof kkm === 'number' ? kkm : parseFloat(kkm) || 75;

    // 1. Update Aktivitas_Nilai metadata
    if (nama_aktivitas && normalizedTanggal) {
      await dbRun(`
        UPDATE aktivitas_nilai
        SET nama_aktivitas = ?, tanggal = ?, kkm = ?
        WHERE id = ?
      `, [nama_aktivitas.trim(), normalizedTanggal.trim(), manualKkm, aktivitas_id]);
    }

    // 2. Insert or replace for each student's grade records in this activity
    for (const rec of records) {
      await dbRun(`
        INSERT OR REPLACE INTO detail_nilai (aktivitas_id, siswa_nis, nilai, catatan)
        VALUES (?, ?, ?, ?)
      `, [aktivitas_id, rec.nis, parseFloat(rec.nilai) || 0, rec.catatan || '']);
    }

    res.json({ message: 'Laporan nilai berhasil diperbarui di database!' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 12. Get Grades History for a class
router.get('/nilai-history/:kelas_id', async (req, res) => {
  try {
    const { kelas_id } = req.params;
    const history = await dbAll(`
      SELECT an.id, an.nama_aktivitas, an.tanggal, COALESCE(an.kkm, 75) as kkm,
             ROUND(AVG(dn.nilai), 1) as rata_rata,
             COUNT(CASE WHEN dn.nilai < COALESCE(an.kkm, 75) THEN 1 END) as count_remedial,
             COUNT(dn.id) as total_siswa
      FROM aktivitas_nilai an
      LEFT JOIN detail_nilai dn ON an.id = dn.aktivitas_id
      WHERE an.kelas_id = ?
      GROUP BY an.id, an.nama_aktivitas, an.tanggal, an.kkm
      ORDER BY an.tanggal DESC, an.id DESC
    `, [kelas_id]);
    res.json(history);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 13. Get Detail Grades of a specific activity
router.get('/nilai-detail/:aktivitas_id', async (req, res) => {
  try {
    const { aktivitas_id } = req.params;
    const details = await dbAll(`
      SELECT dn.id, dn.siswa_nis, s.nama, s.jenis_kelamin, dn.nilai, dn.catatan, COALESCE(an.kkm, 75) as kkm
      FROM detail_nilai dn
      INNER JOIN siswa s ON dn.siswa_nis = s.nis
      INNER JOIN aktivitas_nilai an ON dn.aktivitas_id = an.id
      WHERE dn.aktivitas_id = ?
      ORDER BY s.nama ASC
    `, [aktivitas_id]);
    res.json(details);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 14. Dashboard / Profil Statistics
router.get('/stats', async (req, res) => {
  try {
    const classCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM kelas');
    const studentCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM siswa');
    const maleCount = await dbGet<{ count: number }>("SELECT COUNT(*) as count FROM siswa WHERE jenis_kelamin = 'L'");
    const femaleCount = await dbGet<{ count: number }>("SELECT COUNT(*) as count FROM siswa WHERE jenis_kelamin = 'P'");
    
    const attendances = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM absensi');
    const averageGrade = await dbGet<{ avg: number }>('SELECT AVG(nilai) as avg FROM detail_nilai');
    const remedialCount = await dbGet<{ count: number }>(`
      SELECT COUNT(*) as count 
      FROM detail_nilai dn
      LEFT JOIN aktivitas_nilai an ON dn.aktivitas_id = an.id
      WHERE dn.nilai < COALESCE(an.kkm, 75)
    `);
    const totalGradesCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM detail_nilai');

    res.json({
      total_kelas: classCount?.count || 0,
      total_siswa: studentCount?.count || 0,
      total_l: maleCount?.count || 0,
      total_p: femaleCount?.count || 0,
      total_absensi: attendances?.count || 0,
      rata_rata_nilai: averageGrade && averageGrade.avg ? Math.round(averageGrade.avg * 10) / 10 : 0,
      persen_remedial: totalGradesCount?.count ? Math.round(((remedialCount?.count || 0) / totalGradesCount.count) * 100) : 0,
      total_remedial: remedialCount?.count || 0,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 15. Class-specific statistics (attendance percentage vs missing grades distribution)
router.get('/class-stats/:class_id', async (req, res) => {
  try {
    const { class_id } = req.params;
    
    const rows = await dbAll<{
      nis: string;
      nama: string;
      total_sessions: number;
      sessions_hadir: number;
      total_activities: number;
      graded_activities: number;
    }>(`
      SELECT 
        s.nis, 
        s.nama,
        (SELECT COUNT(*) FROM absensi a WHERE a.kelas_id = s.kelas_id) as total_sessions,
        (SELECT COUNT(*) FROM detail_absensi da JOIN absensi a ON da.absensi_id = a.id WHERE a.kelas_id = s.kelas_id AND da.siswa_nis = s.nis AND da.status = 'Hadir') as sessions_hadir,
        (SELECT COUNT(*) FROM aktivitas_nilai an WHERE an.kelas_id = s.kelas_id) as total_activities,
        (SELECT COUNT(*) FROM detail_nilai dn JOIN aktivitas_nilai an ON dn.aktivitas_id = an.id WHERE an.kelas_id = s.kelas_id AND dn.siswa_nis = s.nis) as graded_activities
      FROM siswa s
      WHERE s.kelas_id = ?
      ORDER BY s.nama ASC
    `, [class_id]);

    const formattedData = rows.map(r => {
      const attendance_pct = r.total_sessions > 0 ? Math.round((r.sessions_hadir / r.total_sessions) * 100) : 100;
      const missing_grades = Math.max(0, r.total_activities - r.graded_activities);
      return {
        nis: r.nis,
        nama: r.nama,
        attendance_rate: attendance_pct,
        missing_grades: missing_grades,
      };
    });

    res.json(formattedData);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 15a. Rekap Absensi (Attendance Matrix)
router.get('/rekap/absensi/:kelas_id', async (req, res) => {
  try {
    const { kelas_id } = req.params;
    
    // 1. Get dates
    const datesRows = await dbAll<{ tanggal: string }>(
      'SELECT tanggal FROM absensi WHERE kelas_id = ? ORDER BY tanggal ASC',
      [kelas_id]
    );
    const dates = datesRows.map(d => d.tanggal);

    // 2. Get students
    const students = await dbAll<{ nis: string; nama: string; jenis_kelamin: string }>(
      'SELECT nis, nama, jenis_kelamin FROM siswa WHERE kelas_id = ? ORDER BY nama ASC',
      [kelas_id]
    );

    // 3. Get all detailed attendances
    const detailsRows = await dbAll<{ siswa_nis: string; tanggal: string; status: string }>(
      `SELECT da.siswa_nis, a.tanggal, da.status
       FROM detail_absensi da
       JOIN absensi a ON da.absensi_id = a.id
       WHERE a.kelas_id = ?`,
      [kelas_id]
    );

    // Map details to student dicts
    const detailMap: Record<string, Record<string, string>> = {};
    for (const d of detailsRows) {
      if (!detailMap[d.siswa_nis]) detailMap[d.siswa_nis] = {};
      detailMap[d.siswa_nis][d.tanggal] = d.status;
    }

    // Prepare response
    const studentsWithSummary = students.map(s => {
      const studentDetails = detailMap[s.nis] || {};
      let hadir = 0;
      let izin = 0;
      let sakit = 0;
      let alfa = 0;

      for (const t of dates) {
        const stat = studentDetails[t];
        if (stat === 'Hadir') hadir++;
        else if (stat === 'Izin') izin++;
        else if (stat === 'Sakit') sakit++;
        else if (stat === 'Alfa') alfa++;
      }

      const total = hadir + izin + sakit + alfa;
      const rate = total > 0 ? Math.round((hadir / total) * 100) : 100;

      return {
        nis: s.nis,
        nama: s.nama,
        jenis_kelamin: s.jenis_kelamin,
        summary: { hadir, izin, sakit, alfa, total, rate },
        details: studentDetails
      };
    });

    res.json({ dates, students: studentsWithSummary });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 15b. Rekap Nilai (Grades Matrix)
router.get('/rekap/nilai/:kelas_id', async (req, res) => {
  try {
    const { kelas_id } = req.params;

    // 1. Get grading activities
    const activities = await dbAll<{ id: number; nama_aktivitas: string; tanggal: string; kkm: number }>(
      'SELECT id, nama_aktivitas, tanggal, COALESCE(kkm, 75) as kkm FROM aktivitas_nilai WHERE kelas_id = ? ORDER BY tanggal ASC, id ASC',
      [kelas_id]
    );

    // 2. Get students
    const students = await dbAll<{ nis: string; nama: string; jenis_kelamin: string }>(
      'SELECT nis, nama, jenis_kelamin FROM siswa WHERE kelas_id = ? ORDER BY nama ASC',
      [kelas_id]
    );

    // 3. Get all grades details
    const gradesRows = await dbAll<{ siswa_nis: string; aktivitas_id: number; nilai: number; catatan: string }>(
      `SELECT dn.siswa_nis, dn.aktivitas_id, dn.nilai, dn.catatan
       FROM detail_nilai dn
       JOIN aktivitas_nilai an ON dn.aktivitas_id = an.id
       WHERE an.kelas_id = ?`,
      [kelas_id]
    );

    const gradeMap: Record<string, Record<number, { nilai: number; catatan: string }>> = {};
    for (const g of gradesRows) {
      if (!gradeMap[g.siswa_nis]) gradeMap[g.siswa_nis] = {};
      gradeMap[g.siswa_nis][g.aktivitas_id] = { nilai: g.nilai, catatan: g.catatan || '' };
    }

    const studentsWithGrades = students.map(s => {
      const studentGrades = gradeMap[s.nis] || {};
      let totalScore = 0;
      let gradedCount = 0;

      const gradesObj: Record<number, number> = {};
      const notesObj: Record<number, string> = {};

      for (const act of activities) {
        const item = studentGrades[act.id];
        if (item) {
          totalScore += item.nilai;
          gradedCount++;
          gradesObj[act.id] = item.nilai;
          notesObj[act.id] = item.catatan;
        } else {
          gradesObj[act.id] = 0; // standard fallback
          notesObj[act.id] = '';
        }
      }

      const average = gradedCount > 0 ? Math.round((totalScore / gradedCount) * 10) / 10 : 0;

      return {
        nis: s.nis,
        nama: s.nama,
        jenis_kelamin: s.jenis_kelamin,
        average,
        grades: gradesObj,
        notes: notesObj
      };
    });

    res.json({ activities, students: studentsWithGrades });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 16. User Authentication Route (Secure, Hashed, JWT-Tokenized, and Rate-Limited)
router.post('/auth/login', loginRateLimiter, async (req, res) => {
  const rawIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  const ip = Array.isArray(rawIp) ? rawIp[0] : String(rawIp);
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username dan password wajib diisi' });
    }
    const user = await dbGet<{ id: number; username: string; nama: string; role: string; password: string }>(
      'SELECT id, username, nama, role, password FROM pengguna WHERE LOWER(username) = ?',
      [username.trim().toLowerCase()]
    );

    if (!user) {
      const attempts = loginAttempts.get(ip) || { count: 0, lockUntil: 0 };
      attempts.count += 1;
      if (attempts.count >= 5) {
        attempts.lockUntil = Date.now() + 60 * 1000; // 60 seconds lock
        attempts.count = 0;
      }
      loginAttempts.set(ip, attempts);
      return res.status(401).json({ error: 'Username atau password salah' });
    }

    // Verify Password (supports secure hashed comparison and seamless auto-upgrade)
    let passwordMatch = false;
    if (isBcryptHash(user.password)) {
      passwordMatch = await bcrypt.compare(password, user.password);
    } else {
      // Plain text check for transition compatibility
      passwordMatch = (user.password === password);
      // Auto-upgrade password to secure hash in background!
      if (passwordMatch) {
        try {
          const hashedPassword = await bcrypt.hash(password, 10);
          await dbRun('UPDATE pengguna SET password = ? WHERE id = ?', [hashedPassword, user.id]);
          console.log(`Successfully auto-upgraded plain-text password to bcrypt hash for user: ${user.username}`);
        } catch (upgradeErr) {
          console.error('Failed to auto-upgrade password:', upgradeErr);
        }
      }
    }

    if (!passwordMatch) {
      const attempts = loginAttempts.get(ip) || { count: 0, lockUntil: 0 };
      attempts.count += 1;
      if (attempts.count >= 5) {
        attempts.lockUntil = Date.now() + 60 * 1000; // 60 seconds lock
        attempts.count = 0;
      }
      loginAttempts.set(ip, attempts);
      return res.status(401).json({ error: 'Username atau password salah' });
    }

    // Reset rate limits on success
    loginAttempts.delete(ip);

    // Generate Secure JWT Token Session
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    // Return root-level fields for perfect backward compatibility, plus the new security token!
    res.json({
      id: user.id,
      username: user.username,
      nama: user.nama,
      role: user.role,
      token: token
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 17_summary. Admin: Get system summary metrics
router.get('/admin/summary', async (req, res) => {
  try {
    const classCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM kelas');
    const studentCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM siswa');
    const gradeCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM detail_nilai');
    const attendanceCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM detail_absensi');
    const userCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM pengguna');

    res.json({
      classes: classCount?.count || 0,
      students: studentCount?.count || 0,
      grades: gradeCount?.count || 0,
      attendance: attendanceCount?.count || 0,
      users: userCount?.count || 0
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 17. Admin: List all user profiles
router.get('/admin/users', async (req, res) => {
  try {
    const users = await dbAll('SELECT id, username, nama, role FROM pengguna ORDER BY nama ASC');
    res.json(users);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 18. Admin: Create a new user account
router.post('/admin/users', async (req, res) => {
  try {
    const { username, password, nama, role } = req.body;
    if (!username || !password || !nama || !role) {
      return res.status(400).json({ error: 'Semua kolom wajib diisi' });
    }
    const exists = await dbGet('SELECT id FROM pengguna WHERE LOWER(username) = ?', [username.trim().toLowerCase()]);
    if (exists) {
      return res.status(400).json({ error: 'Username sudah digunakan oleh akun lain' });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await dbRun(
      'INSERT INTO pengguna (username, password, nama, role) VALUES (?, ?, ?, ?)',
      [username.trim().toLowerCase(), hashedPassword, nama.trim(), role]
    );
    res.json({ id: result.id, username: username.trim().toLowerCase(), nama, role, message: 'Pengguna berhasil dibuat' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 19. Admin: Update a user account
router.put('/admin/users/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { username, password, nama, role } = req.body;
    if (!username || !nama || !role) {
      return res.status(400).json({ error: 'Username, Nama, dan Role wajib diisi' });
    }
    const otherExists = await dbGet('SELECT id FROM pengguna WHERE LOWER(username) = ? AND id != ?', [username.trim().toLowerCase(), id]);
    if (otherExists) {
      return res.status(400).json({ error: 'Username sudah digunakan oleh akun lain' });
    }
    
    if (password && password.trim()) {
      const hashedPassword = await bcrypt.hash(password, 10);
      await dbRun(
        'UPDATE pengguna SET username = ?, password = ?, nama = ?, role = ? WHERE id = ?',
        [username.trim().toLowerCase(), hashedPassword, nama.trim(), role, id]
      );
    } else {
      await dbRun(
        'UPDATE pengguna SET username = ?, nama = ?, role = ? WHERE id = ?',
        [username.trim().toLowerCase(), nama.trim(), role, id]
      );
    }
    res.json({ message: 'Pengguna berhasil diperbarui' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 20. Admin: Delete a user account (protecting main admin accounts)
router.delete('/admin/users/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const targetedUser = await dbGet<{ username: string }>('SELECT username FROM pengguna WHERE id = ?', [id]);
    if (!targetedUser) {
      return res.status(404).json({ error: 'Pengguna tidak ditemukan' });
    }
    if (targetedUser.username === 'admin') {
      return res.status(400).json({ error: 'Akun admin utama tidak boleh dihapus untuk mencegah kegagalan sistem' });
    }
    await dbRun('DELETE FROM pengguna WHERE id = ?', [id]);
    res.json({ message: 'Pengguna berhasil dihapus' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 21. Admin: Reset whole database and reseed
router.post('/admin/reset-db', async (req, res) => {
  try {
    await dbRun('DROP TABLE IF EXISTS detail_absensi');
    await dbRun('DROP TABLE IF EXISTS absensi');
    await dbRun('DROP TABLE IF EXISTS detail_nilai');
    await dbRun('DROP TABLE IF EXISTS aktivitas_nilai');
    await dbRun('DROP TABLE IF EXISTS siswa');
    await dbRun('DROP TABLE IF EXISTS jadwal');
    await dbRun('DROP TABLE IF EXISTS kelas');
    // Re-initialize tables and seed
    await initializeDatabase();
    res.json({ message: 'Katalog Sekolah, Siswa, Absensi, Rincian Nilai, dan Jadwal telah berhasil di-reset dan di-seeding ulang.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 22. Jadwal: Get all schedules
router.get('/jadwal', async (req, res) => {
  try {
    const rows = await dbAll(`
      SELECT j.*, k.nama_kelas, p.nama as nama_guru, p.username as username_guru
      FROM jadwal j
      JOIN kelas k ON j.kelas_id = k.id
      JOIN pengguna p ON j.guru_id = p.id
      ORDER BY 
        CASE j.hari
          WHEN 'Senin' THEN 1
          WHEN 'Selasa' THEN 2
          WHEN 'Rabu' THEN 3
          WHEN 'Kamis' THEN 4
          WHEN 'Jumat' THEN 5
          WHEN 'Sabtu' THEN 6
          ELSE 7
        END, j.waktu_mulai ASC
    `);
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 23. Jadwal: Add new schedule
router.post('/jadwal', async (req, res) => {
  const { kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai } = req.body;
  if (!kelas_id || !guru_id || !mata_pelajaran || !hari || !waktu_mulai || !waktu_selesai) {
    return res.status(400).json({ error: 'Data jadwal tidak lengkap' });
  }
  try {
    const result = await dbRun(
      `INSERT INTO jadwal (kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai) VALUES (?, ?, ?, ?, ?, ?)`,
      [kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai]
    );
    res.json({ id: result.id, message: 'Jadwal berhasil ditambahkan' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 23b. Jadwal: Update schedule
router.put('/jadwal/:id', async (req, res) => {
  const { id } = req.params;
  const { kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai } = req.body;
  if (!kelas_id || !guru_id || !mata_pelajaran || !hari || !waktu_mulai || !waktu_selesai) {
    return res.status(400).json({ error: 'Data jadwal tidak lengkap' });
  }
  try {
    await dbRun(
      `UPDATE jadwal SET kelas_id = ?, guru_id = ?, mata_pelajaran = ?, hari = ?, waktu_mulai = ?, waktu_selesai = ? WHERE id = ?`,
      [kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai, id]
    );
    res.json({ message: 'Jadwal berhasil diperbarui' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 24. Jadwal: Delete schedule
router.delete('/jadwal/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await dbRun('DELETE FROM jadwal WHERE id = ?', [id]);
    res.json({ message: 'Jadwal berhasil dihapus' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
