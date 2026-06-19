package id.gup.sigup.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.google.gson.Gson

class LocalDatabaseHelper(context: Context) : SQLiteOpenHelper(context, DATABASE_NAME, null, DATABASE_VERSION) {

    companion object {
        private const val DATABASE_NAME = "sigup_local.db"
        private const val DATABASE_VERSION = 1

        // Table Names
        private const val TABLE_KELAS = "cached_kelas"
        private const val TABLE_SISWA = "cached_siswa"
        private const val TABLE_OFFLINE_QUEUE = "offline_sync_queue"

        // Common Column Names
        private const val KEY_ID = "id"

        // KELAS Table - Columns
        private const val KEY_NAMA_KELAS = "nama_kelas"
        private const val KEY_SEKOLAH = "sekolah"

        // SISWA Table - Columns
        private const val KEY_NIS = "nis"
        private const val KEY_NAMA_SISWA = "nama"
        private const val KEY_JK = "jenis_kelamin"
        private const val KEY_KELAS_ID = "kelas_id"
        private const val KEY_STATUS_AKTIF = "status_aktif"

        // OFFLINE QUEUE Table - Columns
        private const val KEY_TYPE = "type" // "absensi" or "nilai"
        private const val KEY_PAYLOAD = "payload"
        private const val KEY_CREATED_AT = "created_at"
    }

    override fun onCreate(db: SQLiteDatabase) {
        val createKelasTable = ("CREATE TABLE $TABLE_KELAS (" +
                "$KEY_ID INTEGER PRIMARY KEY," +
                "$KEY_NAMA_KELAS TEXT," +
                "$KEY_SEKOLAH TEXT)")
        
        val createSiswaTable = ("CREATE TABLE $TABLE_SISWA (" +
                "$KEY_NIS TEXT PRIMARY KEY," +
                "$KEY_NAMA_SISWA TEXT," +
                "$KEY_JK TEXT," +
                "$KEY_KELAS_ID INTEGER," +
                "$KEY_STATUS_AKTIF INTEGER)")

        val createQueueTable = ("CREATE TABLE $TABLE_OFFLINE_QUEUE (" +
                "$KEY_ID INTEGER PRIMARY KEY AUTOINCREMENT," +
                "$KEY_TYPE TEXT," +
                "$KEY_KELAS_ID INTEGER," +
                "$KEY_PAYLOAD TEXT," +
                "$KEY_CREATED_AT TEXT)")

        db.execSQL(createKelasTable)
        db.execSQL(createSiswaTable)
        db.execSQL(createQueueTable)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        db.execSQL("DROP TABLE IF EXISTS $TABLE_KELAS")
        db.execSQL("DROP TABLE IF EXISTS $TABLE_SISWA")
        db.execSQL("DROP TABLE IF EXISTS $TABLE_OFFLINE_QUEUE")
        onCreate(db)
    }

