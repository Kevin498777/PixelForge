package com.pixelforge.app;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ImmersivePlugin.class);
        registerPlugin(BackButtonPlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // The web app decides: close what is open, or minimize (BackButtonPlugin).
                if (bridge != null && BackButtonPlugin.isReady()) bridge.triggerWindowJSEvent("pixelforgeback");
                else moveTaskToBack(true);
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Dialogs and the keyboard can bring the bars back; hide them again if immersive mode is on.
        if (hasFocus) ImmersivePlugin.reapply(this);
    }
}
