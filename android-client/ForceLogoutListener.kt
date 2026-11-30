package app.primetube.adminbridge

import android.os.Handler
import android.os.Looper
import com.google.firebase.auth.FirebaseAuth
import java.util.concurrent.atomic.AtomicBoolean

/** Handles a server 401 caused by revoked/invalid Firebase credentials. */
class ForceLogoutListener(
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
    private val onForceLogout: () -> Unit
) {
    private val triggered = AtomicBoolean(false)

    fun onUnauthorized() {
        if (!triggered.compareAndSet(false, true)) return
        auth.signOut()
        Handler(Looper.getMainLooper()).post { onForceLogout() }
    }

    fun resetAfterFreshSignIn() {
        triggered.set(false)
    }
}
