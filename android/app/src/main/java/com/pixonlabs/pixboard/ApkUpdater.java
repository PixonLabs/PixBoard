package com.pixonlabs.pixboard;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/** Downloads a new PixBoard APK and hands it to Android's installer. The screens' half is src/web/platform/updates.ts */
@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdater extends Plugin {

    private File apk() {
        File folder = new File(getContext().getCacheDir(), "updates");
        folder.mkdirs();
        return new File(folder, "PixBoard.apk");
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", "");
        String sha256 = call.getString("sha256", "");
        if (!url.startsWith("https://github.com/")) {
            call.reject("Updates come only from GitHub");
            return;
        }
        execute(() -> {
            try {
                String got = fetch(url, apk());
                if (!got.equalsIgnoreCase(sha256)) throw new IOException("The download is damaged");
                PackageInfo found = getContext().getPackageManager().getPackageArchiveInfo(apk().getPath(), 0);
                if (found == null || !getContext().getPackageName().equals(found.packageName)) throw new IOException("This is not PixBoard");
                call.resolve();
            } catch (Exception e) {
                apk().delete();
                call.reject("Download failed: " + e.getMessage(), e);
            }
        });
    }

    /** Saves the address into the file and returns its SHA-256. */
    private String fetch(String url, File to) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(15_000);
        connection.setReadTimeout(30_000);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("GitHub answered " + connection.getResponseCode());
            long size = connection.getContentLengthLong();
            long done = 0;
            int shown = -1;
            byte[] buffer = new byte[64 * 1024];
            try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(to)) {
                for (int n; (n = in.read(buffer)) > 0; ) {
                    out.write(buffer, 0, n);
                    digest.update(buffer, 0, n);
                    done += n;
                    int percent = size > 0 ? (int) ((done * 100) / size) : 0;
                    if (percent != shown) {
                        shown = percent;
                        notifyListeners("progress", new JSObject().put("percent", percent));
                    }
                }
            }
        } finally {
            connection.disconnect();
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) hex.append(String.format("%02x", b));
        return hex.toString();
    }

    @PluginMethod
    public void install(PluginCall call) {
        if (!apk().exists()) {
            call.reject("Download the update first");
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk());
        Intent open = new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(open);
        call.resolve();
    }
}
