package com.pixonlabs.pixboard;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkUpdater.class);
        registerPlugin(GoogleAccount.class);
        registerPlugin(AiModels.class);
        registerPlugin(TextShare.class);
        registerPlugin(WebSource.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
