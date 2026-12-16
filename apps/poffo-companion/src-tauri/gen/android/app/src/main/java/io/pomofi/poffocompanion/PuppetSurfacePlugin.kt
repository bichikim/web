package io.pomofi.poffocompanion

import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.view.Choreographer
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
internal class PuppetPlacement {
    var left: Int = 0
    var top: Int = 0
    var width: Int = 0
    var height: Int = 0
    var backing: IntArray = intArrayOf()
}

@InvokeArg
internal class PuppetSurfaceArgs {
    var id: Int = 0
    var background: IntArray = intArrayOf()
    var dark: Boolean = false
    var synchronize: Boolean = false
    lateinit var placement: PuppetPlacement
}

@InvokeArg
internal class PuppetSurfaceRedraw {
    var id: Int = 0
    var backing: IntArray = intArrayOf()
}

@InvokeArg
internal class PuppetSurfaceId {
    var id: Int = 0
}

@InvokeArg
internal class PuppetSurfaceRate {
    var id: Int = 0
    var rate: Float = 0f
}

@InvokeArg
internal class PuppetStageBackground {
    var id: Int = 0
    var background: IntArray = intArrayOf()
    var dark: Boolean = false
}

@TauriPlugin
class PuppetSurfacePlugin(private val activity: Activity) : Plugin(activity) {
    private lateinit var webView: WebView
    private val surfaces = mutableMapOf<Int, Stage>()
    private var originalBackground: android.graphics.drawable.Drawable? = null
    private var paused = false

    private external fun surfaceAvailable(id: Int, surface: Surface): Boolean
    private external fun surfaceUnavailable(id: Int)
    private external fun surfaceDisposed(id: Int)
    private external fun frameTick(id: Int, time: Long)
    private external fun stagePacket(bytes: ByteArray): Boolean

