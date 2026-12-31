//! Recognises a download by its first bytes, with the same rules as
//! public/js/utils/mediaFile.js. The test below and its JavaScript and Java
//! counterparts read one table: tests/fixtures/media-signatures.tsv.

pub const PREFIX_SIZE: usize = 512;

const PHOTO: &[&str] = &["photo"];
const VIDEO: &[&str] = &["video"];
const AUDIO: &[&str] = &["audio"];
const VIDEO_OR_AUDIO: &[&str] = &["video", "audio"];

struct Media {
    ext: &'static str,
    kinds: &'static [&'static str],
}

fn identify(bytes: &[u8]) -> Option<Media> {
    let at = |i: usize| bytes.get(i).copied().unwrap_or(0);
    let media = |ext, kinds| Some(Media { ext, kinds });

    for (magic, ext, kinds) in [
        (&b"\xff\xd8\xff"[..], "jpg", PHOTO),
        (b"\x89PNG", "png", PHOTO),
        (b"GIF87a", "gif", PHOTO),
        (b"GIF89a", "gif", PHOTO),
        (b"ID3", "mp3", AUDIO),
        (b"fLaC", "flac", AUDIO),
        (b"OggS", "ogg", VIDEO_OR_AUDIO),
        (b"FLV", "flv", VIDEO),
        (b"\x1a\x45\xdf\xa3", "webm", VIDEO_OR_AUDIO),
    ] {
        if bytes.starts_with(magic) {
            return media(ext, kinds);
        }
    }
    if bytes.starts_with(b"RIFF") {
        return match bytes.get(8..12) {
            Some(b"WEBP") => media("webp", PHOTO),
            Some(b"WAVE") => media("wav", AUDIO),
            Some(b"AVI ") => media("avi", VIDEO),
            _ => None,
        };
    }
    if at(0) == 0x47 && at(188) == 0x47 {
        return media("ts", VIDEO);
    }

    // MPEG audio without tags starts directly with a frame header.
    if at(0) == 0xff && at(1) & 0xf6 == 0xf0 {
        return media("aac", AUDIO);
    }
    if at(0) == 0xff && at(1) & 0xe0 == 0xe0 {
        let layer = (at(1) >> 1) & 3;
        let version = (at(1) >> 3) & 3;
        let usable = version != 1 && at(2) >> 4 != 15 && (at(2) >> 2) & 3 != 3;
        if (layer == 1 || layer == 2) && usable {
            return media("mp3", AUDIO);
        }
    }

    match bytes.get(4..8)? {
        b"ftyp" => match bytes.get(8..12) {
            Some(b"avif" | b"avis") => media("avif", PHOTO),
            Some(b"heic" | b"heix" | b"hevc" | b"hevx" | b"mif1" | b"msf1") => media("heic", PHOTO),
            _ => media("mp4", VIDEO_OR_AUDIO),
        },
        b"styp" | b"moov" | b"moof" | b"mdat" | b"free" | b"skip" | b"wide" | b"sidx" => {
            media("mp4", VIDEO_OR_AUDIO)
        }
        _ => None,
    }
}

/// Text after `word`, when `text` starts with exactly that word.
fn after_word<'a>(text: &'a str, word: &str) -> Option<&'a str> {
    let rest = text.get(word.len()..)?;
    let same = text[..word.len()].eq_ignore_ascii_case(word);
    (same && !rest.starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_')).then_some(rest)
}

fn is_html_tag(tag: &str) -> bool {
    if let Some(rest) = after_word(tag, "!doctype") {
        return rest.starts_with(char::is_whitespace) && after_word(rest.trim_start(), "html").is_some();
    }
    tag.starts_with("!--")
        || ["html", "head", "body", "title", "script", "meta", "div", "form"]
            .iter()
            .any(|name| after_word(tag, name).is_some())
}

fn is_xml_tag(tag: &str) -> bool {
    let rest = tag.trim_start_matches(|c: char| c.is_ascii_alphanumeric() || "_:.-".contains(c));
    after_word(tag, "?xml").is_some()
        || (tag.starts_with(|c: char| c.is_ascii_alphabetic())
            && (rest.starts_with(char::is_whitespace) || rest.starts_with('>') || rest.starts_with("/>")))
}

fn is_json(text: &str) -> bool {
    if let Some(rest) = text.strip_prefix('{') {
        return rest.trim_start().starts_with(['"', '}']);
    }
    text.strip_prefix('[').map(str::trim_start).is_some_and(|rest| {
        rest.starts_with(|c: char| c.is_ascii_digit() || "\"{[]-".contains(c))
            || ["true", "false", "null"].iter().any(|word| rest.starts_with(word))
    })
}

/// Names the kind of document that was sent in place of media.
fn document_type(bytes: &[u8], mime: &str) -> Option<&'static str> {
    let decoded = String::from_utf8_lossy(bytes);
    let text = decoded.trim_start_matches(|c: char| c.is_whitespace() || c == '\u{feff}');
    let tag = text.strip_prefix('<');

    if text.is_empty() {
        return Some("empty");
    }
    if mime.contains("mpegurl") || after_word(text, "#EXTM3U").is_some() {
        return Some("playlist");
    }
    if mime == "text/html" || mime == "application/xhtml+xml" || tag.is_some_and(is_html_tag) {
        return Some("html");
    }
    if mime.ends_with("/json") || mime.ends_with("+json") || is_json(text) {
        return Some("json");
    }
    if mime.ends_with("/xml") || mime.ends_with("+xml") || tag.is_some_and(is_xml_tag) {
        return Some("xml");
    }
    // Media always carries control bytes this early; an error message never does.
    let printable = |b: &u8| matches!(*b, 9 | 10 | 13 | 0x20..=0x7e | 0x80..);
    (mime.starts_with("text/") || bytes.iter().all(printable)).then_some("text")
}

