package io.pomofi.poffocompanion

import android.app.Activity
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@InvokeArg
internal class StoredSession {
    lateinit var data: String
}

@TauriPlugin
class SessionStoragePlugin(activity: Activity) : Plugin(activity) {
    private val file = AtomicFile(File(activity.noBackupFilesDir, "companion-session"))
    private val alias = "poffo-companion-session"
    private val keyStore = "AndroidKeyStore"
    private val ivSize = 12
    private val transformation = "AES/GCM/NoPadding"

    private fun key(create: Boolean): SecretKey? {
        val store = KeyStore.getInstance(keyStore).apply { load(null) }
        val existing = store.getKey(alias, null) as? SecretKey
        if (existing != null || !create) return existing
        val spec = KeyGenParameterSpec.Builder(
            alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, keyStore).apply {
            init(spec)
        }.generateKey()
    }

    @Command
    @Synchronized
    fun read(invoke: Invoke) {
        try {
            val data = if (file.baseFile.exists()) decrypt(file.readFully()) else ""
            invoke.resolveObject(data)
        } catch (_: GeneralSecurityException) {
            file.delete()
            invoke.resolveObject("")
        } catch (_: Exception) {
            invoke.reject("Cannot read the saved Companion session")
        }
    }

    private fun decrypt(bytes: ByteArray): String {
        val key = key(false) ?: return ""
        if (bytes.size <= ivSize) return ""
        val cipher = Cipher.getInstance(transformation)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes.copyOf(ivSize)))
        return cipher.doFinal(bytes, ivSize, bytes.size - ivSize).toString(Charsets.UTF_8)
    }

    @Command
    @Synchronized
    fun write(invoke: Invoke) {
        try {
            val data = invoke.parseArgs(StoredSession::class.java).data
            val cipher = Cipher.getInstance(transformation)
            cipher.init(Cipher.ENCRYPT_MODE, key(true))
            check(cipher.iv.size == ivSize)
            val encrypted = cipher.doFinal(data.toByteArray(Charsets.UTF_8))
            val output = file.startWrite()
            try {
                output.write(cipher.iv)
                output.write(encrypted)
                file.finishWrite(output)
            } catch (error: Exception) {
                file.failWrite(output)
                throw error
            }
            invoke.resolve()
        } catch (_: Exception) {
            invoke.reject("Cannot save the Companion session")
        }
    }

    @Command
    @Synchronized
    fun clear(invoke: Invoke) {
        file.delete()
        if (file.baseFile.exists()) {
            invoke.reject("Cannot remove the saved Companion session")
        } else {
            invoke.resolve()
        }
    }
}
