package id.gup.sigup

import android.content.Context
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.gson.Gson
import id.gup.sigup.data.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    private lateinit var dbHelper: LocalDatabaseHelper

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        dbHelper = LocalDatabaseHelper(this)

        setContent {
            val context = LocalContext.current
            val sharedPref = remember { context.getSharedPreferences("sigup_prefs", Context.MODE_PRIVATE) }
            var isDark by remember { 
                mutableStateOf(sharedPref.getString("sigup_theme", "dark") == "dark") 
            }

            SiGupAppTheme(isDark = isDark) {
                MainScreenHost(
                    dbHelper = dbHelper,
                    isDark = isDark,
                    onToggleTheme = {
                        val newDark = !isDark
                        isDark = newDark
                        sharedPref.edit().putString("sigup_theme", if (newDark) "dark" else "light").apply()
                    }
                )
            }
        }
    }
}

// --- VISUAL PALETTE matching the slate/blue branding of SiGup ---
@Composable
fun SiGupAppTheme(isDark: Boolean = true, content: @Composable () -> Unit) {
    val colors = if (isDark) {
        darkColorScheme(
            primary = Color(0xFF3B82F6), // Accent Blue 600
            onPrimary = Color.White,
            secondary = Color(0xFF10B981), // Emerald 500
            background = Color(0xFF0B0E14), // Deep Charcoal Base
            surface = Color(0xFF0F1219), // Secondary Panel Background
            onBackground = Color(0xFFE2E8F0), // Slate Light
            onSurface = Color(0xFFF1F5F9),
            outline = Color(0xFF1E293B),
            error = Color(0xFFEF4444)
        )
    } else {
        lightColorScheme(
            primary = Color(0xFF2563EB), // Accent Blue 600 (Solid blue-600)
            onPrimary = Color.White,
            secondary = Color(0xFF059669), // Emerald 600
            background = Color(0xFFF1F5F9), // Slate 100 Base
            surface = Color(0xFFFFFFFF), // White Panel Background
            onBackground = Color(0xFF1F2937), // Gray 800
            onSurface = Color(0xFF1F2937),
            outline = Color(0xFFCBD5E1),
            error = Color(0xFFDC2626)
        )
    }

    MaterialTheme(
        colorScheme = colors,
        typography = Typography(),
        content = content
    )
}

// --- CENTRAL STATE CONTROLLER AND NAVIGATOR ---
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MainScreenHost(
    dbHelper: LocalDatabaseHelper,
    isDark: Boolean,
    onToggleTheme: () -> Unit
) {
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    // Shared Preferences for Persistence
    val sharedPref = remember { context.getSharedPreferences("sigup_prefs", Context.MODE_PRIVATE) }
    
    // Server configurations
    var serverUrl by remember { 
        mutableStateOf(sharedPref.getString("server_url", "https://ais-dev-txhrmelkltiunypfalgwxn-1025084448654.asia-southeast1.run.app") ?: "") 
    }
    var currentUser by remember { 
        mutableStateOf<Pengguna?>(
            sharedPref.getString("user_json", null)?.let {
                try { Gson().fromJson(it, Pengguna::class.java) } catch (e: Exception) { null }
            }
        ) 
    }

    // Active Views: "beranda", "kelas", "absensi", "nilai", "sync"
    var currentTab by remember { mutableStateOf("beranda") }
    
    // Dynamic lists of cached or requested items
    var classes by remember { mutableStateOf<List<Kelas>>(dbHelper.getKelasList()) }
    var schedules by remember { mutableStateOf<List<Jadwal>>(emptyList()) }
    var stats by remember { mutableStateOf<Stats?>(null) }
    var offlineQueueCount by remember { mutableStateOf(dbHelper.getQueueItems().size) }
    var selectedClassIdForSiswaList by remember { mutableStateOf<Int?>(null) }
    var selectedClassNameForSiswaList by remember { mutableStateOf("") }

    // API triggers
    val apiService = remember(serverUrl) {
        if (serverUrl.isNotBlank()) ApiService.getInstance(serverUrl) else null
    }

    // Function to reload statistics and classes from backend (if online), falling back to LocalCache
    val loadDashboardData = suspend {
        if (apiService != null) {
            try {
                // Fetch stats
                val statsRes = apiService.getStats()
                if (statsRes.isSuccessful) {
                    stats = statsRes.body()
                }

                // Fetch classes & cache
                val classesRes = apiService.getKelas()
                if (classesRes.isSuccessful) {
                    val list = classesRes.body() ?: emptyList()
                    classes = list
                    dbHelper.saveKelasList(list)
                }

                // Fetch schedules
                val schedulesRes = apiService.getJadwal()
                if (schedulesRes.isSuccessful) {
                    schedules = schedulesRes.body() ?: emptyList()
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    Toast.makeText(context, "Mode Offline: Memuat data dari cache", Toast.LENGTH_SHORT).show()
                }
                // Fetch cached classes
                classes = dbHelper.getKelasList()
            }
            // Sync offline queue badge count
            offlineQueueCount = dbHelper.getQueueItems().size
        }
    }

    // Execute Initial Load
    LaunchedEffect(currentUser, serverUrl) {
        id.gup.sigup.data.ApiService.tokenProvider = { currentUser?.token }
        if (currentUser != null) {
            loadDashboardData()
        }
    }

    if (currentUser == null) {
        // Render Login Gateway Screen
        LoginScreen(
            initialServerUrl = serverUrl,
            onLoginSuccess = { user, finalUrl ->
                serverUrl = finalUrl
                currentUser = user
                sharedPref.edit().apply {
                    putString("server_url", finalUrl)
                    putString("user_json", Gson().toJson(user))
                    apply()
                }
                // Reset Retrofit client instance for safety
                ApiService.resetInstance(finalUrl)
                Toast.makeText(context, "Selamat datang, ${user.nama}!", Toast.LENGTH_LONG).show()
            }
        )
    } else {
        val headerTitle = when (currentTab) {
            "beranda" -> "BERANDA"
            "absensi" -> "ABSENSI"
            "nilai" -> "NILAI"
            "sync" -> "SINKRONISASI"
            "profil" -> "PROFIL GURU"
            else -> "SiGup"
        }

        val headerSub = when (currentTab) {
            "beranda" -> "Selamat bertugas kembali, Guru!"
            "absensi" -> "Memantau presensi harian kelas bimbingan"
            "nilai" -> "Penilaian tuntas dengan pengaturan KKM"
            "sync" -> "Item tertunda yang disimpan saat luring"
            "profil" -> "Detail akun pengajar dan ringkasan akademik"
            else -> ""
        }

        Scaffold(
            topBar = {
                TopAppBar(
                    navigationIcon = {
                        Box(
                            modifier = Modifier
                                .padding(start = 12.dp, end = 4.dp)
                                .size(38.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(Color(0xFF3B82F6).copy(alpha = 0.15f))
                                .border(0.5.dp, Color(0xFF3B82F6).copy(alpha = 0.3f), RoundedCornerShape(10.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Filled.School,
                                contentDescription = "School Academic Logo",
                                tint = Color(0xFF3B82F6),
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    },
                    title = {
                        Column {
                            Text(
                                headerTitle,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            if (headerSub.isNotEmpty()) {
                                Text(
                                    headerSub,
                                    fontSize = 11.sp,
                                    color = if (isDark) Color.Gray else Color.DarkGray
                                )
                            }
                        }
                    },
                    actions = {
                        if (offlineQueueCount > 0) {
                            IconButton(onClick = { currentTab = "sync" }) {
                                Box(contentAlignment = Alignment.TopEnd) {
                                    Icon(
                                        imageVector = Icons.Filled.CloudUpload,
                                        contentDescription = "Sync Offline",
                                        tint = Color(0xFFF59E0B)
                                    )
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(CircleShape)
                                            .background(Color.Red)
                                    )
                                }
                            }
                        }
                        IconButton(onClick = onToggleTheme) {
                            Icon(
                                imageVector = if (isDark) Icons.Filled.WbSunny else Icons.Filled.NightsStay,
                                contentDescription = "Toggle Theme Mode",
                                tint = if (isDark) Color(0xFFF59E0B) else Color(0xFF2563EB)
                            )
                        }
                        IconButton(onClick = {
                            coroutineScope.launch {
                                loadDashboardData()
                                Toast.makeText(context, "Statistik diperbarui", Toast.LENGTH_SHORT).show()
                            }
                        }) {
                            Icon(Icons.Filled.Refresh, "Refresh stats", tint = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f))
                        }
                        IconButton(onClick = {
                            currentUser = null
                            sharedPref.edit().remove("user_json").apply()
                            Toast.makeText(context, "Sesi diselesaikan", Toast.LENGTH_SHORT).show()
                        }) {
                            Icon(Icons.Filled.ExitToApp, "Keluar", tint = Color(0xFFEF4444))
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    ),
                    modifier = Modifier.border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(0.dp))
                )
            },
            bottomBar = {
                NavigationBar(
                    containerColor = MaterialTheme.colorScheme.surface,
                    tonalElevation = 8.dp,
                    modifier = Modifier.border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(0.dp))
                ) {
                    val tabs = listOf(
                        Triple("beranda", "BERANDA", Icons.Filled.Home),
                        Triple("absensi", "ABSENSI", Icons.Filled.CheckCircle),
                        Triple("nilai", "NILAI", Icons.Filled.Star),
                        Triple("profil", "PROFIL", Icons.Filled.Person)
                    )

                    tabs.forEach { (tabId, label, icon) ->
                        val selected = currentTab == tabId
                        NavigationBarItem(
                            selected = selected,
                            onClick = {
                                selectedClassIdForSiswaList = null // reset nested list
                                currentTab = tabId
                                offlineQueueCount = dbHelper.getQueueItems().size
                            },
                            icon = { Icon(icon, contentDescription = label) },
                            label = { Text(label, fontSize = 10.sp) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = MaterialTheme.colorScheme.primary,
                                selectedTextColor = MaterialTheme.colorScheme.primary,
                                unselectedIconColor = if (isDark) Color.Gray else Color.DarkGray,
                                unselectedTextColor = if (isDark) Color.Gray else Color.DarkGray,
                                indicatorColor = if (isDark) Color(0xFF1E293B) else Color(0xFFE2E8F0)
                            )
                        )
                    }
                }
            },
            containerColor = MaterialTheme.colorScheme.background
        ) { paddingValues ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues)
                    .background(MaterialTheme.colorScheme.background)
            ) {
                when (currentTab) {
                    "beranda" -> DashboardView(
                        stats = stats,
                        schedules = schedules,
                        classes = classes,
                        apiService = apiService,
                        dbHelper = dbHelper,
                        unsyncedCount = offlineQueueCount,
                        currentUser = currentUser!!,
                        onNavigateToSync = { currentTab = "sync" },
                        selectedClassId = selectedClassIdForSiswaList,
                        selectedClassName = selectedClassNameForSiswaList,
                        onClassSelected = { id, name ->
                            selectedClassIdForSiswaList = id
                            selectedClassNameForSiswaList = name
                        }
                    )
                    "absensi" -> AbsensiInputView(classes, apiService, dbHelper) {
                        offlineQueueCount = dbHelper.getQueueItems().size
                    }
                    "nilai" -> NilaiInputView(classes, apiService, dbHelper) {
                        offlineQueueCount = dbHelper.getQueueItems().size
                    }
                    "profil" -> ProfilView(
                        currentUser = currentUser!!,
                        stats = stats,
                        classes = classes,
                        serverUrl = serverUrl,
                        unsyncedCount = offlineQueueCount,
                        onNavigateToSync = { currentTab = "sync" },
                        onLogout = {
                            currentUser = null
                            sharedPref.edit().remove("user_json").apply()
                            Toast.makeText(context, "Sesi diselesaikan", Toast.LENGTH_SHORT).show()
                        }
                    )
                    "sync" -> LocalSyncView(dbHelper, apiService) {
                        offlineQueueCount = dbHelper.getQueueItems().size
                        coroutineScope.launch { loadDashboardData() }
                    }
                }
            }
        }
    }
}

