package app.primetube.adminbridge

import android.content.Context
import android.content.SharedPreferences
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.*
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URI
import java.util.UUID

internal data class PrimeTubeHttpResult(val statusCode: Int, val body: String)

/** Shared authenticated transport for the modular Admin bridge client. */
internal class PrimeTubeApiClient(
    private val baseUrl: String,
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
    private val appCheck: FirebaseAppCheck = FirebaseAppCheck.getInstance()
) {
    init {
        val endpoint = runCatching { URI(baseUrl) }.getOrNull()
        require(endpoint?.scheme == "https" && endpoint.host == "primetube-admin.netlify.app" &&
            (endpoint.port == -1 || endpoint.port == 443) && endpoint.userInfo == null &&
            (endpoint.path.isNullOrEmpty() || endpoint.path == "/") && endpoint.query == null && endpoint.fragment == null) {
            "Prime Tube Admin API host is not allowlisted"
        }
    }

    suspend fun request(path: String, method: String = "GET", jsonBody: String? = null): PrimeTubeHttpResult =
        withContext(Dispatchers.IO) {
            val user = auth.currentUser ?: return@withContext PrimeTubeHttpResult(401, "{}")
            val idToken = user.getIdToken(false).await().token
                ?: return@withContext PrimeTubeHttpResult(401, "{}")
            val appCheckToken = appCheck.getAppCheckToken(false).await().token
            val connection = (URL(baseUrl.trimEnd('/') + path).openConnection() as HttpURLConnection)
            try {
                connection.requestMethod = method
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 10_000
                connection.readTimeout = 10_000
                connection.setRequestProperty("Authorization", "Bearer $idToken")
                connection.setRequestProperty("X-Firebase-AppCheck", appCheckToken)
                connection.setRequestProperty("Accept", "application/json")
                if (jsonBody != null) {
                    connection.doOutput = true
                    connection.setRequestProperty("Content-Type", "application/json")
                    connection.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
                }
                val code = connection.responseCode
                val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                val response = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
                PrimeTubeHttpResult(code, response)
            } finally {
                connection.disconnect()
            }
        }
}

/**
 * Consent-aware presence sender. No telemetry is sent until the user opts in.
 * Call revokeConsent() when consent is withdrawn; it stops the worker and sends an explicit revoke.
 */
class HeartbeatSender(
    context: Context,
    baseUrl: String,
    private val appVersion: String,
    private val forceLogout: ForceLogoutListener,
    private val intervalMs: Long = 90_000L
) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("prime_tube_admin_bridge", Context.MODE_PRIVATE)
    private val api = PrimeTubeApiClient(baseUrl)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var heartbeatJob: Job? = null

    suspend fun deviceId(): String = InstallationIdentity.get()

    private fun consentEpoch(): String {
        val pendingRevoke = prefs.getBoolean("consent_revoke_pending", false)
        val existing = prefs.getString("consent_epoch", null)
        if (!pendingRevoke && !existing.isNullOrBlank()) return existing
        val created = UUID.randomUUID().toString()
        prefs.edit().putString("consent_epoch", created).putBoolean("consent_revoke_pending", false).apply()
        return created
    }

    suspend fun revokeConsent(): Boolean {
        stop()
        val epoch = prefs.getString("consent_epoch", null) ?: return true
        prefs.edit().putBoolean("consent_revoke_pending", true).apply()
        val accepted = send("consent_revoked", "unknown", consent = false, epoch = epoch)
        if (accepted) prefs.edit().remove("consent_epoch").putBoolean("consent_revoke_pending", false).apply()
        return accepted
    }

    fun start(consentedDiagnostics: Boolean, pushPermission: String = "unknown") {
        stop()
        if (!consentedDiagnostics) return
        consentEpoch()
        heartbeatJob = scope.launch {
            send("device_register", pushPermission)
            send("session_start", pushPermission)
            while (isActive) {
                delay(intervalMs)
                send("heartbeat", pushPermission)
            }
        }
    }

    fun stop() {
        heartbeatJob?.cancel()
        heartbeatJob = null
    }

    private suspend fun send(eventType: String, pushPermission: String, consent: Boolean = true, epoch: String? = null): Boolean {
        val payload = JSONObject().apply {
            put("platform", "android")
            put("appVersion", appVersion)
            put("deviceId", deviceId())
            put("eventId", "evt_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(12)}")
            put("eventType", eventType)
            put("consent", consent)
            put("consentEpoch", epoch ?: consentEpoch())
            put("pushPermission", pushPermission)
        }
        val result = api.request("/.netlify/functions/android-ingest", "POST", payload.toString())
        if (result.statusCode == 401) forceLogout.onUnauthorized()
        return result.statusCode in 200..299
    }

    fun close() {
        stop()
        scope.cancel()
    }
}
