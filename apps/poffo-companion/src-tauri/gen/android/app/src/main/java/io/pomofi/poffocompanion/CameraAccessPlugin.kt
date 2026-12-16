package io.pomofi.poffocompanion

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@TauriPlugin
class CameraAccessPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun openSettings(invoke: Invoke) {
    activity.runOnUiThread {
      val packageUri = Uri.fromParts("package", activity.packageName, null)
      try {
        activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri))
        invoke.resolve()
      } catch (error: ActivityNotFoundException) {
        invoke.reject("Cannot open the app permission settings", error)
      }
    }
  }
}
