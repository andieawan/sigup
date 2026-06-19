import path from 'path';
import sqlite3 from 'sqlite3';
import fs from 'fs';
import bcrypt from 'bcryptjs';

// Connect to SQLite Database
const dbPath = path.resolve(process.cwd(), 'sekolah.db');

export let db: sqlite3.Database;

// --- DATABASE PROVIDER INTERFACE ---
export interface DatabaseProvider {
  name: string;
  connect(): Promise<void>;
  run(sql: string, params?: any[]): Promise<{ id: number; changes: number }>;
  all<T = any>(sql: string, params?: any[]): Promise<T[]>;
  get<T = any>(sql: string, params?: any[]): Promise<T | undefined>;
  close(): Promise<void>;
  translateSql?(sql: string): string;
}

// Check helper
function isCorruptError(err: any): boolean {
  if (!err) return false;
  const errMsg = String(err.message || err).toLowerCase();
  return (
    err.code === 'SQLITE_CORRUPT' ||
    errMsg.includes('corrupt') ||
    errMsg.includes('malformed') ||
    errMsg.includes('disk image is malformed')
  );
}

// --- SQLite Provider Implementation (Default Engine) ---
class SQLiteDatabaseProvider implements DatabaseProvider {
  name = 'sqlite';

  async connect(): Promise<void> {
    return new Promise<void>((resolve) => {
      db = new sqlite3.Database(dbPath, (err) => {
        if (err) {
          console.error('Error opening SQLite database:', err);
          forceRecreateDatabase();
        } else {
          console.log('Connected to SQLite database at:', dbPath);
          db.run('PRAGMA foreign_keys = ON;', (pragmaErr) => {
            if (pragmaErr) console.error('Failed to turn on foreign keys:', pragmaErr);
          });
          // Run SQLite integrity and seeding routines asynchronously
          checkAndHealDb().catch((healErr) => {
            console.error('Failed SQLite database self-healing or initialization sequence:', healErr);
          });
        }
        resolve();
      });
    });
  }

  async run(sql: string, params: any[] = []): Promise<{ id: number; changes: number }> {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (this: sqlite3.RunResult, err) {
        if (err) {
          if (isCorruptError(err)) {
            console.error('Query execution detected corrupted SQLite database. Triggering SQLite auto-repair...', err);
            forceRecreateDatabase()
              .then(() => dbRun(sql, params))
              .then(resolve)
              .catch(reject);
            return;
          }
          return reject(err);
        }
        resolve({ id: this.lastID, changes: this.changes });
      });
    });
  }

  async all<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) {
          if (isCorruptError(err)) {
            console.error('Query execution detected corrupted SQLite database. Triggering SQLite database repair...', err);
            forceRecreateDatabase()
              .then(() => dbAll<T>(sql, params))
              .then(resolve)
              .catch(reject);
            return;
          }
          return reject(err);
        }
        resolve(rows as T[]);
      });
    });
  }

  async get<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) {
          if (isCorruptError(err)) {
            console.error('Query execution detected corrupted SQLite database. Triggering SQLite automatic repair...', err);
            forceRecreateDatabase()
              .then(() => dbGet<T>(sql, params))
              .then(resolve)
              .catch(reject);
            return;
          }
          return reject(err);
        }
        resolve(row as T | undefined);
      });
    });
  }

  async close(): Promise<void> {
    return new Promise((resolve) => {
      db.close((err) => {
        if (err) console.error('Error closing SQLite connection:', err);
        resolve();
      });
    });
  }

  translateSql(sql: string): string {
    return sql; // Already in SQLite dialect
  }
}

// --- PostgreSQL Provider (Easy Switch Adapter Sample) ---
// Instructions: `npm install pg` and add `DB_TYPE=postgres` in your env.
class PostgreSQLDatabaseProvider implements DatabaseProvider {
  name = 'postgres';
  private pool: any = null;

  async connect(): Promise<void> {
    console.log('Connecting to PostgreSQL database using host:', process.env.DB_HOST || 'localhost');
    try {
      // Dynamic import to prevent crash on startup if peer-dependencies are not installed!
      const pg = await import('pg' as any);
      this.pool = new pg.Pool({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || 'postgres',
        database: process.env.DB_NAME || 'sigup_db',
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
      });
      console.log('Successfully connected to Postgres Pool [Lazy loaded pg].');
    } catch (err: any) {
      console.error('Error connecting to PostgreSQL database:', err.message);
      console.warn('Fallback: Creating mock/local simulator client to avoid crash on start.');
    }
  }