// --- SUB-SCREEN: LOGIN CONTROLLER ---
@Composable
fun LoginScreen(
    initialServerUrl: String,
    onLoginSuccess: (Pengguna, String) -> Unit
) {
    var serverUrl by remember { mutableStateOf(initialServerUrl) }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(MaterialTheme.colorScheme.surface, MaterialTheme.colorScheme.background)
                )
            ),
        contentAlignment = Alignment.Center
    ) {
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BoxBorder()
        ) {
            Column(
                modifier = Modifier
                    .padding(24.dp)
                    .verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // Branding Icon
                Box(
                    modifier = Modifier
                        .size(60.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Filled.School,
                        "Logo",
                        modifier = Modifier.size(36.dp),
                        tint = MaterialTheme.colorScheme.primary
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))
                Text("SiGup - Sistem Guru Pintar", fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onSurface)
                Text("Gerbang Aplikasi Android Terintegrasi Server", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f), textAlign = TextAlign.Center)

                Spacer(modifier = Modifier.height(24.dp))

                // Server URL Setup (Important for isolated environments!)
                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    label = { Text("URL Server Sekolah", fontSize = 12.sp) },
                    placeholder = { Text("https://host-api...") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    colors = TextFieldsColors()
                )

                Spacer(modifier = Modifier.height(12.dp))

                // Username input
                OutlinedTextField(
                    value = username,
                    onValueChange = { username = it },
                    label = { Text("Username", fontSize = 12.sp) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    colors = TextFieldsColors()
                )

                Spacer(modifier = Modifier.height(12.dp))

                // Password input
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text("Password", fontSize = 12.sp) },
                    modifier = Modifier.fillMaxWidth(),
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    singleLine = true,
                    colors = TextFieldsColors()
                )

                Spacer(modifier = Modifier.height(24.dp))

                Button(
                    onClick = {
                        if (serverUrl.isBlank() || username.isBlank() || password.isBlank()) {
                            Toast.makeText(context, "Sertakan alamat server, username, dan sandi", Toast.LENGTH_SHORT).show()
                            return@Button
                        }
                        loading = true
                        coroutineScope.launch {
                            try {
                                val api = ApiService.getInstance(serverUrl)
                                val response = api.login(LoginRequest(username.trim(), password.trim()))
                                if (response.isSuccessful && response.body() != null) {
                                    onLoginSuccess(response.body()!!, serverUrl.trim())
                                } else {
                                    Toast.makeText(context, "Sandi salah atau pengguna tidak terdaftar di database server.", Toast.LENGTH_LONG).show()
                                }
                            } catch (e: Exception) {
                                Toast.makeText(context, "Gagal terhubung dengan server: ${e.localizedMessage}", Toast.LENGTH_LONG).show()
                            } finally {
                                loading = false
                            }
                        }
                    },
                    enabled = !loading,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary, contentColor = Color.White)
                ) {
                    if (loading) {
                        CircularProgressIndicator(color = Color.White, modifier = Modifier.size(24.dp))
                    } else {
                        Text("Masuk", fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

// --- SUB-SCREEN: BERANDA / DASHBOARD ---
@Composable
fun DashboardView(
    stats: Stats?,
    schedules: List<Jadwal>,
    classes: List<Kelas>,
    apiService: ApiService?,
    dbHelper: LocalDatabaseHelper,
    unsyncedCount: Int,
    currentUser: Pengguna,
    onNavigateToSync: () -> Unit,
    selectedClassId: Int?,
    selectedClassName: String,
    onClassSelected: (Int?, String) -> Unit
) {
    var activeSubTab by remember { mutableStateOf("sekolah") }
    val scrollState = rememberScrollState()
    val isScrollingEnabled = activeSubTab == "sekolah" || (activeSubTab == "kelas" && selectedClassId == null)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
            .then(if (isScrollingEnabled) Modifier.verticalScroll(scrollState) else Modifier)
    ) {
        // Upper Segment Tab Row Selector (copied from modern web version)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 16.dp)
                .background(Color(0xFF161B22), RoundedCornerShape(16.dp))
                .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
                .padding(6.dp)
        ) {
            val selected1 = activeSubTab == "sekolah"
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (selected1) Color(0xFF3B82F6) else Color.Transparent)
                    .clickable { activeSubTab = "sekolah" }
                    .padding(vertical = 12.dp),
                contentAlignment = Alignment.Center
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                    Icon(
                        imageVector = Icons.Filled.School,
                        contentDescription = null,
                        tint = if (selected1) Color.White else Color(0xFF94A3B8),
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        "INFORMASI SEKOLAH",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (selected1) Color.White else Color(0xFF94A3B8)
                    )
                }
            }

            val selected2 = activeSubTab == "kelas"
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (selected2) Color(0xFF3B82F6) else Color.Transparent)
                    .clickable { activeSubTab = "kelas" }
                    .padding(vertical = 12.dp),
                contentAlignment = Alignment.Center
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                    Icon(
                        imageVector = Icons.Filled.Layers,
                        contentDescription = null,
                        tint = if (selected2) Color.White else Color(0xFF94A3B8),
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        "MANAJEMEN KELAS (${classes.size})",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (selected2) Color.White else Color(0xFF94A3B8)
                    )
                }
            }
        }

        if (activeSubTab == "sekolah") {
            // Welcome and Alert about offline records
            if (unsyncedCount > 0) {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 16.dp)
                        .clickable { onNavigateToSync() },
                    colors = CardDefaults.cardColors(containerColor = Color(0x27D97706)),
                    border = BoxBorder(Color(0xFFD97706))
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Filled.Warning, "Offline pending", tint = Color(0xFFD97706), modifier = Modifier.size(24.dp))
                        Spacer(modifier = Modifier.width(12.dp))
                        Column {
                            Text("Rekaman Offline Tertunda", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Color(0xFFD97706))
                            Text("Terdapat $unsyncedCount tugas/absensi offline. Tap disini untuk sinkronisasi.", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f))
                        }
                    }
                }
            }

            // Sistem Sekolah Aktif Gradient Card (matching web CSS)
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 16.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF161B22)),
                border = BoxBorder(Color(0xFF3B82F6).copy(alpha = 0.3f)),
                shape = RoundedCornerShape(24.dp)
            ) {
                Column(modifier = Modifier.padding(20.dp)) {
                    Box(
                        modifier = Modifier
                            .background(Color(0xFF1E3A8A).copy(alpha = 0.4f), RoundedCornerShape(100.dp))
                            .border(0.5.dp, Color(0xFF3B82F6).copy(alpha = 0.4f), RoundedCornerShape(100.dp))
                            .padding(horizontal = 12.dp, vertical = 4.dp)
                    ) {
                        Text(
                            "SISTEM SEKOLAH AKTIF",
                            fontSize = 9.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFF60A5FA)
                        )
                    }

                    Spacer(modifier = Modifier.height(14.dp))
                    Text(
                        "SMK Ibu",
                        fontSize = 22.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = Color.White
                    )
                    Text(
                        "Platform Manajemen Absensi & Nilai Praktis Khusus Guru",
                        fontSize = 13.sp,
                        color = Color(0xFF94A3B8)
                    )

                    Spacer(modifier = Modifier.height(18.dp))
                    Divider(color = Color(0xFF1E293B), thickness = 1.dp)
                    Spacer(modifier = Modifier.height(18.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .background(Color(0xFF0F1219), RoundedCornerShape(16.dp))
                                .border(0.5.dp, Color(0xFF1E293B), RoundedCornerShape(16.dp))
                                .padding(12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                "TOTAL KELAS",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF64748B)
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                "${classes.size}",
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Black,
                                color = Color(0xFF60A5FA)
                            )
                        }

                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .background(Color(0xFF0F1219), RoundedCornerShape(16.dp))
                                .border(0.5.dp, Color(0xFF1E293B), RoundedCornerShape(16.dp))
                                .padding(12.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                "IDENTITAS INSTANSI",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF64748B)
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                "SMK IBU",
                                fontSize = 12.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Black,
                                color = Color(0xFFCBD5E1)
                            )
                        }
                    }
                }
            }

            // Personalized Schedule Card ("Jadwal Mengajar Saya")
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF161B22)),
                border = BoxBorder(Color(0xFF1E293B)),
                shape = RoundedCornerShape(24.dp)
            ) {
                Column(modifier = Modifier.padding(20.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Filled.DateRange,
                                contentDescription = null,
                                tint = Color(0xFF10B981),
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                "Jadwal Mengajar Saya",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color.White
                            )
                        }

                        val activeSchedulesCount = schedules.filter {
                            currentUser.role == "admin" || it.guru_id == currentUser.id
                        }.size

                        Box(
                            modifier = Modifier
                                .background(Color(0xFF0F1219), RoundedCornerShape(8.dp))
                                .border(0.5.dp, Color(0xFF10B981).copy(alpha = 0.2f), RoundedCornerShape(8.dp))
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Text(
                                "$activeSchedulesCount SESI BELAJAR",
                                fontSize = 9.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF34D399)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = if (currentUser.role == "admin")
                            "Menampilkan seluruh pemetaan mata pelajaran aktif di SMK Ibu."
                        else
                            "Menampilkan jadwal mengajar terdaftar untuk guru bernama ${currentUser.nama}.",
                        fontSize = 11.sp,
                        color = Color(0xFF94A3B8)
                    )

                    Spacer(modifier = Modifier.height(16.dp))

                    val filteredSchedules = schedules.filter {
                        currentUser.role == "admin" || it.guru_id == currentUser.id
                    }

                    if (filteredSchedules.isEmpty()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(100.dp)
                                .border(0.5.dp, Color(0xFF1E293B), RoundedCornerShape(16.dp))
                                .background(Color(0xFF0F1219)),
                            contentAlignment = Alignment.Center
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(16.dp)) {
                                Text("Tidak Ada Jadwal Mengajar Terdaftar", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color(0xFF94A3B8))
                                Spacer(modifier = Modifier.height(2.dp))
                                Text("Harap hubungi Administrator untuk pemetaan.", fontSize = 9.sp, color = Color(0xFF475569), textAlign = TextAlign.Center)
                            }
                        }
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            filteredSchedules.forEach { s ->
                                Card(
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = CardDefaults.cardColors(containerColor = Color(0xFF0F1219)),
                                    border = BoxBorder(Color(0xFF1E293B)),
                                    shape = RoundedCornerShape(16.dp)
                                ) {
                                    Column(modifier = Modifier.padding(14.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .background(Color(0xFF1E3A8A).copy(alpha = 0.4f), RoundedCornerShape(6.dp))
                                                    .border(0.5.dp, Color(0xFF3B82F6).copy(alpha = 0.2f), RoundedCornerShape(6.dp))
                                                    .padding(horizontal = 6.dp, vertical = 2.dp)
                                            ) {
                                                Text(
                                                    s.hari.uppercase(),
                                                    fontSize = 9.sp,
                                                    fontFamily = FontFamily.Monospace,
                                                    fontWeight = FontWeight.Black,
                                                    color = Color(0xFF60A5FA)
                                                )
                                            }

                                            Text(
                                                "${s.waktu_mulai} - ${s.waktu_selesai}",
                                                fontSize = 11.sp,
                                                fontFamily = FontFamily.Monospace,
                                                fontWeight = FontWeight.Bold,
                                                color = Color(0xFF10B981)
                                            )
                                        }

                                        Spacer(modifier = Modifier.height(10.dp))
                                        Text(
                                            s.mata_pelajaran,
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                            color = Color.White
                                        )
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.padding(top = 4.dp)
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(6.dp)
                                                    .clip(CircleShape)
                                                    .background(Color(0xFF6366F1))
                                            )
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text(
                                                "Kelas: ${s.nama_kelas ?: "Kelas"}",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = Color(0xFF818CF8)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else {
            // "kelas" subtab content inside Beranda (dual-tab layout)
            if (selectedClassId != null) {
                SiswaListView(
                    classId = selectedClassId,
                    className = selectedClassName,
                    apiService = apiService,
                    dbHelper = dbHelper,
                    onBack = { onClassSelected(null, "") }
                )
            } else {
                Text("Daftar Kelas Bimbingan", fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                Text("Klik pada kelas untuk melihat and memperbarui daftar siswa", fontSize = 11.sp, color = Color.Gray)
                Spacer(modifier = Modifier.height(14.dp))

                if (classes.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(140.dp)
                            .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp)),
                        contentAlignment = Alignment.Center
                    ) {
                        Text("Belum ada kelas yang terdaftar.", color = Color.Gray, fontSize = 12.sp)
                    }
                } else {
                    val chunkedClasses = classes.chunked(2)
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        chunkedClasses.forEach { pairOfClasses ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                pairOfClasses.forEach { k ->
                                    Card(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(90.dp)
                                            .clickable { onClassSelected(k.id, k.nama_kelas) },
                                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                        border = BoxBorder()
                                    ) {
                                        Column(
                                            modifier = Modifier
                                                .fillMaxSize()
                                                .padding(12.dp),
                                            verticalArrangement = Arrangement.Center
                                        ) {
                                            Text(k.nama_kelas, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                                            Text(k.sekolah, fontSize = 11.sp, color = Color.Gray)
                                        }
                                    }
                                }
                                if (pairOfClasses.size < 2) {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProfilView(
    currentUser: Pengguna,
    stats: Stats?,
    classes: List<Kelas>,
    serverUrl: String,
    unsyncedCount: Int,
    onNavigateToSync: () -> Unit,
    onLogout: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Teacher Identifier Card
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BoxBorder(MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
            shape = RoundedCornerShape(24.dp)
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // Large initial circle avatar
                Box(
                    modifier = Modifier
                        .size(80.dp)
                        .clip(CircleShape)
                        .background(Color(0xFF3B82F6).copy(alpha = 0.15f))
                        .border(1.5.dp, Color(0xFF3B82F6), CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = if (currentUser.nama.isNotEmpty()) currentUser.nama.substring(0, 1).uppercase() else "G",
                        fontSize = 32.sp,
                        fontWeight = FontWeight.Black,
                        color = Color(0xFF60A5FA)
                    )
                }

                Spacer(modifier = Modifier.height(14.dp))

                Text(
                    text = currentUser.nama,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center
                )

                Spacer(modifier = Modifier.height(6.dp))

                Box(
                    modifier = Modifier
                        .background(Color(0xFF10B981).copy(alpha = 0.15f), RoundedCornerShape(100.dp))
                        .border(0.5.dp, Color(0xFF10B981).copy(alpha = 0.3f), RoundedCornerShape(100.dp))
                        .padding(horizontal = 12.dp, vertical = 3.dp)
                ) {
                    Text(
                        text = if (currentUser.role == "admin") "ADMINISTRATOR" else "GURU BIMBINGAN",
                        fontSize = 9.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF10B981)
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))
                Divider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f), thickness = 0.5.dp)
                Spacer(modifier = Modifier.height(16.dp))

                // Detail fields
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("NIP / KODE GURU", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                    Text("NIP. 198506122010121003", fontSize = 11.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                }
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("USERNAME", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                    Text(currentUser.username, fontSize = 11.sp, fontFamily = FontFamily.Monospace, color = MaterialTheme.colorScheme.onSurface)
                }
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("EMAIL INSTANSI", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                    Text("${currentUser.username}@smkibu.sch.id", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurface)
                }
            }
        }

        // Dasbor Kinerja & Database summary metrics (from backend stats)
        Text(
            "DASBOR KINERJA AKADEMIK",
            fontSize = 11.sp,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f),
            modifier = Modifier.padding(top = 4.dp, start = 4.dp)
        )

        // Statistics cards
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(16.dp))
                    .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
                    .padding(14.dp)
            ) {
                Text("TOTAL SISWA", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                Spacer(modifier = Modifier.height(4.dp))
                Text(stats?.total_siswa?.toString() ?: "-", fontSize = 20.sp, fontWeight = FontWeight.Black, color = MaterialTheme.colorScheme.onSurface)
                Text("L: ${stats?.total_l ?: 0}, P: ${stats?.total_p ?: 0}", fontSize = 9.sp, color = Color.Gray)
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(16.dp))
                    .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
                    .padding(14.dp)
            ) {
                Text("RATA-RATA NILAI", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                Spacer(modifier = Modifier.height(4.dp))
                Text(stats?.rata_rata_nilai?.toString() ?: "-", fontSize = 20.sp, fontWeight = FontWeight.Black, color = Color(0xFF10B981))
                Text("KKM Standar: 75", fontSize = 9.sp, color = Color.Gray)
            }
        }

        // Gender Distribution & Completion progresses (exactly mirrored from Web ProfilView)
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BoxBorder(MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
            shape = RoundedCornerShape(20.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text("Presentase Ketuntasan Siswa", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                Spacer(modifier = Modifier.height(8.dp))

                val completionRate = stats?.persen_remedial?.let { 100 - it } ?: 85
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Mencapai KKM Aktif", fontSize = 11.sp, color = Color.Gray)
                    Text("$completionRate%", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color(0xFF10B981))
                }
                Spacer(modifier = Modifier.height(6.dp))
                // Progress Bar
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(if (MaterialTheme.colorScheme.surface == Color.White) Color(0xFFF1F5F9) else Color(0xFF0F1219))
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(fraction = completionRate / 100f)
                            .background(Color(0xFF10B981))
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))

                Text("Rasio Demografi Gender", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                Spacer(modifier = Modifier.height(8.dp))

                val totalSiswa = stats?.total_siswa ?: 100
                val totalL = stats?.total_l ?: 50
                val totalP = stats?.total_p ?: 50
                val percentL = if (totalSiswa > 0) (totalL.toFloat() / totalSiswa) else 0.5f

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Laki-laki ($totalL)", fontSize = 11.sp, color = Color(0xFF3B82F6))
                    Text("Perempuan ($totalP)", fontSize = 11.sp, color = Color(0xFFEC4899))
                }
                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(if (MaterialTheme.colorScheme.surface == Color.White) Color(0xFFF1F5F9) else Color(0xFF0F1219))
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(fraction = percentL)
                            .background(Color(0xFF3B82F6))
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth()
                            .background(Color(0xFFEC4899))
                    )
                }
            }
        }

        // Server URL Information Card
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BoxBorder(MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
            shape = RoundedCornerShape(20.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text("Konfigurasi Sistem", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                Spacer(modifier = Modifier.height(8.dp))
                Text("API HOST URL", fontSize = 9.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, color = Color.Gray)
                Text(
                    text = serverUrl,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                    color = Color(0xFF3B82F6)
                )

                Spacer(modifier = Modifier.height(12.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("REKAMAN OFFLINE TERTUNDA", fontSize = 8.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, color = Color.Gray)
                        Text("$unsyncedCount item belum disinkronisasi", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurface)
                    }

                    if (unsyncedCount > 0) {
                        Button(
                            onClick = onNavigateToSync,
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFF59E0B)),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Text("SINKRONISASI", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color.Black)
                        }
                    } else {
                        Box(
                            modifier = Modifier
                                .background(Color(0xFF10B981).copy(alpha = 0.15f), RoundedCornerShape(6.dp))
                                .border(0.5.dp, Color(0xFF10B981).copy(alpha = 0.3f), RoundedCornerShape(6.dp))
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Text("DATABASE SINKRON", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = Color(0xFF10B981))
                        }
                    }
                }
            }
        }

        // About Application Card
        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BoxBorder(MaterialTheme.colorScheme.outline.copy(alpha = 0.3f)),
            shape = RoundedCornerShape(16.dp)
        ) {
            Row(
                modifier = Modifier.padding(16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .background(Color(0xFF3B82F6).copy(alpha = 0.1f), RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 6.dp)
                ) {
                    Text("SiGup", fontSize = 12.sp, fontWeight = FontWeight.Black, color = Color(0xFF3B82F6))
                }
                Spacer(modifier = Modifier.width(12.dp))
                Column {
                    Text("Sistem Guru Pintar (SiGup) v1.4", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                    Text("Aplikasi Android Terintegrasi Database Luring SQLite", fontSize = 9.sp, color = Color.Gray)
                }
            }
        }

        // Logout Action Button
        Button(
            onClick = onLogout,
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFEF4444)),
            shape = RoundedCornerShape(14.dp)
        ) {
            Icon(Icons.Filled.ExitToApp, contentDescription = "Selesai Sesi", modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text("SELESAI SESI (LOGOUT GURU)", fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = Color.White)
        }

        Spacer(modifier = Modifier.height(20.dp))
    }
}

