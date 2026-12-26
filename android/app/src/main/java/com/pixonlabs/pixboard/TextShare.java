package com.pixonlabs.pixboard;

import android.content.Intent;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Offers a text to the share sheet, so the person can send or save it. */
@CapacitorPlugin(name = "TextShare")
public class TextShare extends Plugin {

    @PluginMethod
    public void share(PluginCall call) {
        Intent send = new Intent(Intent.ACTION_SEND)
            .setType("text/plain")
            .putExtra(Intent.EXTRA_SUBJECT, call.getString("name", ""))
            .putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        try {
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not share (" + error.getClass().getSimpleName() + ": " + error.getMessage() + ")");
        }
    }
}
