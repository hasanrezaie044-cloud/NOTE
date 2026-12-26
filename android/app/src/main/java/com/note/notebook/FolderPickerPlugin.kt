package com.note.notebook

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.DocumentsContract
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.PluginMethod
import java.io.OutputStreamWriter

/**
 * Lets the user pick any folder in the system file manager («فایل‌های من»)
 * via the Storage Access Framework (ACTION_OPEN_DOCUMENT_TREE), persists
 * the read/write permission, and writes backup files into that folder.
 *
 * The tree URI is stored in SharedPreferences so later saves work without
 * asking again (the system may still revoke it if the user removes access
 * in system Settings > Apps > NOTE > Storage).
 */
@CapacitorPlugin(name = "FolderPicker")
class FolderPickerPlugin : Plugin() {

    private val prefs by lazy {
        context.getSharedPreferences("note_folder_picker", Activity.MODE_PRIVATE)
    }

    @PluginMethod
    fun pickFolder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            )
        }
        startActivityForResult(call, intent, "folderPicked")
    }

    @ActivityCallback
    fun folderPicked(call: PluginCall, result: ActivityResult) {
        val uri = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
            call.resolve(JSObject().put("cancelled", true))
            return
        }
        try {
            context.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
        } catch (e: Exception) {
            // Permission may still be usable for this session; surface the path anyway.
        }
        prefs.edit().putString("tree_uri", uri.toString()).apply()
        call.resolve(
            JSObject()
                .put("cancelled", false)
                .put("path", treeUriToPath(uri))
                .put("uri", uri.toString())
        )
    }

    @PluginMethod
    fun getChosenFolder(call: PluginCall) {
        val stored = prefs.getString("tree_uri", null)
        if (stored.isNullOrEmpty()) {
            call.resolve(JSObject().put("path", ""))
            return
        }
        call.resolve(
            JSObject()
                .put("path", treeUriToPath(Uri.parse(stored)))
                .put("uri", stored)
        )
    }

    @PluginMethod
    fun saveToFolder(call: PluginCall) {
        val name = call.getString("name") ?: "NOTE-backup.json"
        val text = call.getString("text") ?: ""
        val stored = prefs.getString("tree_uri", null)
        if (stored.isNullOrEmpty()) {
            call.reject("no-folder-chosen")
            return
        }
        try {
            val treeUri = Uri.parse(stored)
            val docId = DocumentsContract.getTreeDocumentId(treeUri)
            val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId)

            // Remove an older file with the same name so re-saves don't pile up copies.
            val projection = arrayOf(
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME
            )
            context.contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
                while (cursor.moveToNext()) {
                    if (cursor.getString(1) == name) {
                        try {
                            DocumentsContract.deleteDocument(
                                context.contentResolver,
                                DocumentsContract.buildDocumentUriUsingTree(treeUri, cursor.getString(0))
                            )
                        } catch (e: Exception) {
                            // ignore — createDocument may still succeed with a unique name
                        }
                    }
                }
            }

            val newUri = DocumentsContract.createDocument(
                context.contentResolver, childrenUri, "application/json", name
            ) ?: throw IllegalStateException("createDocument returned null")

            val out = context.contentResolver.openOutputStream(newUri)
                ?: throw IllegalStateException("openOutputStream returned null")
            OutputStreamWriter(out, Charsets.UTF_8).use { it.write(text) }

            call.resolve(JSObject().put("ok", true).put("uri", newUri.toString()))
        } catch (e: Exception) {
            call.reject("save-failed: ${e.message}")
        }
    }

    /** Converts a SAF tree URI like content://.../tree/primary:Documents/MyFolder to /storage/emulated/0/Documents/MyFolder */
    private fun treeUriToPath(treeUri: Uri): String {
        return try {
            val docId = DocumentsContract.getTreeDocumentId(treeUri)
            val parts = docId.split(":", limit = 2)
            val volume = if (parts.isNotEmpty()) parts[0] else "primary"
            val rel = if (parts.size > 1) parts[1] else ""
            val base = if (volume == "primary") {
                Environment.getExternalStorageDirectory().absolutePath
            } else {
                "/storage/$volume"
            }
            if (rel.isEmpty()) base else "$base/$rel"
        } catch (e: Exception) {
            treeUri.path ?: ""
        }
    }
}
