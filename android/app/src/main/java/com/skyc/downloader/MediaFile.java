package com.skyc.downloader;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Recognises a download by its first bytes, with the same rules as
 * public/js/utils/mediaFile.js. MediaFileTest and its JavaScript and Rust
 * counterparts read one table: tests/fixtures/media-signatures.tsv.
 */
final class MediaFile {
    static final int PREFIX_BYTES = 512;

    private static final List<String> MP4_BOXES = Arrays.asList(
            "ftyp", "styp", "moov", "moof", "mdat", "free", "skip", "wide", "sidx");
    private static final List<String> AVIF_BRANDS = Arrays.asList("avif", "avis");
    private static final List<String> HEIC_BRANDS = Arrays.asList("heic", "heix", "hevc", "hevx", "mif1", "msf1");
    private static final List<String> LOSSLESS = Arrays.asList("flac", "wav");
    private static final List<String> MEDIA_KINDS = Arrays.asList("video", "audio", "photo");

    private static final Pattern HTML = Pattern.compile(
            "<(?:!doctype\\s+html\\b|!--|(?:html|head|body|title|script|meta|div|form)\\b)", Pattern.CASE_INSENSITIVE);
    private static final Pattern JSON = Pattern.compile(
            "\\{\\s*[\"\\}]|\\[\\s*(?:[\"\\{\\[\\]\\d-]|true|false|null)");
    private static final Pattern XML = Pattern.compile(
            "<(?:\\?xml\\b|[a-z][\\w:.-]*(?:\\s|/?>))", Pattern.CASE_INSENSITIVE);
    private static final Pattern EXTENSION = Pattern.compile("\\.([A-Za-z0-9]{1,5})$");

    private final String ext;
    private final List<String> kinds;

    private MediaFile(String ext, String... kinds) {
        this.ext = ext;
        this.kinds = Arrays.asList(kinds);
    }

    /** Returns the media behind a known signature, otherwise null. */
    private static MediaFile identify(byte[] bytes) {
        // ISO-8859-1 keeps every byte as one character of the same value.
        String head = new String(bytes, StandardCharsets.ISO_8859_1);

        if (head.startsWith("\u00ff\u00d8\u00ff")) return new MediaFile("jpg", "photo");
        if (head.startsWith("\u0089PNG")) return new MediaFile("png", "photo");
        if (head.startsWith("GIF87a") || head.startsWith("GIF89a")) return new MediaFile("gif", "photo");
        if (head.startsWith("RIFF")) {
            if (head.startsWith("WEBP", 8)) return new MediaFile("webp", "photo");
            if (head.startsWith("WAVE", 8)) return new MediaFile("wav", "audio");
            if (head.startsWith("AVI ", 8)) return new MediaFile("avi", "video");
            return null;
        }
        if (head.startsWith("ID3")) return new MediaFile("mp3", "audio");
        if (head.startsWith("fLaC")) return new MediaFile("flac", "audio");
        if (head.startsWith("OggS")) return new MediaFile("ogg", "audio", "video");
        if (head.startsWith("FLV")) return new MediaFile("flv", "video");
        if (head.startsWith("\u001aE\u00df\u00a3")) return new MediaFile("webm", "video", "audio");
        if (at(bytes, 0) == 0x47 && at(bytes, 188) == 0x47) return new MediaFile("ts", "video");

        // MPEG audio without tags starts directly with a frame header.
        int second = at(bytes, 1);
        int third = at(bytes, 2);
        if (at(bytes, 0) == 0xff && (second & 0xf6) == 0xf0) return new MediaFile("aac", "audio");
        if (at(bytes, 0) == 0xff && (second & 0xe0) == 0xe0) {
            int layer = (second >> 1) & 3;
            int version = (second >> 3) & 3;
            boolean usable = version != 1 && (third >> 4) != 15 && ((third >> 2) & 3) != 3;
            if ((layer == 1 || layer == 2) && usable) return new MediaFile("mp3", "audio");
        }

        if (head.length() < 8 || !MP4_BOXES.contains(head.substring(4, 8))) return null;
        String brand = head.startsWith("ftyp", 4) && head.length() >= 12 ? head.substring(8, 12) : "";
        if (AVIF_BRANDS.contains(brand)) return new MediaFile("avif", "photo");
        if (HEIC_BRANDS.contains(brand)) return new MediaFile("heic", "photo");
        return new MediaFile("mp4", "video", "audio");
    }

    private static int at(byte[] bytes, int index) {
        return index < bytes.length ? bytes[index] & 0xff : 0;
    }

    /** Names the kind of document that was sent in place of media, or "". */
    private static String documentType(byte[] bytes, String mime) {
        String text = new String(bytes, StandardCharsets.UTF_8);
        int start = 0;
        while (start < text.length() && (Character.isWhitespace(text.charAt(start)) || text.charAt(start) == '\uFEFF')) start++;
        text = text.substring(start);

        if (text.isEmpty()) return "empty";
        if (mime.contains("mpegurl") || text.regionMatches(true, 0, "#EXTM3U", 0, 7)) return "playlist";
        if (mime.equals("text/html") || mime.equals("application/xhtml+xml") || HTML.matcher(text).lookingAt()) return "html";
        if (mime.endsWith("/json") || mime.endsWith("+json") || JSON.matcher(text).lookingAt()) return "json";
        if (mime.endsWith("/xml") || mime.endsWith("+xml") || XML.matcher(text).lookingAt()) return "xml";
        return mime.startsWith("text/") || isPrintable(bytes) ? "text" : "";
    }

