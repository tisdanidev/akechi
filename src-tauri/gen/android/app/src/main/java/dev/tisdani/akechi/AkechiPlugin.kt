// The commands src-tauri/src/android.rs calls: the app in front and pushing
// it away (BlockService), the Accessibility permission, the auto-updater
// (reading latest-android.json, then Updater.kt), opening Akechi's App info,
// going to the background, and the colour behind the status and navigation bars.
// Ported from Togami's TogamiPlugin.kt (without now playing).

package dev.tisdani.akechi

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.provider.Settings
import androidx.core.view.WindowCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.net.HttpURLConnection
import java.net.URL

@InvokeArg
class PushArgs {
  var kind: String = "app"
}

@InvokeArg
class UrlArgs {
  var url: String = ""
}

@InvokeArg
class BarsArgs {
  var color: String = "#040d22"
  var dark: Boolean = true
}

@TauriPlugin
class AkechiPlugin(private val activity: Activity) : Plugin(activity) {
  companion object {
    /** Where every Akechi download comes from. */
    const val RELEASES = "https://github.com/tisdanidev/akechi/"
    const val LATEST = "https://github.com/tisdanidev/akechi/releases/latest/download/latest-android.json"
  }

  @Command
  fun foreground(invoke: Invoke) {
    val out = JSObject()
    BlockService.instance?.front()?.let { out.put("front", it) }
    invoke.resolve(out)
  }

  @Command
  fun pushAway(invoke: Invoke) {
    invoke.parseArgs(PushArgs::class.java)
    BlockService.instance?.pushAway()
    invoke.resolve()
  }

  @Command
  fun accessStatus(invoke: Invoke) {
    invoke.resolve(JSObject().apply { put("on", BlockService.instance != null) })
  }

  /** Accessibility settings, with Akechi's entry highlighted where Android supports it. */
  @Command
  fun accessRequest(invoke: Invoke) {
    val component = ComponentName(activity, BlockService::class.java).flattenToString()
    val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
      .putExtra(":settings:fragment_args_key", component)
      .putExtra(":settings:show_fragment_args", android.os.Bundle().apply { putString(":settings:fragment_args_key", component) })
    open(intent)
    invoke.resolve()
  }

  /** Akechi's App info page (where "Allow restricted settings" is, in the ⋮ menu). */
  @Command
  fun appInfo(invoke: Invoke) {
    open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${activity.packageName}")))
    invoke.resolve()
  }

  private fun open(intent: Intent): Boolean = try {
    activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
  } catch (_: Exception) {
    false
  }

  // ---------- updates ----------

  /** The text of latest-android.json from the newest GitHub release:
   *  { body } on success, { error } when GitHub can't be reached. Runs off
   *  the main thread (Android forbids network there). */
  @Command
  fun updateLatest(invoke: Invoke) {
    Thread {
      val out = JSObject()
      var conn: HttpURLConnection? = null
      try {
        // GitHub sends release downloads on to its file host (https to https, which this follows)
        conn = (URL(LATEST).openConnection() as HttpURLConnection).apply {
          connectTimeout = 15_000
          readTimeout = 15_000
          setRequestProperty("User-Agent", "Akechi-Android")
          setRequestProperty("Accept", "application/json")
        }
        val code = conn.responseCode
        if (code == 200) out.put("body", conn.inputStream.bufferedReader().use { it.readText() })
        else if (code == 404) out.put("body", "") // no release yet
        else out.put("error", "GitHub answered with an error ($code).")
      } catch (_: Exception) {
        out.put("error", "Couldn't reach GitHub. Are you online?")
      } finally {
        conn?.disconnect()
      }
      invoke.resolve(out)
    }.apply { name = "akechi-update-check"; isDaemon = true }.start()
  }

  /** Downloads and installs the APK. Answers { started: false } when Android
   *  first needs "Install unknown apps" for Akechi (its settings page opens). */
  @Command
  fun updateInstall(invoke: Invoke) {
    val args = invoke.parseArgs(UrlArgs::class.java)
    if (!args.url.startsWith(RELEASES)) {
      invoke.reject("Not Akechi's download.")
      return
    }
    val out = JSObject()
    if (!Updater.allowed(activity)) {
      Updater.askPermission(activity)
      out.put("started", false)
    } else {
      Updater.start(activity, args.url)
      out.put("started", true)
    }
    invoke.resolve(out)
  }

  @Command
  fun updateState(invoke: Invoke) {
    val out = JSObject()
    Updater.state().forEach { (k, v) -> out.put(k, v) }
    out.put("allowed", Updater.allowed(activity))
    invoke.resolve(out)
  }

  // ---------- the rest ----------

  /** "Quit": Akechi goes to the background (closing the screen would pause the focus clock). */
  @Command
  fun exit(invoke: Invoke) {
    invoke.resolve()
    activity.moveTaskToBack(true)
  }

  /** The colour behind the status and navigation bars, and whether their icons are light. */
  @Command
  fun bars(invoke: Invoke) {
    val args = invoke.parseArgs(BarsArgs::class.java)
    val color = try {
      Color.parseColor(args.color)
    } catch (_: Exception) {
      invoke.reject("Not a colour.")
      return
    }
    activity.runOnUiThread {
      activity.window.decorView.setBackgroundColor(color)
      activity.findViewById<android.view.View>(android.R.id.content)?.setBackgroundColor(color)
      val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
      bars.isAppearanceLightStatusBars = !args.dark
      bars.isAppearanceLightNavigationBars = !args.dark
    }
    invoke.resolve()
  }
}