@Composable
fun StatCard(
    label: String,
    value: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    icon: ImageVector,
    color: Color
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BoxBorder()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(label, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.Gray)
                Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp), tint = color)
            }
            Spacer(modifier = Modifier.height(10.dp))
            Text(value, fontSize = 22.sp, fontWeight = FontWeight.Black, color = MaterialTheme.colorScheme.onSurface)
            Text(subtitle, fontSize = 10.sp, color = Color.Gray)
        }
    }
}

// --- SUB-SCREEN: KELAS (CATALOG + ADD) ---
@Composable
fun KelasListView(
    classes: List<Kelas>,
    apiService: ApiService?,
    dbHelper: LocalDatabaseHelper,
    onClassSelected: (Int, String) -> Unit
) {
    var showAddDialog by remember { mutableStateOf(false) }
    var newClassName by remember { mutableStateOf("") }
    var mutableClassList by remember { mutableStateOf(classes) }
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    LaunchedEffect(classes) {
        mutableClassList = classes
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text("Daftar Kelas Bimbingan", fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
            Text("Klik pada kelas untuk melihat and memperbarui daftar siswa", fontSize = 11.sp, color = Color.Gray)
            Spacer(modifier = Modifier.height(14.dp))

            if (mutableClassList.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Text("Belum ada kelas yang terdaftar.", color = Color.Gray)
                }
            } else {
                LazyVerticalGrid(
                    columns = GridCells.Fixed(2),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(mutableClassList) { k ->
                        Card(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(90.dp)
                                .clickable { onClassSelected(k.id, k.nama_kelas) },
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = BoxBorder()
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(12.dp),
                                verticalArrangement = Arrangement.Center
                            ) {
                                Text(k.nama_kelas, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                                Text(k.sekolah, fontSize = 11.sp, color = Color.Gray)
                            }
                        }
                    }
                }
            }
        }
    }
}

