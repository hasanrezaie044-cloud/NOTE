package com.note.notebook;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Must be registered before super.onCreate() creates the bridge.
        registerPlugin(FolderPickerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