fn document_error(document: &str) -> &'static str {
    match document {
        "empty" => "Empty or incomplete download. Refresh the link and retry.",
        "playlist" => "The server returned a streaming playlist instead of a media file. Try another format.",
        "html" => "The server returned HTML instead of media. Check that the link is public.",
        "json" => "The server returned JSON instead of media. Try another format or refresh the link.",
        "xml" => "The server returned XML instead of media. Refresh the link and retry.",
        _ => "The server returned text instead of media. Refresh the link and retry.",
    }
}

fn same_container(found: &str) -> &[&str] {
    match found {
        "mp4" => &["mp4", "m4v", "mov", "3gp", "m4a", "m4b"],
        "webm" => &["webm", "mkv", "mka", "weba"],
        "ogg" => &["ogg", "oga", "ogv", "opus"],
        "jpg" => &["jpg", "jpeg"],
        "heic" => &["heic", "heif"],
        "ts" => &["ts", "m2ts", "mts"],
        _ => &[],
    }
}

/// Checks the first bytes of a download and returns the extension to save it with.
/// `kind` is "video", "audio" or "photo". Any other value only refuses pages and
/// API errors, because a shared file can be of every type.
pub fn check(bytes: &[u8], kind: &str, ext: &str, mime: &str) -> Result<String, String> {
    let head = &bytes[..bytes.len().min(PREFIX_SIZE)];
    let declared = ext.to_ascii_lowercase();
    let mime = mime.split(';').next().unwrap_or_default().trim().to_ascii_lowercase();
    let strict = matches!(kind, "video" | "audio" | "photo");
    let found = identify(head);

    if found.is_none() {
        if let Some(document) = document_type(head, &mime) {
            let own_type = match declared.as_str() {
                "htm" => "html",
                "svg" => "xml",
                other => other,
            };
            if strict || !(document == "text" || document == "playlist" || document == own_type) {
                return Err(document_error(document).into());
            }
        }
    }
    if !strict {
        return Ok(declared);
    }

    let Some(found) = found else {
        let family = if kind == "photo" { "image" } else { kind };
        if mime.split('/').next() == Some(family) {
            return Ok(declared);
        }
        return Err(format!("The server did not return a recognisable {kind} file. Try another format."));
    };
    let name = found.ext.to_ascii_uppercase();
    if !found.kinds.contains(&kind) {
        return Err(format!("Expected {kind}, but the server returned {} ({name}). Try another format.", found.kinds[0]));
    }
    let lossless = |ext: &str| matches!(ext, "flac" | "wav");
    if lossless(&declared) && !lossless(found.ext) {
        return Err(format!(
            "The source sent compressed {name} audio, not the {} file that was requested.",
            declared.to_ascii_uppercase()
        ));
    }
    if kind == "audio" && found.ext == "mp4" {
        return Ok(if declared == "m4b" { "m4b" } else { "m4a" }.into());
    }
    Ok(if same_container(found.ext).contains(&declared.as_str()) { declared } else { found.ext.into() })
}

/// The extension of a file name. Titles may contain dots, so a longer tail does not count.
pub fn extension(name: &str) -> &str {
    let tail = name.rsplit_once('.').map_or("", |(_, tail)| tail);
    if tail.len() <= 5 && tail.bytes().all(|b| b.is_ascii_alphanumeric()) { tail } else { "" }
}

/// Replaces the extension of a file name when the check returned another one.
pub fn with_extension(name: &str, ext: &str) -> String {
    let current = extension(name);
    if ext.is_empty() || current.eq_ignore_ascii_case(ext) {
        return name.into();
    }
    let stem = if current.is_empty() { name } else { &name[..name.len() - current.len() - 1] };
    format!("{stem}.{ext}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_signature_is_judged_as_the_shared_table_says() {
        let table = include_str!("../../tests/fixtures/media-signatures.tsv");
        let rows: Vec<&str> = table.lines().skip(1).filter(|row| !row.is_empty()).collect();
        assert!(rows.len() > 40);
        for row in rows {
            let [hex, mime, kind, ext, expected] = row.split('\t').collect::<Vec<_>>()[..] else {
                panic!("five columns expected: {row}");
            };
            let bytes: Vec<u8> = (0..hex.len())
                .step_by(2)
                .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
                .collect();
            let result = check(&bytes, kind, ext, mime);
            assert_eq!(result.as_deref().unwrap_or("REJECT"), expected, "{row}");
        }
    }

    #[test]
    fn only_a_real_extension_is_replaced() {
        assert_eq!(with_extension("cover.jpg", "png"), "cover.png");
        assert_eq!(with_extension("cover.JPG", "jpg"), "cover.JPG");
        assert_eq!(with_extension("Vol. 2 final", "mp4"), "Vol. 2 final.mp4");
    }
}
