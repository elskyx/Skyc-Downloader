package com.skyc.downloader;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import okhttp3.Headers;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import okio.BufferedSource;

public class MainActivity extends BridgeActivity {
    private static final String USER_AGENT =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36";
    private static final long MAX_IMAGE_BYTES = 20L * 1024 * 1024;
    private static final long MAX_REQUEST_BYTES = 20L * 1024 * 1024;
    private static final ExecutorService bridgeExecutor = Executors.newFixedThreadPool(4);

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
            WebView webView = this.bridge.getWebView();
            webView.addJavascriptInterface(new SkycHttpBridge(this, webView), "SkycNativeHttp");
        }
    }

    public static class SkycHttpBridge {
        private final Context context;
        private final WeakReference<WebView> webViewRef;

        public SkycHttpBridge(Context context, WebView webView) {
            this.context = context;
            this.webViewRef = new WeakReference<>(webView);
        }

        private static String jsQuote(String value) {
            return JSONObject.quote(value != null ? value : "")
                    .replace("\u2028", "\\u2028")
                    .replace("\u2029", "\\u2029");
        }

        private static boolean isValidRequestId(String requestId) {
            return requestId != null && !requestId.isEmpty() && requestId.length() <= 64;
        }

        private void deliverAsyncResult(String requestId, String jsonResult) {
            WebView webView = webViewRef.get();
            if (webView == null) return;
            String js = "window.__skycNativeResolve && window.__skycNativeResolve("
                    + jsQuote(requestId) + "," + jsQuote(jsonResult) + ");";
            webView.post(() -> {
                WebView target = webViewRef.get();
                if (target != null) {
                    target.evaluateJavascript(js, null);
                }
            });
        }

        @JavascriptInterface
        public void requestAsync(String requestId, String jsonPayload) {
            if (!isValidRequestId(requestId)) return;
            bridgeExecutor.execute(() -> deliverAsyncResult(requestId, request(jsonPayload)));
        }

        @JavascriptInterface
        public void fetchImageBytesAsync(String requestId, String jsonPayload) {
            if (!isValidRequestId(requestId)) return;
            bridgeExecutor.execute(() -> deliverAsyncResult(requestId, fetchImageBytes(jsonPayload)));
        }

        @JavascriptInterface
        public void downloadFileNativeAsync(String requestId, String jsonPayload) {
            if (!isValidRequestId(requestId)) return;
            bridgeExecutor.execute(() -> deliverAsyncResult(requestId, downloadFileNative(jsonPayload)));
        }

        private static void validateRemoteUrl(String url) throws IOException {
            if (url == null || url.isEmpty()) throw new IOException("Invalid URL");
            Uri uri = Uri.parse(url);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
            if (!"http".equals(scheme) && !"https".equals(scheme)) {
                throw new IOException("Only http and https URLs are allowed");
            }
            String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
            if ("169.254.169.254".equals(host)
                    || "metadata.google.internal".equals(host)
                    || "metadata.goog".equals(host)) {
                throw new IOException("Blocked metadata endpoint");
            }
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
                validateRemoteUrl(url);
                String method = payload.optString("method", "GET").toUpperCase();
                Headers headers = readHeaders(payload.optJSONObject("headers"));
                String bodyStr = payload.has("body") && !payload.isNull("body") ? payload.getString("body") : null;

                Request.Builder reqBuilder = new Request.Builder()
                        .url(url)
                        .headers(headers);

                if ("POST".equals(method) || "PUT".equals(method) || "PATCH".equals(method)) {
                    String contentType = headers.get("Content-Type");
                    RequestBody reqBody = RequestBody.create(
                            bodyStr != null ? bodyStr : "",
                            MediaType.parse(contentType != null ? contentType : "application/json; charset=utf-8"));
                    reqBuilder.method(method, reqBody);
                } else if ("DELETE".equals(method)) {
                    RequestBody reqBody = bodyStr != null
                            ? RequestBody.create(bodyStr, MediaType.parse(
                                    headers.get("Content-Type") != null ? headers.get("Content-Type") : "application/json; charset=utf-8"))
                            : null;
                    reqBuilder.method(method, reqBody);
                } else if ("HEAD".equals(method)) {
                    reqBuilder.head();
                } else {
                    reqBuilder.get();
                }

                try (Response response = httpClient.newCall(reqBuilder.build()).execute()) {
                    JSONObject result = new JSONObject();
                    result.put("status", response.code());
                    String respBody = "";
                    if (response.body() != null && !"HEAD".equals(method)) {
                        BufferedSource source = response.body().source();
                        if (source.request(MAX_REQUEST_BYTES + 1)) {
                            throw new IOException("Response exceeded 20 MB limit");
                        }
                        respBody = response.body().string();
                    }
                    result.put("body", respBody);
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

        private static Headers readHeaders(JSONObject json) throws JSONException {
            Headers.Builder headers = new Headers.Builder();
            if (json != null) {
                Iterator<String> keys = json.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    headers.set(key, json.getString(key));
                }
            }
            return headers.build();
        }

        /** Requests a file with the headers its host expects. Refuses errors and partial answers. */
        private static Response openMedia(JSONObject payload) throws IOException, JSONException {
            String url = payload.getString("url");
            validateRemoteUrl(url);
            Headers headers = readHeaders(payload.optJSONObject("headers"));
            Request.Builder request = new Request.Builder().url(url).headers(headers);
            if (headers.get("User-Agent") == null) request.header("User-Agent", USER_AGENT);

            Response response = httpClient.newCall(request.build()).execute();
            if (response.isSuccessful() && response.code() != 206 && response.body() != null) return response;
            response.close();
            throw new IOException("Download failed with HTTP " + response.code());
        }

        /** Peeks at the first bytes, which stay in the stream, and returns the extension to use. */
        private static String checkMedia(Response response, String kind, String ext) throws IOException {
            byte[] prefix = response.peekBody(MediaFile.PREFIX_BYTES).bytes();
            return MediaFile.check(prefix, kind, ext, response.header("Content-Type", ""));
        }

        private static String failure(Exception error) {
            try {
                JSONObject result = new JSONObject();
                result.put("success", false);
                result.put("error", error.getMessage() != null ? error.getMessage() : error.toString());
                return result.toString();
            } catch (JSONException impossible) {
                return "{\"success\":false,\"error\":\"Unknown download error\"}";
            }
        }

        /** Loads one picture for a PDF album. The WebView itself may not read it because of CORS. */
        @JavascriptInterface
        public String fetchImageBytes(String jsonPayload) {
            try (Response response = openMedia(new JSONObject(jsonPayload))) {
                checkMedia(response, "photo", "");
                BufferedSource source = response.body().source();
                if (source.request(MAX_IMAGE_BYTES + 1)) throw new IOException("The image is too large for a PDF");

                JSONObject result = new JSONObject();
                result.put("success", true);
                result.put("data", Base64.encodeToString(source.readByteArray(), Base64.NO_WRAP));
                return result.toString();
            } catch (Exception e) {
                return failure(e);
            }
        }

        /** Android 10 and older need the user's permission to write to shared storage. */
        private void requireStorageAccess() {
            if (Build.VERSION.SDK_INT > Build.VERSION_CODES.Q) return;
            String permission = Manifest.permission.WRITE_EXTERNAL_STORAGE;
            if (context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) return;
            if (context instanceof Activity) {
                Activity activity = (Activity) context;
                activity.runOnUiThread(() -> activity.requestPermissions(new String[]{ permission }, 4101));
            }
            throw new SecurityException("Allow storage access, then download again.");
        }

        @JavascriptInterface
        public String downloadFileNative(String jsonPayload) {
            File staging = null;
            try {
                JSONObject payload = new JSONObject(jsonPayload);
                String filename = payload.getString("filename");
                String subfolder = payload.optString("subfolder", "Movies/Skyc");
                requireStorageAccess();

                File root = Environment.getExternalStorageDirectory().getCanonicalFile();
                File folder = new File(subfolder);
                File targetDir = (folder.isAbsolute() ? folder : new File(root, subfolder)).getCanonicalFile();
                if (!targetDir.getPath().startsWith(root.getPath() + File.separator)) {
                    throw new IllegalArgumentException("Invalid storage folder");
                }
                if (!targetDir.isDirectory() && !targetDir.mkdirs() && !targetDir.isDirectory()) {
                    throw new java.io.IOException("Cannot create folder " + targetDir);
                }
                if (!targetDir.equals(new File(targetDir, filename).getCanonicalFile().getParentFile())) {
                    throw new IllegalArgumentException("Invalid filename");
                }

                File targetFile;
                String finalName;
                try (Response response = openMedia(payload)) {
                    ResponseBody body = response.body();
                    String ext = checkMedia(response, payload.optString("kind"), MediaFile.extension(filename));
                    finalName = MediaFile.withExtension(filename, ext);

                    // Keep the media extension for scoped storage and rename only on success.
                    staging = File.createTempFile(".skyc-", ext.isEmpty() ? ".part" : "." + ext, targetDir);
                    long expected = body.contentLength();
                    long written = 0;
                    try (InputStream in = body.byteStream();
                         FileOutputStream out = new FileOutputStream(staging)) {
                        byte[] buffer = new byte[65536];
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            out.write(buffer, 0, read);
                            written += read;
                        }
                        out.flush();
                    }
                    if (written == 0 || (expected >= 0 && written != expected)) {
                        throw new IOException("Empty or incomplete download");
                    }
                }

                targetFile = MediaFile.reserve(targetDir, finalName);
                if (!staging.renameTo(targetFile)) {
                    targetFile.delete();
                    throw new IOException("Cannot finalize download");
                }
                staging = null;
                scanFile(targetFile.getAbsolutePath());

                JSONObject result = new JSONObject();
                result.put("success", true);
                result.put("fileSize", targetFile.length());
                result.put("path", targetFile.getAbsolutePath());
                result.put("filename", targetFile.getName());
                return result.toString();
            } catch (Exception e) {
                return failure(e);
            } finally {
                if (staging != null) staging.delete();
            }
        }
    }
}
