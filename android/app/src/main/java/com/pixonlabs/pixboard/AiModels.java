package com.pixonlabs.pixboard;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The person's AI models. Keys are encrypted with a Keystore key. The screens get them only to sync them to Drive.
 * The same rules as src/desktop/ai.ts.
 */
@CapacitorPlugin(name = "AiModels")
public class AiModels extends Plugin {

    private static final String ALIAS = "pixboard-ai";

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("ai-models", Context.MODE_PRIVATE);
    }

    private SecretKey secret() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        maker.init(
            new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        );
        return maker.generateKey();
    }

    private JSONArray saved() {
        String kept = prefs().getString("list", null);
        if (kept == null) return new JSONArray();
        try {
            byte[] all = Base64.decode(kept, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, all, 0, 12));
            return new JSONArray(new String(cipher.doFinal(all, 12, all.length - 12), StandardCharsets.UTF_8));
        } catch (Exception error) {
            return new JSONArray();
        }
    }

    private void store(JSONArray list) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, secret());
        byte[] body = cipher.doFinal(list.toString().getBytes(StandardCharsets.UTF_8));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(cipher.getIV());
        out.write(body);
        prefs().edit().putString("list", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)).apply();
    }

    private static JSONObject find(JSONArray list, String id) {
        for (int i = 0; i < list.length(); i++) {
            JSONObject m = list.optJSONObject(i);
            if (m != null && m.optString("id").equals(id)) return m;
        }
        return null;
    }

    /** Only https: a key never travels in the clear. */
    private static boolean safe(String url) {
        try {
            URL u = new URL(url);
            return u.getProtocol().equals("https") && u.getUserInfo() == null && u.getQuery() == null && u.getRef() == null;
        } catch (Exception error) {
            return false;
        }
    }

    @PluginMethod
    public synchronized void list(PluginCall call) {
        JSONArray list = saved();
        JSArray out = new JSArray();
        for (int i = 0; i < list.length(); i++) {
            try {
                JSONObject copy = new JSONObject(list.getJSONObject(i).toString());
                copy.remove("key");
                out.put(copy);
            } catch (JSONException ignored) {}
        }
        JSObject result = new JSObject();
        result.put("models", out);
        call.resolve(result);
    }

    @PluginMethod
    public synchronized void save(PluginCall call) {
        try {
            JSONObject model = call.getObject("model");
            String url = model.getString("url");
            if (!safe(url)) {
                call.reject("The address must start with https://");
                return;
            }
            JSONArray list = saved();
            JSONObject before = find(list, model.getString("id"));
            String key = call.getString("key", "");
            // A key only ever goes to the address it was entered for.
            if (key.isEmpty() && before != null && before.getString("url").equals(url) && before.getString("provider").equals(model.getString("provider"))) {
                key = before.getString("key");
            }
            if (key.isEmpty()) {
                call.reject("Enter the key");
                return;
            }
            JSONObject next = new JSONObject();
            for (String field : new String[] { "id", "name", "provider", "model", "url" }) next.put(field, model.getString(field));
            for (String extra : new String[] { "vision", "enabled", "service" }) if (model.has(extra)) next.put(extra, model.get(extra));
            next.put("key", key);
            JSONArray out = new JSONArray();
            for (int i = 0; i < list.length(); i++) out.put(list.getJSONObject(i) == before ? next : list.getJSONObject(i));
            if (before == null) out.put(next);
            store(out);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not save the model");
        }
    }

    @PluginMethod
    public synchronized void remove(PluginCall call) {
        try {
            JSONArray list = saved();
            JSONArray out = new JSONArray();
            for (int i = 0; i < list.length(); i++) {
                if (!list.getJSONObject(i).getString("id").equals(call.getString("id"))) out.put(list.getJSONObject(i));
            }
            store(out);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not remove the model");
        }
    }

    @PluginMethod
    public synchronized void order(PluginCall call) {
        try {
            JSONArray list = saved();
            JSArray ids = call.getArray("ids");
            JSONArray out = new JSONArray();
            for (int i = 0; i < ids.length(); i++) {
                JSONObject m = find(list, ids.getString(i));
                if (m != null) out.put(m);
            }
            for (int i = 0; i < list.length(); i++) {
                if (find(out, list.getJSONObject(i).getString("id")) == null) out.put(list.getJSONObject(i));
            }
            store(out);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not change the order");
        }
    }

    /** With the keys, for the sync to the person's own Drive. */
    @PluginMethod
    public synchronized void export(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("models", new JSArray(saved().toString()));
            call.resolve(result);
        } catch (JSONException error) {
            call.reject("Could not read the models");
        }
    }

    /** What Drive brought is checked like what a person types. */
    @PluginMethod
    public synchronized void replace(PluginCall call) {
        try {
            JSArray models = call.getArray("models");
            JSONArray out = new JSONArray();
            for (int i = 0; i < models.length(); i++) {
                JSONObject m = models.getJSONObject(i);
                if (safe(m.getString("url")) && !m.getString("key").isEmpty()) out.put(m);
            }
            store(out);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not save the models");
        }
    }

    @PluginMethod
    public void post(PluginCall call) {
        JSONObject m = find(saved(), call.getString("id"));
        String path = call.getString("path", "");
        String body = call.getString("body", "");
        if (m == null || !path.startsWith("/") || path.startsWith("//") || path.contains("..")) {
            call.reject("No such model");
            return;
        }
        new Thread(() -> {
            HttpURLConnection http = null;
            try {
                http = (HttpURLConnection) new URL(m.getString("url") + path).openConnection();
                http.setInstanceFollowRedirects(false);
                http.setRequestMethod("POST");
                http.setConnectTimeout(20000);
                http.setReadTimeout(300000);
                http.setDoOutput(true);
                http.setRequestProperty("content-type", "application/json");
                String key = m.getString("key");
                switch (m.getString("provider")) {
                    case "anthropic":
                        http.setRequestProperty("x-api-key", key);
                        http.setRequestProperty("anthropic-version", "2026-10-21");
                        break;
                    case "google":
                        http.setRequestProperty("x-goog-api-key", key);
                        break;
                    default:
                        http.setRequestProperty("authorization", "Bearer " + key);
                }
                try (OutputStream out = http.getOutputStream()) {
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }
                int status = http.getResponseCode();
                ByteArrayOutputStream text = new ByteArrayOutputStream();
                try (InputStream in = status < 400 ? http.getInputStream() : http.getErrorStream()) {
                    byte[] chunk = new byte[8192];
                    int n;
                    while (in != null && (n = in.read(chunk)) > 0) text.write(chunk, 0, n);
                }
                JSObject result = new JSObject();
                result.put("status", status);
                result.put("text", new String(text.toByteArray(), StandardCharsets.UTF_8));
                call.resolve(result);
            } catch (Exception error) {
                call.reject("The model did not answer (" + error.getClass().getSimpleName() + ": " + error.getMessage() + ")");
            } finally {
                if (http != null) http.disconnect();
            }
        }).start();
    }
}
