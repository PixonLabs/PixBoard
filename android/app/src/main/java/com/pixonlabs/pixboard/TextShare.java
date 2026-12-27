package com.pixonlabs.pixboard;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Offers a text to the share sheet, or saves it to a place the person chooses. */
@CapacitorPlugin(name = "TextShare")
public class TextShare extends Plugin {

    /** The system's "save as" screen. Unlike sharing, nothing but that place gets the text. */
    @PluginMethod
    public void save(PluginCall call) {
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "text/markdown"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", ""));
        try {
            startActivityForResult(call, create, "saved");
        } catch (Exception error) {
            call.reject("Could not save (" + error.getClass().getSimpleName() + ": " + error.getMessage() + ")");
        }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject answer = new JSObject();
        Intent data = result.getData();
        boolean chosen = result.getResultCode() == Activity.RESULT_OK && data != null && data.getData() != null;
        if (chosen) {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
                out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            } catch (Exception error) {
                call.reject("Could not save (" + error.getClass().getSimpleName() + ": " + error.getMessage() + ")");
                return;
            }
        }
        answer.put("saved", chosen);
        call.resolve(answer);
    }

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
