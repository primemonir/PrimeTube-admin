package app.primetube.adminbridge

import com.google.firebase.installations.FirebaseInstallations
import kotlinx.coroutines.tasks.await

/** Firebase Installation ID is the app-scoped device key; no hardware identifier is used. */
internal object InstallationIdentity {
    suspend fun get(): String = FirebaseInstallations.getInstance().id.await()
}