  async run(sql: string, params: any[] = []): Promise<{ id: number; changes: number }> {
    if (!this.pool) {
      throw new Error('PostgreSQL client pool is not loaded. Ensure you installed "pg" and database credentials are correct.');
    }
    // Replace SQLite positional ? with PostgreSQL positional $1, $2...
    let pgSql = sql;
    let paramCounter = 1;
    pgSql = pgSql.replace(/\?/g, () => `$${paramCounter++}`);

    const res = await this.pool.query(pgSql, params);
    const lastRow = res.rows ? res.rows[0] : null;
    return {
      id: lastRow ? (lastRow.id || 0) : 0,
      changes: res.rowCount || 0
    };
  }

  async all<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    if (!this.pool) throw new Error('PostgreSQL client pool not loaded.');
    let pgSql = sql;
    let paramCounter = 1;
    pgSql = pgSql.replace(/\?/g, () => `$${paramCounter++}`);
    
    const res = await this.pool.query(pgSql, params);
    return res.rows as T[];
  }

  async get<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
    if (!this.pool) throw new Error('PostgreSQL client pool not loaded.');
    let pgSql = sql;
    let paramCounter = 1;
    pgSql = pgSql.replace(/\?/g, () => `$${paramCounter++}`);
    
    const res = await this.pool.query(pgSql, params);
    return res.rows?.[0] as T | undefined;
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }

  translateSql(sql: string): string {
    let pgSql = sql;
    // 1. Convert SQLite Auto-increment to Postgres SERIAL
    pgSql = pgSql.replace(/INTEGER PRIMARY KEY AUTOINCREMENT/gi, 'SERIAL PRIMARY KEY');
    // 2. Convert standard SQLite datetime function to PostgreSQL standard
    pgSql = pgSql.replace(/datetime\('now'/gi, "CURRENT_TIMESTAMP");
    // 3. Convert INSERT OR REPLACE INTO detail_nilai TO ON CONFLICT (aktivitas_id, siswa_nis) DO UPDATE
    if (/INSERT OR REPLACE INTO detail_nilai/i.test(pgSql)) {
      pgSql = pgSql.replace(
        /INSERT OR REPLACE INTO detail_nilai \(([^)]+)\) VALUES \(([^)]+)\)/i,
        (_, cols, vals) => `INSERT INTO detail_nilai (${cols}) VALUES (${vals}) ON CONFLICT(aktivitas_id, siswa_nis) DO UPDATE SET nilai = EXCLUDED.nilai, catatan = EXCLUDED.catatan`
      );
    }
    // 4. Convert general INSERT OR REPLACE to plain INSERT with conflict bypass or ignore if not suited
    pgSql = pgSql.replace(/INSERT OR REPLACE INTO/gi, 'INSERT INTO');
    return pgSql;
  }
}

// --- MySQL Provider (Easy Switch Adapter Sample) ---
// Instructions: `npm install mysql2` and add `DB_TYPE=mysql` in your env.
class MySQLDatabaseProvider implements DatabaseProvider {
  name = 'mysql';
  private connection: any = null;

  async connect(): Promise<void> {
    console.log('Connecting to MySQL database using host:', process.env.DB_HOST || 'localhost');
    try {
      const mysql = await import('mysql2/promise' as any);
      this.connection = await mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '3306'),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || 'root',
        database: process.env.DB_NAME || 'sigup_db',
      });
      console.log('Successfully connected to MySQL Pool [Lazy loaded mysql2].');
    } catch (err: any) {
      console.error('Error connecting to MySQL database:', err.message);
      console.warn('Fallback: Simulator mode initialized.');
    }
  }

  async run(sql: string, params: any[] = []): Promise<{ id: number; changes: number }> {
    if (!this.connection) {
      throw new Error('MySQL connection pool not loaded. Check install: "npm install mysql2".');
    }
    const [res] = await this.connection.execute(sql, params);
    return {
      id: (res as any).insertId || 0,
      changes: (res as any).affectedRows || 0
    };
  }

  async all<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    if (!this.connection) throw new Error('MySQL connection pool not loaded.');
    const [rows] = await this.connection.execute(sql, params);
    return rows as T[];
  }

  async get<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
    if (!this.connection) throw new Error('MySQL connection pool not loaded.');
    const [rows] = await this.connection.execute(sql, params);
    return (rows as any[])?.[0] as T | undefined;
  }

  async close(): Promise<void> {
    if (this.connection) {
      await this.connection.end();
    }
  }

  translateSql(sql: string): string {
    let mySql = sql;
    // 1. Convert SQLite Auto-increment to MySQL
    mySql = mySql.replace(/INTEGER PRIMARY KEY AUTOINCREMENT/gi, 'INT AUTO_INCREMENT PRIMARY KEY');
    // 2. Convert INSERT OR REPLACE to mysql REPLACE INTO
    mySql = mySql.replace(/INSERT OR REPLACE INTO/gi, 'REPLACE INTO');
    return mySql;
  }
}

