package id.gup.sigup.data

import com.google.gson.annotations.SerializedName

data class Pengguna(
    val id: Int,
    val username: String,
    val nama: String,
    val role: String,
    val token: String? = null
)

data class LoginRequest(
    val username: String,
    val password: String
)

data class Kelas(
    val id: Int,
    val nama_kelas: String,
    val sekolah: String
)

data class Siswa(
    val nis: String,
    val nama: String,
    val jenis_kelamin: String,
    val kelas_id: Int,
    val status_aktif: Int = 1
)

data class Jadwal(
    val id: Int,
    val kelas_id: Int,
    val guru_id: Int,
    val mata_pelajaran: String,
    val hari: String,
    val waktu_mulai: String,
    val waktu_selesai: String,
    val nama_kelas: String?,
    val nama_guru: String?
)

data class Stats(
    val total_kelas: Int,
    val total_siswa: Int,
    val total_l: Int,
    val total_p: Int,
    val total_absensi: Int,
    val rata_rata_nilai: Double,
    val persen_remedial: Int,
    val total_remedial: Int
)

data class AbsensiRecord(
    val nis: String,
    val status: String, // Hadir, Izin, Sakit, Alfa
    val updated_at: String? = null
)

data class AbsensiRequest(
    val kelas_id: Int,
    val tanggal: String,
    val records: List<AbsensiRecord>
)

data class NilaiRecord(
    val nis: String,
    val nilai: Double,
    val catatan: String = ""
)

data class NilaiRequest(
    val kelas_id: Int,
    val nama_aktivitas: String,
    val tanggal: String,
    val kkm: Int,
    val records: List<NilaiRecord>
)

data class StatusResponse(
    val message: String
)

data class OfflineSyncQueueItem(
    val id: Int,
    val type: String, // "absensi" or "nilai"
    val kelasId: Int,
    val payloadJson: String, // Stringified AbsensiRequest or NilaiRequest
    val createdAt: String
)

data class NilaiHistoryAndroid(
    val id: Int,
    val nama_aktivitas: String,
    val tanggal: String,
    val kkm: Int?,
    val rata_rata: Double,
    val count_remedial: Int,
    val total_siswa: Int
)

data class NilaiDetailAndroid(
    val id: Int,
    val siswa_nis: String,
    val nama: String,
    val jenis_kelamin: String,
    val nilai: Double,
    val catatan: String
)

data class AbsensiHistoryAndroid(
    val id: Int,
    val tanggal: String,
    val count_hadir: Int,
    val count_izin: Int,
    val count_sakit: Int,
    val count_alfa: Int,
    val total_siswa: Int
)

data class AbsensiDetailAndroid(
    val id: Int,
    val siswa_nis: String,
    val nama: String,
    val jenis_kelamin: String,
    val status: String,
    val updated_at: String?
)
