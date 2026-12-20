package com.skyc.downloader;

import android.content.Context;
import android.content.Intent;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Iterator;
import java.util.concurrent.TimeUnit;
import okhttp3.Headers;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

public class MainActivity extends BridgeActivity {
    private static final OkHttpClient httpClient = new OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(120, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .build();

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(new SkycHttpBridge(this), "SkycNativeHttp");
        }
    }

    public static class SkycHttpBridge {
        private final Context context;

        public SkycHttpBridge(Context context) {
            this.context = context;
        }

        // Only the app's own releases and commit notices may leave the WebView.
        @JavascriptInterface
        public boolean openReleaseUrl(String url) {
            final String repo = "https://github.com/elskyx/Skyc-Downloader";
            if (url == null || !url.startsWith(repo)) return false;
            String path = url.substring(repo.length());
            if (!path.isEmpty() && !path.matches(
                    "/releases(/latest|/tag/v[0-9.]+|/download/v[0-9.]+/Skyc-v[0-9.]+[.]apk)?"
                    + "|/commit/[a-fA-F0-9]+|/commits/main")) return false;

            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                context.startActivity(intent);
                return true;
            } catch (RuntimeException unavailable) {
                return false;
            }
        }

        @JavascriptInterface
        public String request(String jsonPayload) {
            try {
                JSONObject payload = new JSONObject(jsonPayload);
                String url = payload.getString("url");
                String method = payload.optString("method", "GET").toUpperCase();
                JSONObject headersObj = payload.optJSONObject("headers");
                String bodyStr = payload.optString("body", null);

                Headers.Builder headersBuilder = new Headers.Builder();
                if (headersObj != null) {
                    Iterator<String> keys = headersObj.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        headersBuilder.add(key, headersObj.getString(key));
                    }
                }

                Request.Builder reqBuilder = new Request.Builder()
                        .url(url)
                        .headers(headersBuilder.build());

                if ("POST".equals(method) && bodyStr != null) {
                    String contentType = headersBuilder.get("Content-Type");
                    RequestBody reqBody = RequestBody.create(
                            bodyStr, MediaType.parse(contentType != null ? contentType : "application/json; charset=utf-8"));
                    reqBuilder.post(reqBody);
                } else {
                    reqBuilder.get();
                }

                try (Response response = httpClient.newCall(reqBuilder.build()).execute()) {
                    JSONObject result = new JSONObject();
                    result.put("status", response.code());
                    result.put("body", response.body() != null ? response.body().string() : "");
                    result.put("finalUrl", response.request().url().toString());
                    return result.toString();
                }
            } catch (Exception e) {
                try {
                    JSONObject err = new JSONObject();
                    err.put("status", 500);
                    err.put("error", e.getMessage());
                    return err.toString();
                } catch (Exception ignored) {
                    return "{\"status\":500}";
                }
            }
        }

        @JavascriptInterface
        public void scanFile(String filePath) {
            try {
                MediaScannerConnection.scanFile(
                    context,
                    new String[]{ filePath },
                    null,
                    (path, uri) -> {}
                );
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public String downloadFileNative(String jsonPayload) {
            try {
                JSONObject payload = new JSONObject(jsonPayload);
                String url = payload.getString("url");
                String filename = payload.getString("filename");
                String subfolder = payload.optString("subfolder", "Movies/Skyc");

                File root = Environment.getExternalStorageDirectory().getCanonicalFile();
                File folder = new File(subfolder);
                File targetDir = (folder.isAbsolute() ? folder : new File(root, subfolder)).getCanonicalFile();
                if (!targetDir.getPath().startsWith(root.getPath() + File.separator)) {
                    throw new IllegalArgumentException("Invalid storage folder");
                }
                if (!targetDir.isDirectory() && !targetDir.mkdirs() && !targetDir.isDirectory()) {
                    throw new java.io.IOException("Cannot create folder " + targetDir);
                }
                File targetFile = new File(targetDir, filename).getCanonicalFile();
                if (!targetDir.equals(targetFile.getParentFile())) {
                    throw new IllegalArgumentException("Invalid filename");
                }

                Request request = new Request.Builder()
                        .url(url)
                        .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36")
                        .build();

                try (Response response = httpClient.newCall(request).execute()) {
                    if (!response.isSuccessful()) {
                        JSONObject err = new JSONObject();
                        err.put("success", false);
                        err.put("error", "HTTP " + response.code());
                        return err.toString();
                    }

                    try (InputStream in = response.body().byteStream();
                         FileOutputStream out = new FileOutputStream(targetFile)) {
                        byte[] buffer = new byte[65536];
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            out.write(buffer, 0, read);
                        }
                        out.flush();
                    }
                }

                MediaScannerConnection.scanFile(
                        context,
                        new String[]{ targetFile.getAbsolutePath() },
                        null,
                        (path, uri) -> {}
                );

                JSONObject result = new JSONObject();
                result.put("success", true);
                result.put("fileSize", targetFile.length());
                result.put("path", targetFile.getAbsolutePath());
                return result.toString();
            } catch (Exception e) {
                try {
                    JSONObject err = new JSONObject();
                    err.put("success", false);
                    err.put("error", e.getMessage());
                    return err.toString();
                } catch (Exception ignored) {
                    return "{\"success\":false,\"error\":\"Unknown download error\"}";
                }
            }
        }
    }
}