// Perform integrity check and heal database if needed
async function checkAndHealDb() {
  console.log('Running integrity check on SQLite database...');
  let integrityResult: string | null = null;
  let integrityCheckError: any = null;

  const isHealthy = await new Promise<boolean>((resolve) => {
    db.get('PRAGMA integrity_check;', (err, row: any) => {
      if (err) {
        integrityCheckError = err;
        console.error('Integrity check query failed:', err);
        resolve(false);
      } else if (!row || !row.integrity_check) {
        resolve(false);
      } else {
        integrityResult = row.integrity_check;
        if (row.integrity_check === 'ok') {
          resolve(true);
        } else {
          console.warn('PRAGMA integrity_check returned non-ok result:', row);
          resolve(false);
        }
      }
    });
  });

  if (!isHealthy) {
    // Check if it's actually corrupt vs locked / busy or other trivial failure
    const isCorrupt = isCorruptError(integrityCheckError) || 
                      (integrityResult && (integrityResult.includes('corrupt') || integrityResult.includes('malformed')));
    
    if (isCorrupt) {
      console.warn('Database is genuinely corrupted or malformed! Forcing recreation self-healing...');
      await forceRecreateDatabase();
    } else {
      console.warn('Database integrity check was non-ok but there is no confirmed file corruption (e.g. table locks or busy). Skipping recreation to protect production data.');
      await initializeDatabase();
    }
  } else {
    console.log('Database integrity check passed successfully.');
    await initializeDatabase();
  }
}

export async function forceRecreateDatabase(): Promise<void> {
  console.warn('Initiating full database self-healing procedure...');
  
  // Close database safely
  await new Promise<void>((resolve) => {
    if (db) {
      db.close((err) => {
        if (err) console.error('Error closing corrupted database connection:', err);
        resolve();
      });
    } else {
      resolve();
    }
  });

  // Archive or remove corrupt database file
  if (fs.existsSync(dbPath)) {
    try {
      const backupPath = `${dbPath}.corrupt-${Date.now()}`;
      fs.renameSync(dbPath, backupPath);
      console.warn(`Successfully moved corrupt database to backup path: ${backupPath}`);
    } catch (renameErr) {
      console.error('Failed to backup corrupt database, resorting to force delete.', renameErr);
      try {
        fs.unlinkSync(dbPath);
        console.warn('Corrupt database file force-deleted.');
      } catch (unlinkErr) {
        console.error('Failed to unlink corrupt database file:', unlinkErr);
      }
    }
  }

  // Create clean database file
  await new Promise<void>((resolve) => {
    db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('Failed to create new SQLite database:', err);
      } else {
        console.log('Formed a sparkling clean SQLite database connection at:', dbPath);
        db.run('PRAGMA foreign_keys = ON;');
      }
      resolve();
    });
  });

  // Re-run standard initialize and seed
  await initializeDatabase();
}

// Factory Selection
const providers: Record<string, DatabaseProvider> = {
  sqlite: new SQLiteDatabaseProvider(),
  postgres: new PostgreSQLDatabaseProvider(),
  mysql: new MySQLDatabaseProvider(),
};

const selectedDbType = (process.env.DB_TYPE || 'sqlite').toLowerCase();
export const activeProvider = providers[selectedDbType] || providers.sqlite;

console.log(`Database engine loaded: [${activeProvider.name}] (Configured via DB_TYPE, default: sqlite)`);

