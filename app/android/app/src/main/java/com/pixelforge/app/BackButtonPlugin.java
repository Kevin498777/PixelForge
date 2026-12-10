package com.pixelforge.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android Back button. MainActivity sends each press to the web app as the window
 * event "pixelforgeback", which closes the open dialog, panel or selection; when
 * there is nothing left to close, the web app calls minimize() and the app goes to
 * the background (it is not destroyed, so the drawing stays as it was). Until the
 * web app calls ready(), Back simply minimizes, so a page that failed to load can
 * never trap the user.
 */
@CapacitorPlugin(name = "BackButton")
public class BackButtonPlugin extends Plugin {

    private static volatile boolean ready = false;

    static boolean isReady() {
        return ready;
    }

    @Override
    protected void handleOnDestroy() {
        ready = false;
    }

    @PluginMethod
    public void ready(PluginCall call) {
        ready = true;
        call.resolve();
    }

    @PluginMethod
    public void minimize(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getActivity().moveTaskToBack(true);
            call.resolve();
        });
    }
}
