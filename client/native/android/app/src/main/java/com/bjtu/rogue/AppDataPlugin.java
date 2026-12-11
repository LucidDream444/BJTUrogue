package com.bjtu.rogue;

import android.content.Intent;
import android.net.Uri;
import android.util.AtomicFile;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import androidx.activity.result.ActivityResult;
import java.io.OutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

@CapacitorPlugin(name = "AppData")
public class AppDataPlugin extends Plugin {
    private final Object lock = new Object();
    private boolean recoveredPrimary = false;
    private File file() { return new File(getContext().getFilesDir(), "snapshot.json"); }
    private String validate(String raw) throws Exception {
        if (raw == null || raw.getBytes(StandardCharsets.UTF_8).length > 16 * 1024 * 1024) throw new Exception("Invalid snapshot size");
        JSONObject data = new JSONObject(raw);
        if (data.getInt("schemaVersion") != 1) throw new Exception("Unsupported snapshot version");
        JSONObject entries = data.getJSONObject("entries");
        java.util.Iterator<String> keys = entries.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (!key.startsWith("bjtu-rogue:") || !(entries.get(key) instanceof String)) throw new Exception("Invalid snapshot key");
        }
        return raw;
    }
    private String read(File target) throws Exception {
        try (FileInputStream input = new FileInputStream(target); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192]; int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toString("UTF-8");
        }
    }
    @PluginMethod
    public void load(PluginCall call) {
        synchronized (lock) {
            try {
                AtomicFile atomic = new AtomicFile(file());
                JSObject result = new JSObject();
                if (!file().exists() && !new File(file().getPath() + ".bak").exists()) {
                    result.put("snapshot", JSONObject.NULL); call.resolve(result); return;
                }
                String raw = new String(atomic.readFully(), StandardCharsets.UTF_8);
                try { result.put("snapshot", validate(raw)); }
                catch (Exception error) {
                    try (FileOutputStream preserved = new FileOutputStream(new File(getContext().getFilesDir(), "snapshot.preserved-" + System.currentTimeMillis() + ".json"))) {
                        preserved.write(raw.getBytes(StandardCharsets.UTF_8)); preserved.getFD().sync();
                    }
                    JSONObject parsed = null;
                    try { parsed = new JSONObject(raw); } catch (Exception ignored) {}
                    if (parsed != null && parsed.optInt("schemaVersion", 1) > 1) throw error;
                    result.put("snapshot", validate(read(new File(getContext().getFilesDir(), "snapshot.backup.json"))));
                    result.put("recovered", true);
                    recoveredPrimary = true;
                }
                call.resolve(result);
            } catch (Exception error) { call.reject("Local data preserved: " + error.getMessage()); }
        }
    }
    @PluginMethod
    public void save(PluginCall call) {
        synchronized (lock) {
            FileOutputStream stream = null;
            AtomicFile atomic = new AtomicFile(file());
            try {
                String raw = validate(call.getString("snapshot"));
                if (file().exists() && !recoveredPrimary) {
                    try {
                        String old = validate(read(file()));
                        AtomicFile backup = new AtomicFile(new File(getContext().getFilesDir(), "snapshot.backup.json"));
                        FileOutputStream copy = backup.startWrite();
                        try { copy.write(old.getBytes(StandardCharsets.UTF_8)); backup.finishWrite(copy); }
                        catch (Exception error) { backup.failWrite(copy); throw error; }
                    } catch (org.json.JSONException ignored) { /* Preserved corrupt primary cannot replace valid backup. */ }
                }
                stream = atomic.startWrite();
                stream.write(raw.getBytes(StandardCharsets.UTF_8));
                atomic.finishWrite(stream);
                recoveredPrimary = false;
                call.resolve();
            } catch (Exception error) { if (stream != null) atomic.failWrite(stream); call.reject(error.getMessage()); }
        }
    }
    @PluginMethod
    public void openExternal(PluginCall call) {
        try {
            Uri url = Uri.parse(call.getString("url", ""));
            boolean github = "github.com".equals(url.getHost()) && url.getPath().startsWith("/" + BuildConfig.DOWNLOAD_REPOSITORY + "/releases/") && !url.getEncodedPath().contains("%");
            Uri api = Uri.parse(BuildConfig.API_BASE);
            String apiPath = api.getPath() == null ? "" : api.getPath();
            String urlPath = url.getPath() == null ? "" : url.getPath();
            String adminBase = apiPath.replaceAll("api/?$", "admin/");
            boolean sameHost = api.getHost().equals(url.getHost()) && api.getPort() == url.getPort();
            boolean dashboard = sameHost && urlPath.equals(adminBase + "dashboard/");
            String enterToken = sameHost && urlPath.startsWith(adminBase + "enter/")
                ? urlPath.substring((adminBase + "enter/").length()) : "";
            boolean admin = dashboard || enterToken.matches("[A-Za-z0-9_-]{20,}/");
            if (!"https".equals(url.getScheme()) || url.getUserInfo() != null || url.getQuery() != null || url.getFragment() != null || !(github || admin)) throw new Exception("Forbidden URL");
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, url));
            call.resolve();
        } catch (Exception error) { call.reject("Forbidden external link"); }
    }
    @PluginMethod
    public void exportFile(PluginCall call) {
        String name = call.getString("name", "");
        String data = call.getString("data", "");
        if (!(name.equals("bjtu-progress.json") || name.equals("bjtu-scores.json")) || data.length() > 16 * 1024 * 1024) { call.reject("Invalid export"); return; }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "exportResult");
    }
    @ActivityCallback
    private void exportResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) { call.resolve(); return; }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(result.getData().getData())) {
            if (output == null) throw new Exception("Could not open export destination");
            output.write(call.getString("data", "").getBytes(StandardCharsets.UTF_8));
            call.resolve();
        } catch (Exception error) { call.reject(error.getMessage()); }
    }
}