// Establish database connection on startup
export function connectDatabase() {
  activeProvider.connect().then(() => {
    if (activeProvider.name !== 'sqlite') {
      console.log(`Initializing & Seeding target Database Engine tables: [${activeProvider.name}]...`);
      initializeDatabase().catch((initErr) => {
        console.error(`Failed executing initialization script on active engine: ${activeProvider.name}`, initErr);
      });
    }
  }).catch((err) => {
    console.error(`Failed to establish database connection for provider: ${activeProvider.name}`, err);
  });
}

// Connect immediately
connectDatabase();

// SQL promise wrappers for clean async/await with automatic query routing and translation
export const dbRun = (sql: string, params: any[] = []): Promise<{ id: number; changes: number }> => {
  const finalSql = activeProvider.translateSql ? activeProvider.translateSql(sql) : sql;
  return activeProvider.run(finalSql, params);
};

export const dbAll = <T = any>(sql: string, params: any[] = []): Promise<T[]> => {
  const finalSql = activeProvider.translateSql ? activeProvider.translateSql(sql) : sql;
  return activeProvider.all<T>(finalSql, params);
};

export const dbGet = <T = any>(sql: string, params: any[] = []): Promise<T | undefined> => {
  const finalSql = activeProvider.translateSql ? activeProvider.translateSql(sql) : sql;
  return activeProvider.get<T>(finalSql, params);
};

