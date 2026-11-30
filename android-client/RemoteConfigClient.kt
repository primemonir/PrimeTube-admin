package app.primetube.adminbridge

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Fetches, validates and applies versioned remote config.
 * Last-known-good config is only advanced after the app callback succeeds.
 */
class RemoteConfigClient(
    context: Context,
    baseUrl: String,
    private val appVersion: String,
    /** Must be InstallationIdentity.get(), not an Android hardware identifier. */
    private val deviceId: String,
    private val acknowledgement: ConfigAcknowledgement,
    private val forceLogout: ForceLogoutListener,
    private val onApply: (JSONObject) -> Unit
) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("prime_tube_admin_bridge", Context.MODE_PRIVATE)
    private val api = PrimeTubeApiClient(baseUrl)

    suspend fun fetchAndApply(): Boolean {
        val pendingAck = prefs.getString("pending_config_ack", null)
        if (!pendingAck.isNullOrBlank()) {
            val acked = acknowledgement.acknowledge(pendingAck, "applied", appVersion)
            if (acked) prefs.edit().remove("pending_config_ack").apply()
        }
        val lastVersion = prefs.getInt("applied_config_version", 0)
        val result = api.request("/.netlify/functions/android-config?since=$lastVersion&deviceId=$deviceId")
        if (result.statusCode == 401) {
            forceLogout.onUnauthorized()
            return false
        }
        if (result.statusCode != 200) return false
        val response = JSONObject(result.body)
        if (!response.optBoolean("available", false)) return false

        val version = response.optInt("version", 0)
        val commandId = response.optString("commandId", "")
        val config = response.optJSONObject("config") ?: return reject(commandId, "Missing config object")
        if (version <= lastVersion || commandId.isBlank() || !isValidConfig(config)) {
            return reject(commandId, "Invalid, stale or incomplete configuration")
        }

        return try {
            withContext(Dispatchers.Main) { onApply(config) }
            prefs.edit()
                .putInt("applied_config_version", version)
                .putString("last_known_good_config", config.toString())
                .putString("pending_config_ack", commandId)
                .apply()
            val acknowledged = acknowledgement.acknowledge(commandId, "applied", appVersion)
            if (acknowledged) prefs.edit().remove("pending_config_ack").apply()
            acknowledged
        } catch (error: Exception) {
            reject(commandId, error.message ?: "Configuration application failed")
        }
    }

    fun loadLastKnownGoodConfig(): JSONObject? =
        prefs.getString("last_known_good_config", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

    private fun isValidConfig(config: JSONObject): Boolean {
        val nav = config.optJSONObject("nav") ?: return true
        val mandatory = listOf("Subscriptions", "Library")
        val locked = nav.optJSONArray("locked") ?: return false
        val defaults = nav.optJSONArray("defaults") ?: return false
        val user = nav.optJSONArray("user") ?: return false
        return mandatory.all { tab ->
            (0 until locked.length()).any { locked.optString(it) == tab } &&
            (0 until defaults.length()).any { defaults.optString(it) == tab } &&
            (0 until user.length()).any { user.optString(it) == tab }
        }
    }

    private suspend fun reject(commandId: String, reason: String): Boolean {
        acknowledgement.acknowledge(commandId, "rejected", appVersion, reason)
        return false
    }
}
