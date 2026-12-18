package io.pomofi.poffocompanion

import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

class MainActivity : TauriActivity() {
  private val appOrigins = buildSet {
    add("https://tauri.localhost")
    add("http://tauri.localhost")
    if (BuildConfig.DEBUG) add("http://localhost:1432")
  }
  private var appWebView: WebView? = null
  private var foreground = false
  private var activityVisible = false

  override fun onCreate(savedInstanceState: Bundle?) {
    applyCompanionTheme(false)
    super.onCreate(savedInstanceState)
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      view.updatePadding(bottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom)
      insets
    }
    ViewCompat.requestApplyInsets(content)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    appWebView = webView
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      val canNotifyReady = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
      if (canNotifyReady) {
        WebViewCompat.addWebMessageListener(webView, "poffoActivityReady", appOrigins) { view, _, _, isMainFrame, _ ->
          if (isMainFrame && view === appWebView) publishForeground()
        }
      }
      val onDocumentReady = if (canNotifyReady) {
        """
        if (window === window.top) {
          document.addEventListener('DOMContentLoaded', () => {
            window.poffoActivityReady.postMessage('ready');
          }, { once: true });
        }
        """.trimIndent()
      } else ""
      WebViewCompat.addDocumentStartJavaScript(
        webView,
        foregroundScript(foreground, activityVisible) + "\n" + onDocumentReady,
        appOrigins,
      )
    }
    publishForeground()
  }

  override fun onPause() {
    foreground = false
    publishForeground()
    super.onPause()
  }

  override fun onStart() {
    super.onStart()
    activityVisible = true
    publishForeground()
  }

  override fun onStop() {
    activityVisible = false
    publishForeground()
    super.onStop()
  }

  override fun onResume() {
    super.onResume()
    foreground = true
    publishForeground()
  }

  internal fun applyCompanionTheme(dark: Boolean) {
    val style = if (dark) {
      SystemBarStyle.dark(Color.TRANSPARENT)
    } else {
      SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
    }
    enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
  }

  override fun onWebViewHistoryChanged(webView: WebView) {
    super.onWebViewHistoryChanged(webView)
    publishForeground()
  }

  private fun publishForeground() {
    appWebView?.evaluateJavascript(foregroundScript(foreground, activityVisible), null)
  }

  private fun foregroundScript(active: Boolean, visible: Boolean): String {
    val origins = appOrigins.joinToString(", ") { "'$it'" }
    return """
      (() => {
        if (window !== window.top || ![$origins].includes(location.origin)) return;
        const apply = () => {
          const root = document.documentElement;
          if (!root) return false;
          root.dataset.androidForeground = '$active';
          root.dataset.androidActivityVisible = '$visible';
          window.dispatchEvent(new Event('poffo-foreground'));
          return true;
        };
        if (apply()) return;
        const observer = new MutationObserver(() => {
          if (apply()) observer.disconnect();
        });
        observer.observe(document, { childList: true });
      })();
    """.trimIndent()
  }
}