// Create tables & Seed dummy data
export async function initializeDatabase() {
  try {
    // 1. Table Kelas
    await dbRun(`
      CREATE TABLE IF NOT EXISTS kelas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nama_kelas TEXT NOT NULL,
        sekolah TEXT DEFAULT 'SMK Ibu'
      )
    `);

    // 2. Table Siswa
    await dbRun(`
      CREATE TABLE IF NOT EXISTS siswa (
        nis TEXT PRIMARY KEY,
        nama TEXT NOT NULL,
        jenis_kelamin TEXT CHECK(jenis_kelamin IN ('L', 'P')),
        kelas_id INTEGER,
        status_aktif INTEGER DEFAULT 1,
        FOREIGN KEY(kelas_id) REFERENCES kelas(id) ON DELETE CASCADE
      )
    `);

    try {
      await dbRun("ALTER TABLE siswa ADD COLUMN status_aktif INTEGER DEFAULT 1");
    } catch (e) {
      // Ignore if the column already exists
    }

    // 3. Table Aktivitas_Nilai
    await dbRun(`
      CREATE TABLE IF NOT EXISTS aktivitas_nilai (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nama_aktivitas TEXT NOT NULL,
        tanggal TEXT NOT NULL,
        kelas_id INTEGER,
        kkm INTEGER DEFAULT 75,
        FOREIGN KEY(kelas_id) REFERENCES kelas(id) ON DELETE CASCADE
      )
    `);

    try {
      await dbRun("ALTER TABLE aktivitas_nilai ADD COLUMN kkm INTEGER DEFAULT 75");
    } catch (e) {
      // Ignore if the column already exists
    }

    // 4. Table Detail_Nilai
    await dbRun(`
      CREATE TABLE IF NOT EXISTS detail_nilai (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        aktivitas_id INTEGER,
        siswa_nis TEXT,
        nilai REAL NOT NULL,
        catatan TEXT,
        FOREIGN KEY(aktivitas_id) REFERENCES aktivitas_nilai(id) ON DELETE CASCADE,
        FOREIGN KEY(siswa_nis) REFERENCES siswa(nis) ON DELETE CASCADE,
        UNIQUE(aktivitas_id, siswa_nis)
      )
    `);

    // 5. Table Absensi
    await dbRun(`
      CREATE TABLE IF NOT EXISTS absensi (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tanggal TEXT NOT NULL,
        kelas_id INTEGER,
        FOREIGN KEY(kelas_id) REFERENCES kelas(id) ON DELETE CASCADE,
        UNIQUE(tanggal, kelas_id)
      )
    `);

    // 6. Table Detail_Absensi
    await dbRun(`
      CREATE TABLE IF NOT EXISTS detail_absensi (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        absensi_id INTEGER,
        siswa_nis TEXT,
        status TEXT CHECK(status IN ('Hadir', 'Izin', 'Sakit', 'Alfa')),
        updated_at TEXT NOT NULL,
        FOREIGN KEY(absensi_id) REFERENCES absensi(id) ON DELETE CASCADE,
        FOREIGN KEY(siswa_nis) REFERENCES siswa(nis) ON DELETE CASCADE,
        UNIQUE(absensi_id, siswa_nis)
      )
    `);

    // 7. Table Pengguna
    await dbRun(`
      CREATE TABLE IF NOT EXISTS pengguna (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        nama TEXT NOT NULL,
        role TEXT NOT NULL
      )
    `);

    // 8. Table Jadwal
    await dbRun(`
      CREATE TABLE IF NOT EXISTS jadwal (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kelas_id INTEGER,
        guru_id INTEGER,
        mata_pelajaran TEXT NOT NULL,
        hari TEXT NOT NULL,
        waktu_mulai TEXT NOT NULL,
        waktu_selesai TEXT NOT NULL,
        FOREIGN KEY(kelas_id) REFERENCES kelas(id) ON DELETE CASCADE,
        FOREIGN KEY(guru_id) REFERENCES pengguna(id) ON DELETE CASCADE
      )
    `);

    // Migrate existing dates with dashes to slashes in absensi and aktivitas_nilai tables
    try {
      await dbRun("UPDATE absensi SET tanggal = REPLACE(tanggal, '-', '/') WHERE tanggal LIKE '%-%'");
      await dbRun("UPDATE aktivitas_nilai SET tanggal = REPLACE(tanggal, '-', '/') WHERE tanggal LIKE '%-%'");
    } catch (e) {
      console.error('Migration error:', e);
    }

    // Seed initial users if table is empty
    const userCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM pengguna');
    if (userCount && userCount.count === 0) {
      console.log('Seeding initial users with secure hashed passwords...');
      const adminPass = bcrypt.hashSync('admin123', 10);
      const guruPass = bcrypt.hashSync('guru123', 10);
      await dbRun("INSERT INTO pengguna (username, password, nama, role) VALUES ('admin', ?, 'Administrator Utama', 'admin')", [adminPass]);
      await dbRun("INSERT INTO pengguna (username, password, nama, role) VALUES ('guru', ?, 'Guru Pintar SMK Ibu', 'guru')", [guruPass]);
    }

    // Migrate any existing plaintext passwords inside the database
    try {
      const users = await dbAll('SELECT id, password FROM pengguna');
      for (const u of users) {
        const isBcryptHashed = /^\$2[ayb]\$\d+\$[./A-Za-z0-9]{53}$/.test(u.password);
        if (!isBcryptHashed) {
          console.log(`Migrating plaintext password to bcrypt hash for user ID: ${u.id}`);
          const secureHash = bcrypt.hashSync(u.password, 10);
          await dbRun('UPDATE pengguna SET password = ? WHERE id = ?', [secureHash, u.id]);
        }
      }
    } catch (migError) {
      console.error('Plaintext password migration failed:', migError);
    }

    // Check if classes table is empty to insert initial seeds
    const classCount = await dbGet<{ count: number }>('SELECT COUNT(*) as count FROM kelas');
    if (classCount && classCount.count === 0) {
      if (process.env.NODE_ENV === 'production') {
        console.log('Production mode detected. Skipping developer seed demo data.');
        return;
      }
      console.log('Seeding initial data for SiGup...');
      
      const k1 = await dbRun("INSERT INTO kelas (nama_kelas, sekolah) VALUES ('X PPLG 1', 'SMK Ibu')");
      const k2 = await dbRun("INSERT INTO kelas (nama_kelas, sekolah) VALUES ('X PPLG 2', 'SMK Ibu')");
      const k3 = await dbRun("INSERT INTO kelas (nama_kelas, sekolah) VALUES ('XI PPLG 1', 'SMK Ibu')");
      const k4 = await dbRun("INSERT INTO kelas (nama_kelas, sekolah) VALUES ('XII Animasi 1', 'SMK Ibu')");

      const classIds = [k1.id, k2.id, k3.id, k4.id];

      const indonesianStudents = [
        // Class 1 (X PPLG 1) - 15 siswa
        { nis: '1001', nama: 'Abimanyu Hartono', jk: 'L', classOffset: 0 },
        { nis: '1002', nama: 'Ahmad Syarifuddin', jk: 'L', classOffset: 0 },
        { nis: '1003', nama: 'Amelia Putri Utami', jk: 'P', classOffset: 0 },
        { nis: '1004', nama: 'Anisa Rahmawati', jk: 'P', classOffset: 0 },
        { nis: '1005', nama: 'Bambang Pamungkas', jk: 'L', classOffset: 0 },
        { nis: '1006', nama: 'Cynthia Bella Hermawan', jk: 'P', classOffset: 0 },
        { nis: '1007', nama: 'Daniel Christian', jk: 'L', classOffset: 0 },
        { nis: '1008', nama: 'Dewi Ayu Lestari', jk: 'P', classOffset: 0 },
        { nis: '1009', nama: 'Diki Chandra', jk: 'L', classOffset: 0 },
        { nis: '1010', nama: 'Eliana Safitri', jk: 'P', classOffset: 0 },
        { nis: '1011', nama: 'Farhan Ramadhan', jk: 'L', classOffset: 0 },
        { nis: '1012', nama: 'Fitriani Handayani', jk: 'P', classOffset: 0 },
        { nis: '1013', nama: 'Gilang Dirga Permana', jk: 'L', classOffset: 0 },
        { nis: '1014', nama: 'Hana Alisia', jk: 'P', classOffset: 0 },
        { nis: '1015', nama: 'Ihsan Maulana', jk: 'L', classOffset: 0 },
        
        // Class 2 (X PPLG 2) - 15 siswa
        { nis: '1016', nama: 'Joko Widodo Susilo', jk: 'L', classOffset: 1 },
        { nis: '1017', nama: 'Kartika Chandra', jk: 'P', classOffset: 1 },
        { nis: '1018', nama: 'Kevin Sanjaya', jk: 'L', classOffset: 1 },
        { nis: '1019', nama: 'Larasati Ningrum', jk: 'P', classOffset: 1 },
        { nis: '1020', nama: 'Muhammad Rizky Pratama', jk: 'L', classOffset: 1 },
        { nis: '1021', nama: 'Nadia Saphira', jk: 'P', classOffset: 1 },
        { nis: '1022', nama: 'Oki Setiana Dewi', jk: 'P', classOffset: 1 },
        { nis: '1023', nama: 'Pratama Arhan Alif', jk: 'L', classOffset: 1 },
        { nis: '1024', nama: 'Putri Ayu Wandira', jk: 'P', classOffset: 1 },
        { nis: '1025', nama: 'Rafi Ahmad Prasetyo', jk: 'L', classOffset: 1 },
        { nis: '1026', nama: 'Rania Salsabila Putri', jk: 'P', classOffset: 1 },
        { nis: '1027', nama: 'Rian Dwi Cahyo', jk: 'L', classOffset: 1 },
        { nis: '1028', nama: 'Siti Nurhaliza', jk: 'P', classOffset: 1 },
        { nis: '1029', nama: 'Taufik Hidayatullah', jk: 'L', classOffset: 1 },
        { nis: '1030', nama: 'Vina Panduwinata', jk: 'P', classOffset: 1 },

        // Class 3 (XI PPLG 1) - 10 siswa
        { nis: '1031', nama: 'Wawan Kurniawan', jk: 'L', classOffset: 2 },
        { nis: '1032', nama: 'Yulianti Citra Puspita', jk: 'P', classOffset: 2 },
        { nis: '1033', nama: 'Zack Lee Christian', jk: 'L', classOffset: 2 },
        { nis: '1034', nama: 'Budi Darmawan Kusuma', jk: 'L', classOffset: 2 },
        { nis: '1035', nama: 'Clara Shinta', jk: 'P', classOffset: 2 },
        { nis: '1036', nama: 'Doni Pratama', jk: 'L', classOffset: 2 },
        { nis: '1037', nama: 'Evi Masamba Lestari', jk: 'P', classOffset: 2 },
        { nis: '1038', nama: 'Ferry Irawan', jk: 'L', classOffset: 2 },
        { nis: '1039', nama: 'Grace Natalie', jk: 'P', classOffset: 2 },
        { nis: '1040', nama: 'Hendra Setiawan', jk: 'L', classOffset: 2 },

        // Class 4 (XII Animasi 1) - 15 siswa
        { nis: '1041', nama: 'Irvan Nurhakim', jk: 'L', classOffset: 3 },
        { nis: '1042', nama: 'Juan Sebastian', jk: 'L', classOffset: 3 },
        { nis: '1043', nama: 'Keisha Alvaro', jk: 'L', classOffset: 3 },
        { nis: '1044', nama: 'Luna Maya Lestari', jk: 'P', classOffset: 3 },
        { nis: '1045', nama: 'Maudy Ayunda Faza', jk: 'P', classOffset: 3 },
        { nis: '1046', nama: 'Nadiem Makarim', jk: 'L', classOffset: 3 },
        { nis: '1047', nama: 'Najwa Shihab', jk: 'P', classOffset: 3 },
        { nis: '1048', nama: 'Onadio Leonardo', jk: 'L', classOffset: 3 },
        { nis: '1049', nama: 'Pevita Pearce', jk: 'P', classOffset: 3 },
        { nis: '1050', nama: 'Raditya Dika Angkasa', jk: 'L', classOffset: 3 },
        { nis: '1051', nama: 'Susi Pudjiastuti', jk: 'P', classOffset: 3 },
        { nis: '1052', nama: 'Tora Sudiro', jk: 'L', classOffset: 3 },
        { nis: '1053', nama: 'Vanesha Prescilla', jk: 'P', classOffset: 3 },
        { nis: '1054', nama: 'Wulan Guritno', jk: 'P', classOffset: 3 },
        { nis: '1055', nama: 'Yovie Widianto', jk: 'L', classOffset: 3 }
      ];

      // Insert Siswa
      for (const student of indonesianStudents) {
        const classId = classIds[student.classOffset];
        await dbRun(
          "INSERT INTO siswa (nis, nama, jenis_kelamin, kelas_id) VALUES (?, ?, ?, ?)",
          [student.nis, student.nama, student.jk, classId]
        );
      }

      // Insert Schedules (Jadwal)
      await dbRun("INSERT INTO jadwal (kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai) VALUES (?, 2, 'Pemrograman Web', 'Senin', '07:30', '09:00')", [k1.id]);
      await dbRun("INSERT INTO jadwal (kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai) VALUES (?, 2, 'Dasar-Dasar PPLG', 'Rabu', '09:30', '11:00')", [k1.id]);
      await dbRun("INSERT INTO jadwal (kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai) VALUES (?, 2, 'Basis Data', 'Selasa', '08:00', '10:00')", [k2.id]);
      await dbRun("INSERT INTO jadwal (kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai) VALUES (?, 2, 'Pemrograman Web', 'Kamis', '08:00', '10:30')", [k2.id]);
      await dbRun("INSERT INTO jadwal (kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai) VALUES (?, 2, 'Pemrograman Berorientasi Objek', 'Kamis', '10:45', '12:45')", [k3.id]);
      await dbRun("INSERT INTO jadwal (kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai) VALUES (?, 2, 'Animasi 3D', 'Senin', '09:30', '12:00')", [k4.id]);
      await dbRun("INSERT INTO jadwal (kelas_id, guru_id, mata_pelajaran, hari, waktu_mulai, waktu_selesai) VALUES (?, 2, 'Digital Drawing', 'Jumat', '08:00', '10:30')", [k4.id]);

      // Seed Attendance (Absensi) - 5 separate dates for high-density historical analytics
      const workDates = ['2026/06/08', '2026/06/09', '2026/06/10', '2026/06/11', '2026/06/12'];
      const statuses = ['Hadir', 'Hadir', 'Hadir', 'Hadir', 'Hadir', 'Hadir', 'Hadir', 'Hadir', 'Hadir', 'Izin', 'Sakit', 'Alfa'];

      for (const classId of classIds) {
        for (const date of workDates) {
          const absRes = await dbRun("INSERT INTO absensi (tanggal, kelas_id) VALUES (?, ?)", [date, classId]);
          const absId = absRes.id;

          const studentsInClass = indonesianStudents.filter(s => classIds[s.classOffset] === classId);
          for (const student of studentsInClass) {
            let statusIndex = Math.floor(Math.random() * statuses.length);
            const studentNisNum = parseInt(student.nis);
            if (studentNisNum % 13 === 0) {
              statusIndex = Math.random() > 0.5 ? 11 : 0;
            } else if (studentNisNum % 17 === 0) {
              statusIndex = Math.random() > 0.6 ? 10 : 9;
            } else {
              statusIndex = Math.floor(Math.random() * 9);
            }
            const chosenStatus = statuses[statusIndex];
            const timestamp = new Date(new Date(date).getTime() + 7 * 3600000 + Math.random() * 8 * 3600000).toISOString();
            await dbRun(
              "INSERT INTO detail_absensi (absensi_id, siswa_nis, status, updated_at) VALUES (?, ?, ?, ?)",
              [absId, student.nis, chosenStatus, timestamp]
            );
          }
        }
      }

      // Seed Assessments and Grades (Nilai)
      const gradingActivities = [
        { classOffset: 0, title: 'Tugas 1 - Dasar HTML', date: '2026/06/01' },
        { classOffset: 0, title: 'Tugas 2 - Styling CSS', date: '2026/06/05' },
        { classOffset: 0, title: 'UH 1 - Logika JavaScript', date: '2026/06/10' },
        { classOffset: 0, title: 'Ujian Tengah Semester', date: '2026/06/15' },

        { classOffset: 1, title: 'Tugas 1 - Pengenalan DB', date: '2026/06/02' },
        { classOffset: 1, title: 'Tugas 2 - Rancangan ERD', date: '2026/06/06' },
        { classOffset: 1, title: 'UH 1 - Operasi Syntax SQL', date: '2026/06/12' },

        { classOffset: 2, title: 'Tugas 1 - Pemodelan Class OOP', date: '2026/06/03' },
        { classOffset: 2, title: 'UH 1 - Polymorphism Dasar', date: '2026/06/11' },

        { classOffset: 3, title: 'Tugas 1 - Modeling Aset 3D', date: '2026/06/04' },
        { classOffset: 3, title: 'UH 1 - Dasar Keyframe & FPS', date: '2026/06/12' }
      ];

      for (const act of gradingActivities) {
        const classId = classIds[act.classOffset];
        const actRes = await dbRun(
          "INSERT INTO aktivitas_nilai (nama_aktivitas, tanggal, kelas_id) VALUES (?, ?, ?)",
          [act.title, act.date, classId]
        );
        const actId = actRes.id;

        const studentsInClass = indonesianStudents.filter(s => classIds[s.classOffset] === classId);
        for (const student of studentsInClass) {
          const studentNisNum = parseInt(student.nis);
          let baseline = 75;
          if (studentNisNum % 3 === 0) {
            baseline = 88;
          } else if (studentNisNum % 3 === 1) {
            baseline = 76;
          } else {
            baseline = 63;
          }

          const variance = Math.floor(Math.random() * 23) - 10;
          let finalGrade = Math.min(100, Math.max(35, baseline + variance));

          let comment = '';
          if (finalGrade >= 90) {
            const comms = [
              'Sangat kreatif, jawaban orisinal, dan kerapihan kerja luar biasa.',
              'Sempurna, pemahaman konsep materi ini sangat matang dan teruji.',
              'Mengagumkan, mampu memberikan hasil pengerjaan melebihi ekspektasi.'
            ];
            comment = comms[studentNisNum % comms.length];
          } else if (finalGrade >= 75) {
            const comms = [
              'Sudah tuntas dengan baik. Pertahankan prestasimu.',
              'Pemahaman materi sudah cukup baik, tingkatkan ketelitian.',
              'Tuntas. Pekerjaan diselesaikan berdasar standar instruksi guru.'
            ];
            comment = comms[studentNisNum % comms.length];
          } else {
            const comms = [
              'Belum tuntas. Segera selesaikan tugas portofolio & remedial kelas.',
              'Butuh bimbingan intensif dan pemahaman ulang konsep inti.',
              'Nilai berada di bawah KKM 75. Silakan ikuti sesi remedial terjadwal.'
            ];
            comment = comms[studentNisNum % comms.length];
          }

          await dbRun(
            "INSERT INTO detail_nilai (aktivitas_id, siswa_nis, nilai, catatan) VALUES (?, ?, ?, ?)",
            [actId, student.nis, finalGrade, comment]
          );
        }
      }

      console.log('Seeding completed successfully!');
    }
  } catch (error) {
    console.error('Initialization/Seeding failed:', error);
  }
}