    override fun load(webView: WebView) {
        this.webView = webView
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
        ) {
            val origins = mutableSetOf("https://tauri.localhost", "http://tauri.localhost")
            if (BuildConfig.DEBUG) origins.add("http://localhost:1432")
            WebViewCompat.addWebMessageListener(webView, "poffoPuppetPackets", origins) { _, message, _, main, reply ->
                if (main && message.type == WebMessageCompat.TYPE_ARRAY_BUFFER) {
                    val bytes = message.arrayBuffer
                    if (bytes.size >= 8) {
                        val token = java.nio.ByteBuffer.wrap(bytes).order(java.nio.ByteOrder.LITTLE_ENDIAN).getInt(4)
                        reply.postMessage(if (stagePacket(bytes)) "$token" else "-$token")
                    }
                }
            }
        }
    }

    private inner class Stage(
        val id: Int,
        val host: FrameLayout,
        var request: Invoke?,
    ) : SurfaceHolder.Callback2, Choreographer.FrameCallback {
        val view = SurfaceView(activity).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            if (Build.VERSION.SDK_INT >= 34) {
                setSurfaceLifecycle(SurfaceView.SURFACE_LIFECYCLE_FOLLOWS_ATTACHMENT)
            }
        }
        private var backing = intArrayOf()
        private var pendingBacking: IntArray? = null
        private val redrawCompletions = mutableListOf<Runnable>()
        private var ticking = false
        private var retained = false
        private var frameRate = 0f

        fun setFrameRate(rate: Float) {
            if (frameRate == rate) return
            frameRate = rate
            applyFrameRate(view.holder.surface)
        }

        private fun applyFrameRate(surface: Surface) {
            if (Build.VERSION.SDK_INT >= 30 && surface.isValid) {
                surface.setFrameRate(frameRate, Surface.FRAME_RATE_COMPATIBILITY_DEFAULT)
            }
        }

        fun startTicks() {
            if (!ticking && retained && !paused && view.holder.surface.isValid) {
                ticking = true
                Choreographer.getInstance().postFrameCallback(this)
            }
        }

        fun stopTicks() {
            if (ticking) {
                ticking = false
                Choreographer.getInstance().removeFrameCallback(this)
            }
        }

        override fun doFrame(frameTimeNanos: Long) {
            if (ticking) {
                frameTick(id, frameTimeNanos)
                Choreographer.getInstance().postFrameCallback(this)
            }
        }

        fun place(placement: PuppetPlacement, synchronize: Boolean = false) {
            require(placement.width > 0 && placement.height > 0 && placement.backing.size == 2)
            val webOrigin = IntArray(2)
            val hostOrigin = IntArray(2)
            webView.getLocationInWindow(webOrigin)
            host.getLocationInWindow(hostOrigin)
            val left = placement.left + webOrigin[0] - hostOrigin[0]
            val top = placement.top + webOrigin[1] - hostOrigin[1]
            val previous = view.layoutParams as? FrameLayout.LayoutParams
            if (synchronize && (!backing.contentEquals(placement.backing) ||
                previous?.width != placement.width || previous?.height != placement.height)
            ) {
                pendingBacking = placement.backing
            }
            if (previous == null || previous.width != placement.width || previous.height != placement.height ||
                previous.leftMargin != left || previous.topMargin != top
            ) {
                view.layoutParams = FrameLayout.LayoutParams(placement.width, placement.height).also {
                    it.leftMargin = left
                    it.topMargin = top
                }
            }
            if (!backing.contentEquals(placement.backing)) {
                backing = placement.backing
                view.holder.setFixedSize(backing[0], backing[1])
            }
        }

        override fun surfaceCreated(holder: SurfaceHolder) = Unit

        override fun surfaceRedrawNeeded(holder: SurfaceHolder) = Unit

        override fun surfaceRedrawNeededAsync(holder: SurfaceHolder, drawingFinished: Runnable) {
            if (pendingBacking == null) {
                drawingFinished.run()
            } else {
                redrawCompletions.add(drawingFinished)
            }
        }

        fun finishRedraw(size: IntArray? = null) {
            val pending = pendingBacking
            if (size != null && (pending == null || !pending.contentEquals(size))) return
            pendingBacking = null
            val completed = redrawCompletions.toList()
            redrawCompletions.clear()
            completed.forEach(Runnable::run)
        }

        override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
            if (retained) {
                return
            }
            val pending = request
            request = null
            if (surfaceAvailable(id, holder.surface)) {
                retained = true
                applyFrameRate(holder.surface)
                startTicks()
                pending?.resolve()
            } else {
                pending?.reject("Puppet could not retain the Android surface")
                remove(id)
            }
        }

        override fun surfaceDestroyed(holder: SurfaceHolder) {
            stopTicks()
            finishRedraw()
            retained = false
            surfaceUnavailable(id)
            if (request != null) {
                remove(id)
            }
        }
    }

    private fun remove(id: Int) {
        val stage = surfaces.remove(id) ?: return
        stage.stopTicks()
        stage.finishRedraw()
        stage.view.holder.removeCallback(stage)
        surfaceDisposed(id)
        stage.request?.reject("The Puppet surface was closed")
        stage.request = null
        stage.host.removeView(stage.view)
        if (surfaces.isEmpty()) {
            stage.host.background = originalBackground
            originalBackground = null
        }
    }

    @Command
    fun attach(invoke: Invoke) {
        val args = invoke.parseArgs(PuppetSurfaceArgs::class.java)
        activity.runOnUiThread {
            try {
                val host = activity.findViewById<FrameLayout>(android.R.id.content)
                val stage = Stage(args.id, host, invoke)
                stage.place(args.placement)
                if (surfaces.isEmpty()) {
                    originalBackground = host.background
                }
                surfaces[args.id] = stage
                val (red, green, blue) = args.background
                host.setBackgroundColor(Color.rgb(red, green, blue))
                (activity as? MainActivity)?.applyCompanionTheme(args.dark)
                webView.setBackgroundColor(Color.TRANSPARENT)
                stage.view.holder.addCallback(stage)
                host.addView(stage.view, 0)
            } catch (error: Exception) {
                invoke.reject("Cannot attach the Puppet surface", error)
            }
        }
    }

    @Command
    fun setStageBackground(invoke: Invoke) {
        val args = invoke.parseArgs(PuppetStageBackground::class.java)
        activity.runOnUiThread {
            if (args.background.size != 3) {
                invoke.reject("Invalid Puppet stage background")
                return@runOnUiThread
            }
            val (red, green, blue) = args.background
            surfaces[args.id]?.let { stage ->
                stage.host.setBackgroundColor(Color.rgb(red, green, blue))
                (activity as? MainActivity)?.applyCompanionTheme(args.dark)
            }
            invoke.resolve()
        }
    }

    @Command
    fun finishRedraw(invoke: Invoke) {
        val args = invoke.parseArgs(PuppetSurfaceRedraw::class.java)
        activity.runOnUiThread {
            surfaces[args.id]?.finishRedraw(args.backing)
            invoke.resolve()
        }
    }

    @Command
    fun position(invoke: Invoke) {
        val args = invoke.parseArgs(PuppetSurfaceArgs::class.java)
        activity.runOnUiThread {
            try {
                val stage = surfaces[args.id] ?: throw IllegalStateException("Puppet surface closed")
                stage.place(args.placement, args.synchronize)
                invoke.resolve()
            } catch (error: Exception) {
                invoke.reject("Cannot position the Puppet surface", error)
            }
        }
    }

    @Command
    fun frameRate(invoke: Invoke) {
        val args = invoke.parseArgs(PuppetSurfaceRate::class.java)
        activity.runOnUiThread {
            try {
                surfaces[args.id]?.setFrameRate(args.rate)
                invoke.resolve()
            } catch (error: IllegalArgumentException) {
                invoke.reject("Cannot set the Puppet surface frame rate", error)
            }
        }
    }

    @Command
    fun detach(invoke: Invoke) {
        val args = invoke.parseArgs(PuppetSurfaceId::class.java)
        activity.runOnUiThread {
            remove(args.id)
            invoke.resolve()
        }
    }

    override fun onDestroy(activity: AppCompatActivity) {
        surfaces.keys.toList().forEach(::remove)
    }

    override fun onPause(activity: AppCompatActivity) {
        paused = true
        surfaces.values.forEach {
            it.stopTicks()
            it.finishRedraw()
        }
    }

    override fun onResume(activity: AppCompatActivity) {
        paused = false
        surfaces.values.forEach(Stage::startTicks)
    }
}
