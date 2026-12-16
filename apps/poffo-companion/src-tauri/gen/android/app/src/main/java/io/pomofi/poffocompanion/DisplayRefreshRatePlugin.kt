package io.pomofi.poffocompanion

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import kotlin.math.roundToInt

@TauriPlugin
class DisplayRefreshRatePlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun maximumRefreshRate(invoke: Invoke) {
    activity.runOnUiThread {
      val maximum = activity.window.decorView.display?.supportedModes
        ?.maxOfOrNull { it.refreshRate }
      if (maximum == null) {
        invoke.resolve()
      } else {
        invoke.resolveObject(maximum.roundToInt())
      }
    }
  }
}