    // --- KELAS CACHING METHODS ---
    fun saveKelasList(classes: List<Kelas>) {
        val db = this.writableDatabase
        db.beginTransaction()
        try {
            db.delete(TABLE_KELAS, null, null)
            for (k in classes) {
                val values = ContentValues().apply {
                    put(KEY_ID, k.id)
                    put(KEY_NAMA_KELAS, k.nama_kelas)
                    put(KEY_SEKOLAH, k.sekolah)
                }
                db.insertWithOnConflict(TABLE_KELAS, null, values, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun getKelasList(): List<Kelas> {
        val list = mutableListOf<Kelas>()
        val db = this.readableDatabase
        val cursor = db.rawQuery("SELECT * FROM $TABLE_KELAS ORDER BY $KEY_NAMA_KELAS ASC", null)
        try {
            if (cursor.moveToFirst()) {
                do {
                    val id = cursor.getInt(cursor.getColumnIndexOrThrow(KEY_ID))
                    val nama = cursor.getString(cursor.getColumnIndexOrThrow(KEY_NAMA_KELAS))
                    val sekolah = cursor.getString(cursor.getColumnIndexOrThrow(KEY_SEKOLAH))
                    list.add(Kelas(id, nama, sekolah))
                } while (cursor.moveToNext())
            }
        } finally {
            cursor.close()
        }
        return list
    }

    // --- SISWA CACHING METHODS ---
    fun saveSiswaList(siswa: List<Siswa>, kelasId: Int) {
        val db = this.writableDatabase
        db.beginTransaction()
        try {
            // Delete only students within that class to keep current sync state clean
            db.delete(TABLE_SISWA, "$KEY_KELAS_ID = ?", arrayOf(kelasId.toString()))
            for (s in siswa) {
                val values = ContentValues().apply {
                    put(KEY_NIS, s.nis)
                    put(KEY_NAMA_SISWA, s.nama)
                    put(KEY_JK, s.jenis_kelamin)
                    put(KEY_KELAS_ID, s.kelas_id)
                    put(KEY_STATUS_AKTIF, s.status_aktif)
                }
                db.insertWithOnConflict(TABLE_SISWA, null, values, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun getSiswaList(kelasId: Int): List<Siswa> {
        val list = mutableListOf<Siswa>()
        val db = this.readableDatabase
        val cursor = db.rawQuery("SELECT * FROM $TABLE_SISWA WHERE $KEY_KELAS_ID = ? ORDER BY $KEY_NAMA_SISWA ASC", arrayOf(kelasId.toString()))
        try {
            if (cursor.moveToFirst()) {
                do {
                    val nis = cursor.getString(cursor.getColumnIndexOrThrow(KEY_NIS))
                    val nama = cursor.getString(cursor.getColumnIndexOrThrow(KEY_NAMA_SISWA))
                    val jk = cursor.getString(cursor.getColumnIndexOrThrow(KEY_JK))
                    val kid = cursor.getInt(cursor.getColumnIndexOrThrow(KEY_KELAS_ID))
                    val status = cursor.getInt(cursor.getColumnIndexOrThrow(KEY_STATUS_AKTIF))
                    list.add(Siswa(nis, nama, jk, kid, status))
                } while (cursor.moveToNext())
            }
        } finally {
            cursor.close()
        }
        return list
    }

    // --- OFFLINE QUEUE METHODS ---
    fun enqueueSyncItem(type: String, kelasId: Int, payload: Any) {
        val db = this.writableDatabase
        val payloadJson = Gson().toJson(payload)
        val values = ContentValues().apply {
            put(KEY_TYPE, type)
            put(KEY_KELAS_ID, kelasId)
            put(KEY_PAYLOAD, payloadJson)
            put(KEY_CREATED_AT, java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.getDefault()).format(java.util.Date()))
        }
        db.insert(TABLE_OFFLINE_QUEUE, null, values)
    }

    fun getQueueItems(): List<OfflineSyncQueueItem> {
        val items = mutableListOf<OfflineSyncQueueItem>()
        val db = this.readableDatabase
        val cursor = db.rawQuery("SELECT * FROM $TABLE_OFFLINE_QUEUE ORDER BY $KEY_ID ASC", null)
        try {
            if (cursor.moveToFirst()) {
                do {
                    val id = cursor.getInt(cursor.getColumnIndexOrThrow(KEY_ID))
                    val type = cursor.getString(cursor.getColumnIndexOrThrow(KEY_TYPE))
                    val kelasId = cursor.getInt(cursor.getColumnIndexOrThrow(KEY_KELAS_ID))
                    val payload = cursor.getString(cursor.getColumnIndexOrThrow(KEY_PAYLOAD))
                    val createdAt = cursor.getString(cursor.getColumnIndexOrThrow(KEY_CREATED_AT))
                    items.add(OfflineSyncQueueItem(id, type, kelasId, payload, createdAt))
                } while (cursor.moveToNext())
            }
        } finally {
            cursor.close()
        }
        return items
    }

    fun removeQueueItem(id: Int) {
        val db = this.writableDatabase
        db.delete(TABLE_OFFLINE_QUEUE, "$KEY_ID = ?", arrayOf(id.toString()))
    }
}
