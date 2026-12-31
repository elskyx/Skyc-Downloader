mod media;

use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::str::FromStr;
use std::time::Duration;
use tauri::Emitter;

const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
const MAX_HTTP_RESPONSE_BYTES: usize = 20 * 1024 * 1024;

#[derive(Serialize, Clone)]
struct DownloadProgressPayload {
    filename: String,
    downloaded: u64,
    total: Option<u64>,
    percent: u8,
}

#[derive(Serialize)]
struct DownloadResult {
    path: String,
    filename: String,
    file_size: u64,
}

struct MediaRequest {
    url: String,
    filename: String,
    subfolder: String,
    kind: String,
    headers: HashMap<String, String>,
}

#[derive(Serialize)]
struct HttpResponsePayload {
    status: u16,
    headers: HashMap<String, String>,
    data: String,
    url: String,
}

fn http_client() -> reqwest::ClientBuilder {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .redirect(reqwest::redirect::Policy::limited(10))
        .connect_timeout(Duration::from_secs(30))
}

fn header_map(headers: HashMap<String, String>) -> HeaderMap {
    headers
        .iter()
        .filter_map(|(name, value)| Some((HeaderName::from_str(name).ok()?, HeaderValue::from_str(value).ok()?)))
        .collect()
}

fn validate_remote_url(raw: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(raw).map_err(|_| "Invalid URL".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Only http and https URLs are allowed".into());
    }
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    if matches!(host.as_str(), "169.254.169.254" | "metadata.google.internal" | "metadata.goog") {
        return Err("Blocked metadata endpoint".into());
    }
    Ok(parsed)
}

fn decode_response_text(bytes: &[u8], content_type: &str) -> String {
    let lower = content_type.to_ascii_lowercase();
    if lower.contains("charset=iso-8859-1") || lower.contains("charset=latin1") || lower.contains("charset=latin-1") {
        return bytes.iter().map(|&b| b as char).collect();
    }
    String::from_utf8_lossy(bytes).into_owned()
}