    /** Media always carries control bytes this early; an error message never does. */
    private static boolean isPrintable(byte[] bytes) {
        for (byte b : bytes) {
            int value = b & 0xff;
            if (value == 0x7f || (value < 0x20 && value != 9 && value != 10 && value != 13)) return false;
        }
        return true;
    }

    private static String documentError(String document) {
        switch (document) {
            case "empty": return "Empty or incomplete download. Refresh the link and retry.";
            case "playlist": return "The server returned a streaming playlist instead of a media file. Try another format.";
            case "html": return "The server returned HTML instead of media. Check that the link is public.";
            case "json": return "The server returned JSON instead of media. Try another format or refresh the link.";
            case "xml": return "The server returned XML instead of media. Refresh the link and retry.";
            default: return "The server returned text instead of media. Refresh the link and retry.";
        }
    }

    private static List<String> sameContainer(String ext) {
        switch (ext) {
            case "mp4": return Arrays.asList("mp4", "m4v", "mov", "3gp", "m4a", "m4b");
            case "webm": return Arrays.asList("webm", "mkv", "mka", "weba");
            case "ogg": return Arrays.asList("ogg", "oga", "ogv", "opus");
            case "jpg": return Arrays.asList("jpg", "jpeg");
            case "heic": return Arrays.asList("heic", "heif");
            case "ts": return Arrays.asList("ts", "m2ts", "mts");
            default: return Arrays.asList(ext);
        }
    }

    /**
     * Checks the first bytes of a download and returns the extension to save it with.
     * `kind` is "video", "audio" or "photo". Any other value only refuses pages and
     * API errors, because a shared file can be of every type.
     */
    static String check(byte[] bytes, String kind, String ext, String contentType) throws IOException {
        byte[] head = bytes.length > PREFIX_BYTES ? Arrays.copyOf(bytes, PREFIX_BYTES) : bytes;
        String declared = ext.toLowerCase(Locale.ROOT);
        String mime = contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        boolean strict = MEDIA_KINDS.contains(kind);
        MediaFile found = identify(head);

        if (found == null) {
            String document = documentType(head, mime);
            String ownType = declared.equals("htm") ? "html" : declared.equals("svg") ? "xml" : declared;
            boolean wanted = !strict
                    && (document.equals("text") || document.equals("playlist") || document.equals(ownType));
            if (!document.isEmpty() && !wanted) throw new IOException(documentError(document));
        }
        if (!strict) return declared;

        if (found == null) {
            if (mime.startsWith(kind.equals("photo") ? "image/" : kind + "/")) return declared;
            throw new IOException("The server did not return a recognisable " + kind + " file. Try another format.");
        }
        String name = found.ext.toUpperCase(Locale.ROOT);
        if (!found.kinds.contains(kind)) {
            throw new IOException("Expected " + kind + ", but the server returned " + found.kinds.get(0)
                    + " (" + name + "). Try another format.");
        }
        if (LOSSLESS.contains(declared) && !LOSSLESS.contains(found.ext)) {
            throw new IOException("The source sent compressed " + name + " audio, not the "
                    + declared.toUpperCase(Locale.ROOT) + " file that was requested.");
        }
        if (kind.equals("audio") && found.ext.equals("mp4")) return declared.equals("m4b") ? "m4b" : "m4a";
        return sameContainer(found.ext).contains(declared) ? declared : found.ext;
    }

    /** The extension of a file name. Titles may contain dots, so a longer tail does not count. */
    static String extension(String name) {
        Matcher match = EXTENSION.matcher(name);
        return match.find() ? match.group(1) : "";
    }

    /**
     * Creates an empty file for `name`, or for "name (2).ext" and so on, so that the
     * download renamed over it replaces nothing. Creating is atomic; a check is not.
     */
    static File reserve(File dir, String name) throws IOException {
        String ext = extension(name);
        String stem = ext.isEmpty() ? name : name.substring(0, name.length() - ext.length() - 1);
        String dotExt = ext.isEmpty() ? "" : "." + ext;
        File file = new File(dir, name);
        for (int number = 2; number < 1000; number++) {
            try {
                if (file.createNewFile()) return file;
            } catch (IOException refused) {
                // Android can refuse, instead of answering false, for a file of an earlier install.
                if (!file.exists()) throw refused;
            }
            file = new File(dir, stem + " (" + number + ")" + dotExt);
        }
        throw new IOException("Too many files are already named " + name);
    }

    /** Replaces the extension of a file name when the check returned another one. */
    static String withExtension(String name, String ext) {
        String current = extension(name);
        if (ext.isEmpty() || current.equalsIgnoreCase(ext)) return name;
        return (current.isEmpty() ? name : name.substring(0, name.length() - current.length() - 1)) + "." + ext;
    }
}