// --- NESTED SUB-SCREEN: SISWA TABLE LIST ---
@Composable
fun SiswaListView(
    classId: Int,
    className: String,
    apiService: ApiService?,
    dbHelper: LocalDatabaseHelper,
    onBack: () -> Unit
) {
    var siswaList by remember { mutableStateOf<List<Siswa>>(dbHelper.getSiswaList(classId)) }
    var showAddSiswaDialog by remember { mutableStateOf(false) }

    // Input States
    var newNis by remember { mutableStateOf("") }
    var newNama by remember { mutableStateOf("") }
    var newJk by remember { mutableStateOf("L") } // "L" or "P"

    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    val loadStudents = suspend {
        if (apiService != null) {
            try {
                val res = apiService.getSiswa(classId)
                if (res.isSuccessful && res.body() != null) {
                    val list = res.body()!!
                    siswaList = list
                    dbHelper.saveSiswaList(list, classId)
                }
            } catch (e: Exception) {
                // retrieve from local DB
                siswaList = dbHelper.getSiswaList(classId)
            }
        } else {
            siswaList = dbHelper.getSiswaList(classId)
        }
    }

    LaunchedEffect(classId) {
        loadStudents()
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.padding(16.dp)) {
            // Header row with back trigger
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.Filled.ArrowBack, "Back", tint = MaterialTheme.colorScheme.onBackground)
                }
                Spacer(modifier = Modifier.width(8.dp))
                Column {
                    Text("Daftar Siswa", fontSize = 11.sp, color = Color.Gray)
                    Text(className, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onBackground)
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            if (siswaList.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Text("Tidak ada siswa terdaftar di kelas ini.", color = Color.Gray)
                }
            } else {
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(siswaList) { s ->
                        val active = s.status_aktif != 0
                        Card(
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = BoxBorder(if (active) MaterialTheme.colorScheme.outline else Color(0x3FEE4444))
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                // Gender Circle Badge
                                Box(
                                    modifier = Modifier
                                        .size(36.dp)
                                        .clip(CircleShape)
                                        .background(if (s.jenis_kelamin == "L") Color(0x1F3B82F6) else Color(0x1FEC4899)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        s.jenis_kelamin,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (s.jenis_kelamin == "L") Color(0xFF3B82F6) else Color(0xFFEC4899)
                                    )
                                }

                                Spacer(modifier = Modifier.width(12.dp))

                                Column(modifier = Modifier.weight(1f)) {
                                    Text(s.nama, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = if (active) MaterialTheme.colorScheme.onSurface else Color.Gray)
                                    Text("NIS: ${s.nis}", fontSize = 10.sp, color = Color.Gray)
                                }

                                // Active / Inactive Badge & Action toggle
                                Switch(
                                    checked = active,
                                    onCheckedChange = { checkState ->
                                        if (apiService == null) {
                                            Toast.makeText(context, "Mode Offline: tidak diizinkan mengubah status siswa", Toast.LENGTH_SHORT).show()
                                            return@Switch
                                        }
                                        coroutineScope.launch {
                                            try {
                                                val res = apiService.updateSiswaStatus(s.nis, mapOf("status_aktif" to if (checkState) 1 else 0))
                                                if (res.isSuccessful) {
                                                    loadStudents()
                                                    Toast.makeText(context, "Status siswa berhasil diubah!", Toast.LENGTH_SHORT).show()
                                                }
                                            } catch (e: Exception) {
                                                Toast.makeText(context, "Error: ${e.localizedMessage}", Toast.LENGTH_SHORT).show()
                                            }
                                        }
                                    },
                                    colors = SwitchDefaults.colors(
                                        checkedThumbColor = Color(0xFF10B981),
                                        checkedTrackColor = Color(0x3F10B981)
                                    )
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

// --- SUB-SCREEN: ABSENSI CHECKLIST & SUBMIT ---
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AbsensiInputView(
    classes: List<Kelas>,
    apiService: ApiService?,
    dbHelper: LocalDatabaseHelper,
    onQueueUpdated: () -> Unit
) {
    if (classes.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Harap hubungi admin atau sinkronkan data kelas.", color = Color.Gray)
        }
        return
    }

    var selectedClassIndex by remember { mutableStateOf(0) }
    val selectedClass = classes[selectedClassIndex]
    
    var dateString by remember { 
        mutableStateOf(java.text.SimpleDateFormat("yyyy/MM/dd", java.util.Locale.getDefault()).format(java.util.Date())) 
    }

    var students by remember { mutableStateOf<List<Siswa>>(emptyList()) }
    // Map with nis -> status (Hadir, Izin, Sakit, Alfa)
    val attendanceStates = remember { mutableStateMapOf<String, String>() }

    var previousSessions by remember { mutableStateOf<List<AbsensiHistoryAndroid>>(emptyList()) }
    var selectedSessionId by remember { mutableStateOf<Int?>(null) } // null means "Baru (New)"
    var isHistoryLoading by remember { mutableStateOf(false) }

    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    // Fetch students list each time class shifts
    LaunchedEffect(selectedClass) {
        val list = withContext(Dispatchers.IO) { dbHelper.getSiswaList(selectedClass.id) }
        students = list.filter { it.status_aktif != 0 } // only mark active students
        attendanceStates.clear()
        students.forEach { s ->
            attendanceStates[s.nis] = "Hadir" // default
        }

        selectedSessionId = null
        previousSessions = emptyList()

        if (apiService != null) {
            try {
                val res = apiService.getAbsensiHistory(selectedClass.id)
                if (res.isSuccessful) {
                    previousSessions = res.body() ?: emptyList()
                }
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Text("Presensi Kehadiran Siswa", fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
        Spacer(modifier = Modifier.height(12.dp))

        Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BoxBorder(),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // Class Selector Custom Menu
                var isExpanded by remember { mutableStateOf(false) }
                ExposedDropdownMenuBox(
                    expanded = isExpanded,
                    onExpandedChange = { isExpanded = !isExpanded }
                ) {
                    OutlinedTextField(
                        value = selectedClass.nama_kelas,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Pilih Kelas bimbingan", fontSize = 11.sp) },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = isExpanded) },
                        colors = TextFieldsColors(),
                        modifier = Modifier
                            .fillMaxWidth()
                            .menuAnchor()
                    )
                    ExposedDropdownMenu(
                        expanded = isExpanded,
                        onDismissRequest = { isExpanded = false },
                        modifier = Modifier.background(MaterialTheme.colorScheme.surface)
                    ) {
                        classes.forEachIndexed { idx, item ->
                            DropdownMenuItem(
                                text = { Text(item.nama_kelas, color = MaterialTheme.colorScheme.onSurface) },
                                onClick = {
                                    selectedClassIndex = idx
                                    isExpanded = false
                                }
                            )
                        }
                    }
                }

                if (apiService != null && previousSessions.isNotEmpty()) {
                    var isSessionExpanded by remember { mutableStateOf(false) }
                    val currentSelectionLabel = if (selectedSessionId == null) {
                        "📝 Input Absensi Baru"
                    } else {
                        val sess = previousSessions.find { it.id == selectedSessionId }
                        if (sess != null) {
                            "✏️ Edit Pembetulan: Absensi (${formatIndoDate(sess.tanggal)})"
                        } else {
                            "📝 Input Absensi Baru"
                        }
                    }

                    ExposedDropdownMenuBox(
                        expanded = isSessionExpanded,
                        onExpandedChange = { isSessionExpanded = !isSessionExpanded }
                    ) {
                        OutlinedTextField(
                            value = currentSelectionLabel,
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Pilih Riwayat untuk Diedit / Diperbaiki", fontSize = 11.sp) },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = isSessionExpanded) },
                            colors = TextFieldsColors(),
                            modifier = Modifier
                                .fillMaxWidth()
                                .menuAnchor()
                        )
                        ExposedDropdownMenu(
                            expanded = isSessionExpanded,
                            onDismissRequest = { isSessionExpanded = false },
                            modifier = Modifier.background(MaterialTheme.colorScheme.surface)
                        ) {
                            DropdownMenuItem(
                                text = { Text("📝 Buat Agenda Absensi Baru", color = MaterialTheme.colorScheme.onSurface) },
                                onClick = {
                                    selectedSessionId = null
                                    dateString = java.text.SimpleDateFormat("yyyy/MM/dd", java.util.Locale.getDefault()).format(java.util.Date())
                                    attendanceStates.clear()
                                    students.forEach { s ->
                                        attendanceStates[s.nis] = "Hadir"
                                    }
                                    isSessionExpanded = false
                                }
                            )
                            previousSessions.forEach { item ->
                                val label = "✏️ Edit: Absensi (${formatIndoDate(item.tanggal)}) - H:${item.count_hadir} I:${item.count_izin} S:${item.count_sakit} A:${item.count_alfa}"
                                DropdownMenuItem(
                                    text = { Text(label, color = MaterialTheme.colorScheme.onSurface) },
                                    onClick = {
                                        selectedSessionId = item.id
                                        dateString = item.tanggal
                                        isSessionExpanded = false
                                        
                                        // Load detailed attendance status for this session
                                        isHistoryLoading = true
                                        coroutineScope.launch {
                                            try {
                                                val res = apiService.getAbsensiDetail(item.id)
                                                if (res.isSuccessful) {
                                                    val details = res.body() ?: emptyList()
                                                    attendanceStates.clear()
                                                    details.forEach { d ->
                                                        attendanceStates[d.siswa_nis] = d.status
                                                    }
                                                }
                                            } catch (e: Exception) {
                                                e.printStackTrace()
                                            } finally {
                                                isHistoryLoading = false
                                            }
                                        }
                                    }
                                )
                            }
                        }
                    }
                }

                // Date Picker Input Format
                val showDatePicker = {
                    val calendar = java.util.Calendar.getInstance()
                    val dateParts = dateString.split("/")
                    val y = if (dateParts.size == 3) dateParts[0].toIntOrNull() ?: calendar.get(java.util.Calendar.YEAR) else calendar.get(java.util.Calendar.YEAR)
                    val m = if (dateParts.size == 3) (dateParts[1].toIntOrNull() ?: (calendar.get(java.util.Calendar.MONTH) + 1)) - 1 else calendar.get(java.util.Calendar.MONTH)
                    val d = if (dateParts.size == 3) dateParts[2].toIntOrNull() ?: calendar.get(java.util.Calendar.DAY_OF_MONTH) else calendar.get(java.util.Calendar.DAY_OF_MONTH)
                    
                    android.app.DatePickerDialog(
                        context,
                        { _, yr, month, day ->
                            dateString = String.format(java.util.Locale.US, "%04d/%02d/%02d", yr, month + 1, day)
                        },
                        y, m, d
                    ).show()
                }

                Box(modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = formatIndoDate(dateString),
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Tanggal Pelaksanaan", fontSize = 11.sp) },
                        trailingIcon = {
                            Icon(
                                imageVector = Icons.Filled.DateRange,
                                contentDescription = "Pilih Tanggal"
                            )
                        },
                        colors = TextFieldsColors(),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .clickable { showDatePicker() }
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                "Kehadiran Siswa (${students.size} Terdaftar)",
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground
            )
            
            if (students.isNotEmpty()) {
                TextButton(
                    onClick = {
                        students.forEach { s ->
                            attendanceStates[s.nis] = "Hadir"
                        }
                    },
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)
                ) {
                    Icon(
                        imageVector = Icons.Filled.Check,
                        contentDescription = null,
                        modifier = Modifier.size(14.dp),
                        tint = Color(0xFF10B981)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Set Semua Hadir", fontSize = 11.sp, color = Color(0xFF10B981), fontWeight = FontWeight.Bold)
                }
            }
        }
        Spacer(modifier = Modifier.height(6.dp))

        // Student lists check
        if (isHistoryLoading) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(color = MaterialTheme.colorScheme.primary, modifier = Modifier.size(36.dp))
            }
        } else if (students.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center
            ) {
                Text("Tidak ditemukan siswa aktif di kelas ini.", color = Color.Gray)
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(students) { s ->
                    val status = attendanceStates[s.nis] ?: "Hadir"
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BoxBorder()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1.2f)) {
                                Text(s.nama, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                                Text("NIS: ${s.nis}", fontSize = 10.sp, color = Color.Gray)
                            }

                            // Horizontal toggles for Status: H, I, S, A
                            Row(
                                modifier = Modifier.weight(2f),
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                listOf("Hadir", "Izin", "Sakit", "Alfa").forEach { term ->
                                    val checked = status == term
                                    val termChar = term.substring(0, 1)
                                    val buttonColor = when (term) {
                                        "Hadir" -> Color(0xFF10B981)
                                        "Izin" -> Color(0xFF3B82F6)
                                        "Sakit" -> Color(0xFFF59E0B)
                                        else -> Color(0xFFEF4444)
                                    }

                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(30.dp)
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(if (checked) buttonColor else MaterialTheme.colorScheme.outline)
                                            .clickable { attendanceStates[s.nis] = term },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            termChar,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (checked) Color.White else Color.Gray
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Submit action or queue
        Button(
            onClick = {
                val records = attendanceStates.map { AbsensiRecord(it.key, it.value) }
                val requestBody = AbsensiRequest(selectedClass.id, dateString.trim(), records)

                if (apiService == null) {
                    // Enqueue to local SQLite database
                    dbHelper.enqueueSyncItem("absensi", selectedClass.id, requestBody)
                    Toast.makeText(context, "Sesi Absensi disimpan secara lokal (Offline Queue)", Toast.LENGTH_LONG).show()
                    onQueueUpdated()
                } else {
                    coroutineScope.launch {
                        try {
                            val res = apiService.saveAbsensi(requestBody)
                            if (res.isSuccessful) {
                                Toast.makeText(context, "Berhasil menyinkronkan daftar absensi ke Server!", Toast.LENGTH_SHORT).show()
                                
                                // Refresh history list after saving/updating to reflect new/updated activities
                                val resHist = apiService.getAbsensiHistory(selectedClass.id)
                                if (resHist.isSuccessful) {
                                    previousSessions = resHist.body() ?: emptyList()
                                }
                            } else {
                                dbHelper.enqueueSyncItem("absensi", selectedClass.id, requestBody)
                                Toast.makeText(context, "Koneksi terganggu. Disimpan ke antrean sinkronisasi offline.", Toast.LENGTH_LONG).show()
                                onQueueUpdated()
                            }
                        } catch (e: Exception) {
                            dbHelper.enqueueSyncItem("absensi", selectedClass.id, requestBody)
                            Toast.makeText(context, "Gagal terhubung. Disimpan ke database lokal.", Toast.LENGTH_LONG).show()
                            onQueueUpdated()
                        }
                    }
                }
            },
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary, contentColor = Color.White),
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = RoundedCornerShape(12.dp)
        ) {
            Text(
                if (apiService == null) {
                    "Simpan Offline"
                } else if (selectedSessionId != null) {
                    "Simpan Perubahan Absensi"
                } else {
                    "Simpan ke Server / Cloud"
                },
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

// --- SUB-SCREEN: NILAI & KKM FORM ---
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NilaiInputView(
    classes: List<Kelas>,
    apiService: ApiService?,
    dbHelper: LocalDatabaseHelper,
    onQueueUpdated: () -> Unit
) {
    if (classes.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Harap hubungi pengurus sekolah.", color = Color.Gray)
        }
        return
    }

    var selectedClassIndex by remember { mutableStateOf(0) }
    val selectedClass = classes[selectedClassIndex]

    var activityName by remember { mutableStateOf("") }
    var kkmValue by remember { mutableStateOf("75") }
    var dateString by remember { 
        mutableStateOf(java.text.SimpleDateFormat("yyyy/MM/dd", java.util.Locale.getDefault()).format(java.util.Date())) 
    }

    var students by remember { mutableStateOf<List<Siswa>>(emptyList()) }
    val gradeValues = remember { mutableStateMapOf<String, String>() } // nis -> score
    val gradeNotes = remember { mutableStateMapOf<String, String>() } // nis -> note

    var previousSessions by remember { mutableStateOf<List<NilaiHistoryAndroid>>(emptyList()) }
    var selectedSessionId by remember { mutableStateOf<Int?>(null) } // null means "Baru (New)"
    var isHistoryLoading by remember { mutableStateOf(false) }

    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    LaunchedEffect(selectedClass) {
        val list = withContext(Dispatchers.IO) { dbHelper.getSiswaList(selectedClass.id) }
        students = list.filter { it.status_aktif != 0 }
        
        // Reset inputs on class change
        activityName = ""
        kkmValue = "75"
        dateString = java.text.SimpleDateFormat("yyyy/MM/dd", java.util.Locale.getDefault()).format(java.util.Date())
        gradeValues.clear()
        gradeNotes.clear()
        students.forEach { s ->
            gradeValues[s.nis] = "80" // default grade
            gradeNotes[s.nis] = "Tuntas"
        }
        
        selectedSessionId = null
        previousSessions = emptyList()
        
        if (apiService != null) {
            try {
                val res = apiService.getNilaiHistory(selectedClass.id)
                if (res.isSuccessful) {
                    previousSessions = res.body() ?: emptyList()
                }
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Text("Formulir Capaian Nilai & KKM", fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
        Spacer(modifier = Modifier.height(12.dp))

        // Controls container
        Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = BoxBorder(),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                var isExpanded by remember { mutableStateOf(false) }
                ExposedDropdownMenuBox(
                    expanded = isExpanded,
                    onExpandedChange = { isExpanded = !isExpanded }
                ) {
                    OutlinedTextField(
                        value = selectedClass.nama_kelas,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Pilih Kelas", fontSize = 11.sp) },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = isExpanded) },
                        colors = TextFieldsColors(),
                        modifier = Modifier
                            .fillMaxWidth()
                            .menuAnchor()
                    )
                    ExposedDropdownMenu(
                        expanded = isExpanded,
                        onDismissRequest = { isExpanded = false },
                        modifier = Modifier.background(MaterialTheme.colorScheme.surface)
                    ) {
                        classes.forEachIndexed { idx, item ->
                            DropdownMenuItem(
                                text = { Text(item.nama_kelas, color = MaterialTheme.colorScheme.onSurface) },
                                onClick = {
                                    selectedClassIndex = idx
                                    isExpanded = false
                                }
                            )
                        }
                    }
                }

                if (apiService != null && previousSessions.isNotEmpty()) {
                    var isSessionExpanded by remember { mutableStateOf(false) }
                    val currentSelectionLabel = if (selectedSessionId == null) {
                        "📝 Input Lembar Nilai Baru"
                    } else {
                        val sess = previousSessions.find { it.id == selectedSessionId }
                        if (sess != null) {
                            "✏️ Edit: ${sess.nama_aktivitas} (${formatIndoDate(sess.tanggal)})"
                        } else {
                            "📝 Input Lembar Nilai Baru"
                        }
                    }

                    ExposedDropdownMenuBox(
                        expanded = isSessionExpanded,
                        onExpandedChange = { isSessionExpanded = !isSessionExpanded }
                    ) {
                        OutlinedTextField(
                            value = currentSelectionLabel,
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Pilih Aktivitas untuk Diedit / Diperbaiki", fontSize = 11.sp) },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = isSessionExpanded) },
                            colors = TextFieldsColors(),
                            modifier = Modifier
                                .fillMaxWidth()
                                .menuAnchor()
                        )
                        ExposedDropdownMenu(
                            expanded = isSessionExpanded,
                            onDismissRequest = { isSessionExpanded = false },
                            modifier = Modifier.background(MaterialTheme.colorScheme.surface)
                        ) {
                            DropdownMenuItem(
                                text = { Text("📝 Buat Lembar Nilai Baru (Isian Kosong)", color = MaterialTheme.colorScheme.onSurface) },
                                onClick = {
                                    selectedSessionId = null
                                    activityName = ""
                                    kkmValue = "75"
                                    dateString = java.text.SimpleDateFormat("yyyy/MM/dd", java.util.Locale.getDefault()).format(java.util.Date())
                                    gradeValues.clear()
                                    gradeNotes.clear()
                                    students.forEach { s ->
                                        gradeValues[s.nis] = "80"
                                        gradeNotes[s.nis] = "Tuntas"
                                    }
                                    isSessionExpanded = false
                                }
                            )
                            previousSessions.forEach { item ->
                                DropdownMenuItem(
                                    text = { 
                                        Text("✏️ Edit: ${item.nama_aktivitas} (${formatIndoDate(item.tanggal)})", color = MaterialTheme.colorScheme.onSurface) 
                                    },
                                    onClick = {
                                        selectedSessionId = item.id
                                        activityName = item.nama_aktivitas
                                        kkmValue = (item.kkm ?: 75).toString()
                                        dateString = item.tanggal
                                        isSessionExpanded = false
                                        
                                        // Load detailed grades for this session
                                        isHistoryLoading = true
                                        coroutineScope.launch {
                                            try {
                                                val res = apiService.getNilaiDetail(item.id)
                                                if (res.isSuccessful) {
                                                    val details = res.body() ?: emptyList()
                                                    gradeValues.clear()
                                                    gradeNotes.clear()
                                                    details.forEach { d ->
                                                        gradeValues[d.siswa_nis] = d.nilai.toInt().toString()
                                                        gradeNotes[d.siswa_nis] = d.catatan
                                                    }
                                                }
                                            } catch (e: Exception) {
                                                e.printStackTrace()
                                            } finally {
                                                isHistoryLoading = false
                                            }
                                        }
                                    }
                                )
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = activityName,
                    onValueChange = { activityName = it },
                    label = { Text("Nama Aktivitas (Contoh: UH 1 Bahasa)", fontSize = 11.sp) },
                    colors = TextFieldsColors(),
                    modifier = Modifier.fillMaxWidth()
                )

                Row(modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = kkmValue,
                        onValueChange = { input -> 
                            kkmValue = input
                            val kkm = input.toDoubleOrNull() ?: 75.0
                            students.forEach { s ->
                                val scoreStr = gradeValues[s.nis] ?: "80"
                                val score = scoreStr.toDoubleOrNull() ?: 0.0
                                val currentNote = gradeNotes[s.nis] ?: ""
                                if (currentNote.isEmpty() || currentNote == "Remedial" || currentNote == "Tuntas" || currentNote == "Belum Tuntas" || currentNote.lowercase().contains("remedial") || currentNote.lowercase().contains("tuntas") || currentNote.lowercase().contains("belum tuntas")) {
                                    gradeNotes[s.nis] = if (score >= kkm) "Tuntas" else "Remedial"
                                }
                            }
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        label = { Text("Nilai KKM (Standar)", fontSize = 11.sp) },
                        colors = TextFieldsColors(),
                        modifier = Modifier.weight(1f)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    
                    val showDatePicker = {
                        val calendar = java.util.Calendar.getInstance()
                        val dateParts = dateString.split("/")
                        val y = if (dateParts.size == 3) dateParts[0].toIntOrNull() ?: calendar.get(java.util.Calendar.YEAR) else calendar.get(java.util.Calendar.YEAR)
                        val m = if (dateParts.size == 3) (dateParts[1].toIntOrNull() ?: (calendar.get(java.util.Calendar.MONTH) + 1)) - 1 else calendar.get(java.util.Calendar.MONTH)
                        val d = if (dateParts.size == 3) dateParts[2].toIntOrNull() ?: calendar.get(java.util.Calendar.DAY_OF_MONTH) else calendar.get(java.util.Calendar.DAY_OF_MONTH)
                        
                        android.app.DatePickerDialog(
                            context,
                            { _, yr, month, day ->
                                dateString = String.format(java.util.Locale.US, "%04d/%02d/%02d", yr, month + 1, day)
                            },
                            y, m, d
                        ).show()
                    }

                    Box(modifier = Modifier.weight(1f)) {
                        OutlinedTextField(
                            value = formatIndoDate(dateString),
                            onValueChange = {},
                            readOnly = true,
                            label = { Text("Tanggal Pelaksanaan", fontSize = 11.sp) },
                            trailingIcon = {
                                Icon(
                                    imageVector = Icons.Filled.DateRange,
                                    contentDescription = "Pilih Tanggal"
                                )
                            },
                            colors = TextFieldsColors(),
                            modifier = Modifier.fillMaxWidth()
                        )
                        Box(
                            modifier = Modifier
                                .matchParentSize()
                                .clickable { showDatePicker() }
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Student lists with score inputs
        if (isHistoryLoading) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(color = MaterialTheme.colorScheme.primary, modifier = Modifier.size(36.dp))
            }
        } else if (students.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center
            ) {
                Text("Tidak ditemukan siswa aktif.", color = Color.Gray)
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(students) { s ->
                    val grade = gradeValues[s.nis] ?: "80"
                    val note = gradeNotes[s.nis] ?: ""

                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BoxBorder()
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(s.nama, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                            Spacer(modifier = Modifier.height(8.dp))
                            
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(
                                    value = grade,
                                    onValueChange = { input ->
                                        gradeValues[s.nis] = input
                                        val score = input.toDoubleOrNull() ?: 0.0
                                        val kkm = kkmValue.toDoubleOrNull() ?: 75.0
                                        val currentNote = gradeNotes[s.nis] ?: ""
                                        if (currentNote.isEmpty() || currentNote == "Remedial" || currentNote == "Tuntas" || currentNote == "Belum Tuntas" || currentNote.lowercase().contains("remedial") || currentNote.lowercase().contains("tuntas") || currentNote.lowercase().contains("belum tuntas")) {
                                            gradeNotes[s.nis] = if (score >= kkm) "Tuntas" else "Remedial"
                                        }
                                    },
                                    label = { Text("Nilai (0-100)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    colors = TextFieldsColors(),
                                    modifier = Modifier.width(100.dp)
                                )
                                Spacer(modifier = Modifier.width(10.dp))
                                OutlinedTextField(
                                    value = note,
                                    onValueChange = { input -> gradeNotes[s.nis] = input },
                                    label = { Text("Catatan Deskriptif") },
                                    colors = TextFieldsColors(),
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Actions
        Button(
            onClick = {
                if (activityName.isBlank()) {
                    Toast.makeText(context, "Harap berikan nama aktivitas/tugas.", Toast.LENGTH_SHORT).show()
                    return@Button
                }
                
                val records = gradeValues.map {
                    val nisCode = it.key
                    val score = it.value.toDoubleOrNull() ?: 0.0
                    val remark = gradeNotes[nisCode] ?: ""
                    NilaiRecord(nisCode, score, remark)
                }

                val kkmNum = kkmValue.toIntOrNull() ?: 75
                val requestBody = NilaiRequest(selectedClass.id, activityName.trim(), dateString.trim(), kkmNum, records)

                if (apiService == null) {
                    dbHelper.enqueueSyncItem("nilai", selectedClass.id, requestBody)
                    Toast.makeText(context, "Lembar nilai disimpan secara lokal (Offline Queue)", Toast.LENGTH_LONG).show()
                    onQueueUpdated()
                } else {
                    coroutineScope.launch {
                        try {
                            val res = if (selectedSessionId != null) {
                                apiService.updateNilai(selectedSessionId!!, requestBody)
                            } else {
                                apiService.saveNilai(requestBody)
                            }
                            if (res.isSuccessful) {
                                Toast.makeText(context, "Sertifikasi nilai berhasil disinkronkan ke Cloud!", Toast.LENGTH_SHORT).show()
                                
                                // Refresh history list after saving/updating to reflect new/updated activities
                                val resHist = apiService.getNilaiHistory(selectedClass.id)
                                if (resHist.isSuccessful) {
                                    previousSessions = resHist.body() ?: emptyList()
                                }
                            } else {
                                dbHelper.enqueueSyncItem("nilai", selectedClass.id, requestBody)
                                Toast.makeText(context, "Kesalahan jaringan. Lembar nilai dicadangkan offline.", Toast.LENGTH_LONG).show()
                                onQueueUpdated()
                            }
                        } catch (e: Exception) {
                            dbHelper.enqueueSyncItem("nilai", selectedClass.id, requestBody)
                            Toast.makeText(context, "Gagal menyambung. Lembar nilai disimpan offline.", Toast.LENGTH_LONG).show()
                            onQueueUpdated()
                        }
                    }
                }
            },
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary, contentColor = Color.White),
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = RoundedCornerShape(12.dp)
        ) {
            Text(
                if (apiService == null) {
                    "Simpan Lembar Offline"
                } else if (selectedSessionId != null) {
                    "Simpan Perubahan Nilai"
                } else {
                    "Kirim Nilai Sekarang"
                },
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

// --- SUB-SCREEN: OFFLINE LOCAL TRANSACTION SYNC ---
@Composable
fun LocalSyncView(
    dbHelper: LocalDatabaseHelper,
    apiService: ApiService?,
    onSyncCompleted: () -> Unit
) {
    var queueList by remember { mutableStateOf(dbHelper.getQueueItems()) }
    var syncing by remember { mutableStateOf(false) }

    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    val refreshQueue = {
        queueList = dbHelper.getQueueItems()
    }

    LaunchedEffect(Unit) {
        refreshQueue()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Text("Panel Sinkronisasi Offline", fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
        Text("Tinjau & sesuaikan data tertunda ketika perangkat kehilangan koneksi internet.", fontSize = 11.sp, color = Color.Gray)
        Spacer(modifier = Modifier.height(14.dp))

        if (queueList.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp)),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Filled.CloudDone, "Done sync", modifier = Modifier.size(48.dp), tint = Color(0xFF10B981))
                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Semua data sinkron sempurna!", color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold)
                    Text("Database lokal bersih dan terunggah.", color = Color.Gray, fontSize = 11.sp)
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(queueList) { item ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BoxBorder()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                if (item.type == "absensi") Icons.Filled.CheckCircle else Icons.Filled.Star,
                                contentDescription = null,
                                tint = if (item.type == "absensi") Color(0xFF3B82F6) else Color(0xFF10B981)
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = if (item.type == "absensi") "REKAM ABSENSI ONLINE" else "LEMBAR NILAI GURU",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Text("Kelas ID: ${item.kelasId} • Dibuat: ${item.createdAt}", fontSize = 10.sp, color = Color.Gray)
                            }
                            IconButton(onClick = {
                                dbHelper.removeQueueItem(item.id)
                                refreshQueue()
                                onSyncCompleted()
                                Toast.makeText(context, "Item dihapus dari database lokal.", Toast.LENGTH_SHORT).show()
                            }) {
                                Icon(Icons.Filled.Delete, "Delete pending item", tint = Color(0xFFEF4444))
                            }
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        Button(
            onClick = {
                if (apiService == null) {
                    Toast.makeText(context, "Hubungkan URL API valid dan masuk kembali.", Toast.LENGTH_SHORT).show()
                    return@Button
                }
                if (queueList.isEmpty()) {
                    Toast.makeText(context, "Tidak ada data untuk disinkronkan.", Toast.LENGTH_SHORT).show()
                    return@Button
                }
                syncing = true
                coroutineScope.launch {
                    var successCount = 0
                    var failCount = 0

                    for (item in queueList) {
                        try {
                            if (item.type == "absensi") {
                                val req = Gson().fromJson(item.payloadJson, AbsensiRequest::class.java)
                                val response = apiService.saveAbsensi(req)
                                if (response.isSuccessful) {
                                    dbHelper.removeQueueItem(item.id)
                                    successCount++
                                } else {
                                    failCount++
                                }
                            } else {
                                val req = Gson().fromJson(item.payloadJson, NilaiRequest::class.java)
                                val response = apiService.saveNilai(req)
                                if (response.isSuccessful) {
                                    dbHelper.removeQueueItem(item.id)
                                    successCount++
                                } else {
                                    failCount++
                                }
                            }
                        } catch (e: Exception) {
                            failCount++
                        }
                    }

                    syncing = false
                    refreshQueue()
                    onSyncCompleted()
                    if (failCount == 0) {
                        Toast.makeText(context, "Sukses menyinkronkan $successCount berkas!", Toast.LENGTH_LONG).show()
                    } else {
                        Toast.makeText(context, "Sinkronisasi selesai: $successCount berhasil, $failCount gagal akibat kualitas sinyal.", Toast.LENGTH_LONG).show()
                    }
                }
            },
            enabled = !syncing && queueList.isNotEmpty(),
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary, contentColor = Color.White),
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp),
            shape = RoundedCornerShape(12.dp)
        ) {
            if (syncing) {
                CircularProgressIndicator(color = Color.White, modifier = Modifier.size(24.dp))
            } else {
                Text("Sinkronkan Data (${queueList.size} File)", fontSize = 14.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

// --- COLOR AND HELPER STYLES ---
fun formatIndoDate(dateStr: String?): String {
    if (dateStr.isNullOrEmpty()) return ""
    try {
        val cleaned = dateStr.replace("-", "/")
        val parts = cleaned.split("/")
        if (parts.size == 3) {
            val year = parts[0]
            val monthNum = parts[1].toIntOrNull() ?: 1
            val day = parts[2].toIntOrNull() ?: 1
            val monthNames = arrayOf(
                "Januari", "Februari", "Maret", "April", "Mei", "Juni",
                "Juli", "Agustus", "September", "Oktober", "November", "Desember"
            )
            val monthName = if (monthNum in 1..12) monthNames[monthNum - 1] else monthNames[monthNum - 1]
            return String.format(java.util.Locale.US, "%02d %s %s", day, monthName, year)
        }
    } catch (e: Exception) {
        e.printStackTrace()
    }
    return dateStr
}

@Composable
fun TextFieldsColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = MaterialTheme.colorScheme.primary,
    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
    focusedLabelColor = MaterialTheme.colorScheme.primary,
    unfocusedLabelColor = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
    focusedTextColor = MaterialTheme.colorScheme.onSurface,
    unfocusedTextColor = MaterialTheme.colorScheme.onSurface
)

@Composable
fun BoxBorder(color: Color = Color.Transparent) = CardDefaults.outlinedCardBorder(
    enabled = true
).let {
    androidx.compose.foundation.BorderStroke(
        0.6.dp, 
        if (color == Color.Transparent) MaterialTheme.colorScheme.outline else color
    )
}
