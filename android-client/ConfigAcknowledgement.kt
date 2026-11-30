package app.primetube.adminbridge

import org.json.JSONObject

/** Sends an explicit Android-side lifecycle acknowledgement for a remote command. */
class ConfigAcknowledgement(
    baseUrl: String,
    private val forceLogout: ForceLogoutListener
) {
    private val api = PrimeTubeApiClient(baseUrl)

    private suspend fun deviceId(): String = InstallationIdentity.get()

    suspend fun acknowledge(commandId: String, status: String, appVersion: String, reason: String? = null): Boolean {
        require(status in setOf("received", "applied", "rejected")) { "Unsupported acknowledgement state" }
        if (commandId.isBlank()) return false
        val payload = JSONObject().apply {
            put("commandId", commandId)
            put("deviceId", deviceId())
            put("status", status)
            put("appVersion", appVersion.take(32))
            if (!reason.isNullOrBlank()) put("reason", reason.take(280))
        }
        val result = api.request("/.netlify/functions/android-remote-ack", "POST", payload.toString())
        if (result.statusCode == 401) forceLogout.onUnauthorized()
        return result.statusCode in 200..299
    }
}
