package com.note.notebook;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.provider.DocumentsContract;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.PluginMethod;

import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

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
public class FolderPickerPlugin extends Plugin {

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("note_folder_picker", Activity.MODE_PRIVATE);
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        startActivityForResult(call, intent, "folderPicked");
    }

    @ActivityCallback
    public void folderPicked(PluginCall call, ActivityResult result) {
        Uri uri = (result.getData() == null) ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        try {
            getContext().getContentResolver().takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            );
        } catch (Exception ignored) {
            // Permission may still be usable for this session; surface the path anyway.
        }
        prefs().edit().putString("tree_uri", uri.toString()).apply();
        call.resolve(
            new JSObject()
                .put("cancelled", false)
                .put("path", treeUriToPath(uri))
                .put("uri", uri.toString())
        );
    }

    @PluginMethod
    public void getChosenFolder(PluginCall call) {
        String stored = prefs().getString("tree_uri", null);
        if (stored == null || stored.isEmpty()) {
            call.resolve(new JSObject().put("path", ""));
            return;
        }
        call.resolve(
            new JSObject()
                .put("path", treeUriToPath(Uri.parse(stored)))
                .put("uri", stored)
        );
    }

    @PluginMethod
    public void saveToFolder(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.isEmpty()) name = "NOTE-backup.json";
        String text = call.getString("text");
        if (text == null) text = "";
        String stored = prefs().getString("tree_uri", null);
        if (stored == null || stored.isEmpty()) {
            call.reject("no-folder-chosen");
            return;
        }
        try {
            Uri treeUri = Uri.parse(stored);
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId);

            // Remove older files with the same name so re-saves don't pile up copies.
            List<String> toDelete = new ArrayList<>();
            String[] projection = {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME
            };
            Cursor cursor = getContext().getContentResolver()
                .query(childrenUri, projection, null, null, null);
            if (cursor != null) {
                try {
                    while (cursor.moveToNext()) {
                        if (name.equals(cursor.getString(1))) {
                            toDelete.add(cursor.getString(0));
                        }
                    }
                } finally {
                    cursor.close();
                }
            }
            for (String oldId : toDelete) {
                try {
                    DocumentsContract.deleteDocument(
                        getContext().getContentResolver(),
                        DocumentsContract.buildDocumentUriUsingTree(treeUri, oldId)
                    );
                } catch (Exception ignored) {
                    // createDocument may still succeed with a unique name
                }
            }

            Uri newUri = DocumentsContract.createDocument(
                getContext().getContentResolver(), childrenUri, "application/json", name
            );
            if (newUri == null) throw new IllegalStateException("createDocument returned null");

            OutputStream out = getContext().getContentResolver().openOutputStream(newUri);
            if (out == null) throw new IllegalStateException("openOutputStream returned null");
            try (OutputStreamWriter writer = new OutputStreamWriter(out, StandardCharsets.UTF_8)) {
                writer.write(text);
            }

            call.resolve(new JSObject().put("ok", true).put("uri", newUri.toString()));
        } catch (Exception e) {
            call.reject("save-failed: " + e.getMessage());
        }
    }

    /**
     * Converts a SAF tree URI like content://.../tree/primary:Documents/MyFolder
     * to /storage/emulated/0/Documents/MyFolder
     */
    private String treeUriToPath(Uri treeUri) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            String[] parts = docId.split(":", 2);
            String volume = parts.length > 0 ? parts[0] : "primary";
            String rel = parts.length > 1 ? parts[1] : "";
            String base = "primary".equals(volume)
                ? Environment.getExternalStorageDirectory().getAbsolutePath()
                : "/storage/" + volume;
            return rel.isEmpty() ? base : base + "/" + rel;
        } catch (Exception e) {
            String path = treeUri.getPath();
            return path == null ? "" : path;
        }
    }
}