#[tauri::command]
async fn tauri_http_request(
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
) -> Result<HttpResponsePayload, String> {
    let validated = validate_remote_url(&url)?;
    let client = http_client().timeout(Duration::from_secs(45)).build().map_err(|e| e.to_string())?;

    let m_str = method.unwrap_or_else(|| "GET".to_string()).to_uppercase();
    let method_parsed = reqwest::Method::from_str(&m_str).unwrap_or(reqwest::Method::GET);

    let mut req = client.request(method_parsed, validated);

    if let Some(hdrs) = headers {
        req = req.headers(header_map(hdrs));
    }

    if let Some(b) = body {
        req = req.body(b);
    }

    let mut response = req.send().await.map_err(|e| e.to_string())?;
    let status = response.status().as_u16();
    let final_url = response.url().to_string();

    let mut resp_headers = HashMap::new();
    for (k, v) in response.headers().iter() {
        if let Ok(val_str) = v.to_str() {
            resp_headers.insert(k.as_str().to_string(), val_str.to_string());
        }
    }
    let content_type = resp_headers.get("content-type").map(String::as_str).unwrap_or_default();

    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if bytes.len().saturating_add(chunk.len()) > MAX_HTTP_RESPONSE_BYTES {
            return Err("Response exceeded 20 MB limit".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    let text_data = decode_response_text(&bytes, content_type);

    Ok(HttpResponsePayload {
        status,
        headers: resp_headers,
        data: text_data,
        url: final_url,
    })
}

fn is_allowed_user_dir(path: &std::path::Path) -> bool {
    [
        dirs::audio_dir(),
        dirs::picture_dir(),
        dirs::video_dir(),
        dirs::download_dir(),
        dirs::document_dir(),
    ]
    .into_iter()
    .flatten()
    .any(|root| path.starts_with(&root))
}

fn download_directory_with_policy(
    folder: &str,
    filename: &str,
    allow_any_absolute: bool,
) -> Result<std::path::PathBuf, String> {
    use std::path::{Component, Path};
    if Path::new(filename).file_name() != Some(filename.as_ref()) || filename.contains(':') {
        return Err("Invalid filename".into());
    }
    let path = Path::new(folder);
    if path.components().any(|c| c == Component::ParentDir) {
        return Err("Invalid download folder".into());
    }
    if path.is_absolute() {
        if allow_any_absolute || is_allowed_user_dir(path) {
            return Ok(path.to_owned());
        }
        return Err("Download folder must be inside your media or Downloads directory".into());
    }
    let mut parts = path.components();
    let first = parts.next().ok_or("Missing download folder")?;
    if !matches!(first, Component::Normal(_)) {
        return Err("Invalid download folder".into());
    }
    let base = match first.as_os_str().to_str() {
        Some("Music") => dirs::audio_dir(),
        Some("Pictures") => dirs::picture_dir(),
        Some("Movies") => dirs::video_dir(),
        Some("Downloads" | "Download") => dirs::download_dir(),
        _ => return dirs::download_dir().map(|d| d.join(path)).ok_or("Downloads unavailable".into()),
    };
    Ok(base.ok_or("Media directory unavailable")?.join(parts.as_path()))
}

#[cfg(test)]
fn download_directory(folder: &str, filename: &str) -> Result<std::path::PathBuf, String> {
    download_directory_with_policy(folder, filename, false)
}

/// Saves the temporary file as `filename`, or as "name (2).ext" and so on. Never replaces a file.
fn keep_as(mut temp: tempfile::TempPath, dir: &std::path::Path, filename: &str) -> Result<(std::path::PathBuf, String), String> {
    let ext = media::extension(filename);
    let (stem, dot_ext) = match ext {
        "" => (filename, String::new()),
        _ => (&filename[..filename.len() - ext.len() - 1], format!(".{ext}")),
    };
    let mut name = filename.to_string();
    let mut number = 1;
    loop {
        let target = dir.join(&name);
        match temp.persist_noclobber(&target) {
            Ok(()) => return Ok((target, name)),
            Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => temp = e.path,
            Err(e) => return Err(e.error.to_string()),
        }
        number += 1;
        name = format!("{stem} ({number}){dot_ext}");
    }
}

async fn save_media_file_with_policy(
    filename: String,
    subfolder: String,
    bytes: Vec<u8>,
    allow_any_absolute: bool,
) -> Result<String, String> {
    use std::io::Write;

    let target_dir = download_directory_with_policy(&subfolder, &filename, allow_any_absolute)?;
    media::check(&bytes, "", media::extension(&filename), "")?;

    fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;

    let mut temp = tempfile::NamedTempFile::new_in(&target_dir).map_err(|e| e.to_string())?;
    temp.write_all(&bytes).map_err(|e| e.to_string())?;
    let (target_file, _) = keep_as(temp.into_temp_path(), &target_dir, &filename)?;

    Ok(target_file.to_string_lossy().to_string())
}

#[tauri::command]
async fn save_media_file(filename: String, subfolder: String, bytes: Vec<u8>) -> Result<String, String> {
    save_media_file_with_policy(filename, subfolder, bytes, false).await
}

#[tauri::command]
fn open_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        Command::new("explorer")
            .arg("/select,")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn download_media_stream(
    app: tauri::AppHandle,
    url: String,
    filename: String,
    subfolder: String,
    kind: String,
    headers: HashMap<String, String>,
) -> Result<DownloadResult, String> {
    stream_to_disk_with_policy(MediaRequest { url, filename, subfolder, kind, headers }, false, |progress| {
        let _ = app.emit("skyc://download-progress", progress);
    }).await
}

/// Loads one picture for a PDF album. The WebView itself may not read it because of CORS.
#[tauri::command]
async fn fetch_image_bytes(url: String, headers: HashMap<String, String>) -> Result<tauri::ipc::Response, String> {
    image_bytes(&url, headers).await.map(tauri::ipc::Response::new)
}

async fn image_bytes(url: &str, headers: HashMap<String, String>) -> Result<Vec<u8>, String> {
    const LIMIT: usize = 20 * 1024 * 1024;
    let (mut response, mime) = open_media(url, headers).await?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| format!("Image read failed: {e}"))? {
        bytes.extend_from_slice(&chunk);
        if bytes.len() > LIMIT {
            return Err("The image is too large for a PDF".into());
        }
    }
    media::check(&bytes, "photo", "", &mime)?;
    Ok(bytes)
}

/// Requests a file and returns it with its declared type. Refuses errors and partial answers.
async fn open_media(url: &str, headers: HashMap<String, String>) -> Result<(reqwest::Response, String), String> {
    let validated = validate_remote_url(url)?;
    // No limit on the total time: a long video may take many minutes. A silent server may not.
    let client = http_client().read_timeout(Duration::from_secs(60)).build().map_err(|e| e.to_string())?;
    let response = client.get(validated).headers(header_map(headers)).send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    if !status.is_success() || status == reqwest::StatusCode::PARTIAL_CONTENT {
        return Err(format!("Download failed with HTTP {status}"));
    }
    let mime = response.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or_default().to_string();
    Ok((response, mime))
}

#[cfg(test)]
async fn stream_to_disk(
    request: MediaRequest,
    emit: impl Fn(DownloadProgressPayload),
) -> Result<DownloadResult, String> {
    stream_to_disk_with_policy(request, true, emit).await
}

async fn stream_to_disk_with_policy(
    request: MediaRequest,
    allow_any_absolute: bool,
    emit: impl Fn(DownloadProgressPayload),
) -> Result<DownloadResult, String> {
    let MediaRequest { url, filename, subfolder, kind, headers } = request;
    let target_dir = download_directory_with_policy(&subfolder, &filename, allow_any_absolute)?;

    fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;

    let (mut response, mime) = open_media(&url, headers).await?;
    let check = |prefix: &[u8]| media::check(prefix, &kind, media::extension(&filename), &mime);

    let total_bytes = response.content_length();
    let mut downloaded_bytes = 0u64;
    let mut last_percent = 0u8;
    let mut prefix = Vec::with_capacity(media::PREFIX_SIZE);
    let mut ext = None;

    use tokio::io::AsyncWriteExt;
    let temp = tempfile::NamedTempFile::new_in(&target_dir).map_err(|e| e.to_string())?;
    let (handle, path) = temp.into_parts();
    let mut file = tokio::fs::File::from_std(handle);

    while let Some(chunk) = response.chunk().await.map_err(|e| format!("Stream read failed: {e}"))? {
        // The first bytes can be split over multiple HTTP chunks.
        if ext.is_none() {
            let take = chunk.len().min(media::PREFIX_SIZE - prefix.len());
            prefix.extend_from_slice(&chunk[..take]);
            if prefix.len() == media::PREFIX_SIZE {
                ext = Some(check(&prefix)?);
            }
        }
        file.write_all(&chunk).await.map_err(|e| format!("Stream write failed: {e}"))?;
        downloaded_bytes += chunk.len() as u64;

        if let Some(total) = total_bytes {
            if total > 0 {
                let pct = ((downloaded_bytes as f64 / total as f64) * 100.0).min(99.0) as u8;
                if pct != last_percent {
                    last_percent = pct;
                    emit(DownloadProgressPayload {
                        filename: filename.clone(),
                        downloaded: downloaded_bytes,
                        total: Some(total),
                        percent: pct,
                    });
                }
            }
        } else {
            emit(DownloadProgressPayload {
                filename: filename.clone(),
                downloaded: downloaded_bytes,
                total: None,
                percent: 0,
            });
        }
    }

    if downloaded_bytes == 0 || total_bytes.is_some_and(|size| size != downloaded_bytes) {
        return Err("Empty or incomplete download".into());
    }
    let ext = match ext {
        Some(ext) => ext,
        None => check(&prefix)?,
    };
    file.flush().await.map_err(|e| format!("Stream flush failed: {e}"))?;
    drop(file);
    let (target_file, filename) = keep_as(path, &target_dir, &media::with_extension(&filename, &ext))?;

    Ok(DownloadResult {
        path: target_file.to_string_lossy().to_string(),
        filename,
        file_size: downloaded_bytes,
    })
}

pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            tauri_http_request,
            save_media_file,
            download_media_stream,
            fetch_image_bytes,
            open_in_explorer
        ])
        .run(tauri::generate_context!())
        .expect("Error while running Skyc desktop application");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(url: String, filename: &str, folder: &std::path::Path, kind: &str) -> MediaRequest {
        MediaRequest {
            url,
            filename: filename.into(),
            subfolder: folder.display().to_string(),
            kind: kind.into(),
            headers: HashMap::new(),
        }
    }

    /// Answers one request with raw bytes and returns what the client asked.
    async fn serve_once(response: Vec<u8>) -> (String, tokio::task::JoinHandle<String>) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = [0; 2048];
            let read = socket.read(&mut buf).await.unwrap();
            socket.write_all(&response).await.unwrap();
            String::from_utf8_lossy(&buf[..read]).into_owned()
        });
        (url, server)
    }

    #[test]
    fn custom_directory_preserves_nested_folders() {
        assert_eq!(download_directory("Music/Skyc/Tests", "test.mp3").unwrap(),
                   dirs::audio_dir().unwrap().join("Skyc/Tests"));
        assert_eq!(download_directory("Download/Skyc", "notes.zip").unwrap(),
                   dirs::download_dir().unwrap().join("Skyc"));
        assert!(download_directory("Movies/../other", "test.mp4").is_err());
        assert!(download_directory("Movies", "../test.mp4").is_err());
        let outside = tempfile::tempdir().unwrap();
        assert!(download_directory(&outside.path().display().to_string(), "test.mp4").is_err());
    }

    #[test]
    fn remote_url_and_charset_helpers_guard_inputs() {
        assert!(validate_remote_url("https://example.org/file.mp4").is_ok());
        assert!(validate_remote_url("http://127.0.0.1:9000/").is_ok());
        assert!(validate_remote_url("file:///etc/passwd").is_err());
        assert!(validate_remote_url("http://169.254.169.254/latest/meta-data/").is_err());
        assert!(validate_remote_url("http://metadata.google.internal/").is_err());
        assert_eq!(decode_response_text(&[0x63, 0x61, 0x66, 0xe9], "text/html; charset=ISO-8859-1"), "café");
        assert_eq!(decode_response_text("café".as_bytes(), "application/json; charset=utf-8"), "café");
    }

    #[tokio::test]
    async fn error_documents_never_replace_saved_media() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("video.mp4");
        fs::write(&target, b"original").unwrap();

        for (mime, body) in [
            ("Text/HTML; charset=UTF-8", "login required"),
            ("application/problem+json", "null"),
            ("application/octet-stream", "<!doctype html><title>Challenge</title>"),
            ("video/mp4", "{\"error\":\"not available\"}"),
            ("audio/mpeg", "[{\"message\":\"unavailable\"}]"),
        ] {
            // "file" is the lenient mode, so it has to refuse these as well.
            for kind in ["video", "file"] {
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: {mime}\r\nTransfer-Encoding: chunked\r\n\r\n\
                     3\r\n\u{feff}\r\n2\r\n \t\r\n{:x}\r\n{body}\r\n0\r\n\r\n",
                    body.len()
                );
                let (url, server) = serve_once(response.into_bytes()).await;
                let result = stream_to_disk(request(url, "video.mp4", dir.path(), kind), |_| {}).await;
                server.await.unwrap();
                assert!(result.err().unwrap().contains("instead of"), "{mime} {kind}");
                assert_eq!(fs::read(&target).unwrap(), b"original");
                assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
            }
        }
    }

    #[tokio::test]
    async fn custom_headers_are_sent_and_the_real_type_names_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let mut png = b"\x89PNG\r\n\x1a\n".to_vec();
        png.resize(2048, 0);
        let mut response = format!("HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: {}\r\n\r\n", png.len()).into_bytes();
        response.extend_from_slice(&png);
        let referer = || HashMap::from([("Referer".to_string(), "https://example.org/".to_string())]);

        let (url, server) = serve_once(response.clone()).await;
        let mut wanted = request(url, "cover.jpg", dir.path(), "photo");
        wanted.headers = referer();
        let saved = stream_to_disk(wanted, |_| {}).await.unwrap();
        assert!(server.await.unwrap().to_lowercase().contains("referer: https://example.org/"));
        assert_eq!(saved.filename, "cover.png");
        assert_eq!(saved.file_size, 2048);
        assert_eq!(fs::read(dir.path().join("cover.png")).unwrap(), png);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);

        let (url, server) = serve_once(response).await;
        assert_eq!(image_bytes(&url, referer()).await.unwrap(), png);
        assert!(server.await.unwrap().to_lowercase().contains("referer: https://example.org/"));
    }

    #[tokio::test]
    async fn byte_save_rejects_invalid_payloads_and_accepts_binary() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("video.mp4");
        let folder = dir.path().display().to_string();
        let mut media = b"\0\0\0\x18ftypmp42".to_vec();
        media.resize(2048, 0);
        save_media_file_with_policy("video.mp4".into(), folder.clone(), media.clone(), true).await.unwrap();
        for invalid in [vec![], b" \t\n".to_vec(), b"<html>".to_vec(), b"{}".to_vec()] {
            assert!(save_media_file_with_policy("video.mp4".into(), folder.clone(), invalid, true).await.is_err());
        }
        assert_eq!(fs::read(&target).unwrap(), media);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[tokio::test]
    async fn a_taken_name_gets_a_number() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().display().to_string();
        let mut media = b"\0\0\0\x18ftypmp42".to_vec();
        media.resize(2048, 0);
        for expected in ["Vol. 2 final.mp4", "Vol. 2 final (2).mp4", "Vol. 2 final (3).mp4"] {
            let saved = save_media_file_with_policy("Vol. 2 final.mp4".into(), folder.clone(), media.clone(), true).await.unwrap();
            assert_eq!(std::path::Path::new(&saved).file_name().unwrap(), expected);
        }
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 3);
    }

    #[tokio::test]
    async fn interrupted_body_preserves_original_file() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("test.mp4");
        fs::write(&target, b"original").unwrap();
        for length in [12, 3] {
            let response = format!("HTTP/1.1 200 OK\r\nContent-Length: {length}\r\nConnection: close\r\n\r\nabc");
            let (url, server) = serve_once(response.into_bytes()).await;
            let result = stream_to_disk(request(url, "test.mp4", dir.path(), "file"), |_| {}).await;
            server.await.unwrap();
            assert_eq!(result.is_ok(), length == 3);
            assert_eq!(fs::read_to_string(&target).unwrap(), "original");
            assert_eq!(fs::read_dir(dir.path()).unwrap().count(), if length == 3 { 2 } else { 1 });
            if let Ok(saved) = result {
                assert_eq!(saved.filename, "test (2).mp4");
                assert_eq!(fs::read_to_string(dir.path().join(&saved.filename)).unwrap(), "abc");
            }
        }
    }
}
