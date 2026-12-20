use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::str::FromStr;
use tauri::Emitter;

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
    file_size: u64,
}

#[derive(Deserialize)]
struct HttpRequestPayload {
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
}

#[derive(Serialize)]
struct HttpResponsePayload {
    status: u16,
    headers: HashMap<String, String>,
    data: String,
    url: String,
}

#[tauri::command]
async fn tauri_http_request(
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
) -> Result<HttpResponsePayload, String> {
    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36")
        .redirect(reqwest::redirect::Policy::limited(10))
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())?;

    let m_str = method.unwrap_or_else(|| "GET".to_string()).to_uppercase();
    let method_parsed = reqwest::Method::from_str(&m_str).unwrap_or(reqwest::Method::GET);

    let mut req = client.request(method_parsed, &url);

    if let Some(hdrs) = headers {
        let mut map = HeaderMap::new();
        for (k, v) in hdrs {
            if let (Ok(name), Ok(val)) = (HeaderName::from_str(&k), HeaderValue::from_str(&v)) {
                map.insert(name, val);
            }
        }
        req = req.headers(map);
    }

    if let Some(b) = body {
        req = req.body(b);
    }

    let response = req.send().await.map_err(|e| e.to_string())?;
    let status = response.status().as_u16();
    let final_url = response.url().to_string();

    let mut resp_headers = HashMap::new();
    for (k, v) in response.headers().iter() {
        if let Ok(val_str) = v.to_str() {
            resp_headers.insert(k.as_str().to_string(), val_str.to_string());
        }
    }

    let text_data = response.text().await.map_err(|e| e.to_string())?;

    Ok(HttpResponsePayload {
        status,
        headers: resp_headers,
        data: text_data,
        url: final_url,
    })
}

fn download_directory(folder: &str, filename: &str) -> Result<std::path::PathBuf, String> {
    use std::path::{Component, Path};
    if Path::new(filename).file_name() != Some(filename.as_ref()) || filename.contains(':') {
        return Err("Invalid filename".into());
    }
    let path = Path::new(folder);
    if path.components().any(|c| c == Component::ParentDir) {
        return Err("Invalid download folder".into());
    }
    if path.is_absolute() {
        return Ok(path.to_owned());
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
        Some("Downloads") => dirs::download_dir(),
        _ => return dirs::download_dir().map(|d| d.join(path)).ok_or("Downloads unavailable".into()),
    };
    Ok(base.ok_or("Media directory unavailable")?.join(parts.as_path()))
}

#[tauri::command]
async fn save_media_file(filename: String, subfolder: String, bytes: Vec<u8>) -> Result<String, String> {
    let target_dir = download_directory(&subfolder, &filename)?;

    fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;

    let target_file = target_dir.join(&filename);
    fs::write(&target_file, bytes).map_err(|e| e.to_string())?;

    Ok(target_file.to_string_lossy().to_string())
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
) -> Result<DownloadResult, String> {
    stream_to_disk(url, filename, subfolder, |progress| {
        let _ = app.emit("skyc://download-progress", progress);
    }).await
}

async fn stream_to_disk(
    url: String,
    filename: String,
    subfolder: String,
    emit: impl Fn(DownloadProgressPayload),
) -> Result<DownloadResult, String> {
    let target_dir = download_directory(&subfolder, &filename)?;

    fs::create_dir_all(&target_dir).map_err(|e| e.to_string())?;

    let target_file = target_dir.join(&filename);

    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36")
        .redirect(reqwest::redirect::Policy::limited(10))
        .timeout(std::time::Duration::from_secs(300))
        .build()
        .map_err(|e| e.to_string())?;

    let mut response = client.get(&url).send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    if !status.is_success() || status == reqwest::StatusCode::PARTIAL_CONTENT {
        return Err(format!("Download failed with HTTP {}", status));
    }

    let total_bytes = response.content_length();
    let mut downloaded_bytes = 0u64;
    let mut last_percent = 0u8;

    use tokio::io::AsyncWriteExt;
    let temp = tempfile::NamedTempFile::new_in(&target_dir).map_err(|e| e.to_string())?;
    let (handle, path) = temp.into_parts();
    let mut file = tokio::fs::File::from_std(handle);

    while let Some(chunk) = response.chunk().await.map_err(|e| format!("Stream read failed: {e}"))? {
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
    file.flush().await.map_err(|e| format!("Stream flush failed: {e}"))?;
    drop(file);
    path.persist(&target_file).map_err(|e| e.to_string())?;

    Ok(DownloadResult {
        path: target_file.to_string_lossy().to_string(),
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
            open_in_explorer
        ])
        .run(tauri::generate_context!())
        .expect("Error while running Skyc desktop application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn custom_directory_preserves_nested_folders() {
        assert_eq!(download_directory("Music/Skyc/Tests", "test.mp3").unwrap(),
                   dirs::audio_dir().unwrap().join("Skyc/Tests"));
        assert!(download_directory("Movies/../other", "test.mp4").is_err());
        assert!(download_directory("Movies", "../test.mp4").is_err());
    }

    #[tokio::test]
    async fn interrupted_body_preserves_original_file() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("test.mp4");
        fs::write(&target, b"original").unwrap();
        for length in [12, 3] {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let url = format!("http://{}/", listener.local_addr().unwrap());
            let server = tokio::spawn(async move {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut buf = [0; 1024];
                socket.read(&mut buf).await.unwrap();
                let response = format!("HTTP/1.1 200 OK\r\nContent-Length: {length}\r\nConnection: close\r\n\r\nabc");
                socket.write_all(response.as_bytes()).await.unwrap();
            });
            let result = stream_to_disk(url, "test.mp4".into(), dir.path().display().to_string(), |_| {}).await;
            server.await.unwrap();
            assert_eq!(result.is_ok(), length == 3);
            assert_eq!(fs::read_to_string(&target).unwrap(), if length == 3 { "abc" } else { "original" });
            assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
        }
    }
}
