package id.gup.sigup.data

import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.*

interface ApiService {

    @POST("api/auth/login")
    suspend fun login(
        @Body request: LoginRequest
    ): Response<Pengguna>

    @GET("api/stats")
    suspend fun getStats(): Response<Stats>

    @GET("api/kelas")
    suspend fun getKelas(): Response<List<Kelas>>

    @POST("api/kelas")
    suspend fun createKelas(
        @Body request: Map<String, String> // e.g. ["nama_kelas": "X IPA 1", "sekolah": "SMK Ibu"]
    ): Response<Kelas>

    @GET("api/siswa/{kelas_id}")
    suspend fun getSiswa(
        @Path("kelas_id") kelasId: Int
    ): Response<List<Siswa>>

    @POST("api/siswa")
    suspend fun createSiswa(
        @Body request: Siswa
    ): Response<StatusResponse>

    @PUT("api/siswa/{nis}/status")
    suspend fun updateSiswaStatus(
        @Path("nis") nis: String,
        @Body body: Map<String, Int> // e.g. ["status_aktif": 1]
    ): Response<StatusResponse>

    @GET("api/jadwal")
    suspend fun getJadwal(): Response<List<Jadwal>>

    @POST("api/absensi")
    suspend fun saveAbsensi(
        @Body request: AbsensiRequest
    ): Response<StatusResponse>

    @POST("api/nilai")
    suspend fun saveNilai(
        @Body request: NilaiRequest
    ): Response<StatusResponse>

    @GET("api/nilai-history/{kelas_id}")
    suspend fun getNilaiHistory(
        @Path("kelas_id") kelasId: Int
    ): Response<List<NilaiHistoryAndroid>>

    @GET("api/nilai-detail/{aktivitas_id}")
    suspend fun getNilaiDetail(
        @Path("aktivitas_id") aktivitasId: Int
    ): Response<List<NilaiDetailAndroid>>

    @PUT("api/nilai/{aktivitas_id}")
    suspend fun updateNilai(
        @Path("aktivitas_id") aktivitasId: Int,
        @Body request: NilaiRequest
    ): Response<StatusResponse>

    @GET("api/absensi-history/{kelas_id}")
    suspend fun getAbsensiHistory(
        @Path("kelas_id") kelasId: Int
    ): Response<List<AbsensiHistoryAndroid>>

    @GET("api/absensi-detail/{absensi_id}")
    suspend fun getAbsensiDetail(
        @Path("absensi_id") absensiId: Int
    ): Response<List<AbsensiDetailAndroid>>

    companion object {
        private var instance: ApiService? = null
        private var currentBaseUrl: String? = null
        var tokenProvider: () -> String? = { null }

        private fun sanitizeUrl(url: String): String {
            var trimmed = url.trim()
            if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
                trimmed = "https://$trimmed"
            }
            return try {
                val parsedUrl = java.net.URL(trimmed)
                val portStr = if (parsedUrl.port != -1) ":${parsedUrl.port}" else ""
                val origin = "${parsedUrl.protocol}://${parsedUrl.host}$portStr"
                if (origin.endsWith("/")) origin else "$origin/"
            } catch (e: Exception) {
                if (trimmed.endsWith("/")) trimmed else "$trimmed/"
            }
        }

        fun getInstance(baseUrl: String): ApiService {
            val cleanUrl = sanitizeUrl(baseUrl)
            synchronized(this) {
                if (instance == null || currentBaseUrl != cleanUrl) {
                    val okHttpClient = okhttp3.OkHttpClient.Builder()
                        .addInterceptor { chain ->
                            val original = chain.request()
                            val requestBuilder = original.newBuilder()
                            tokenProvider()?.let { token ->
                                if (token.isNotBlank()) {
                                    requestBuilder.header("Authorization", "Bearer $token")
                                }
                            }
                            chain.proceed(requestBuilder.build())
                        }
                        .build()

                    val retrofit = Retrofit.Builder()
                        .baseUrl(cleanUrl)
                        .client(okHttpClient)
                        .addConverterFactory(GsonConverterFactory.create())
                        .build()
                    instance = retrofit.create(ApiService::class.java)
                    currentBaseUrl = cleanUrl
                }
                return instance!!
            }
        }

        // Force recreate client when Base URL is modified by the user
        fun resetInstance(baseUrl: String): ApiService {
            return getInstance(baseUrl)
        }
    }
}
