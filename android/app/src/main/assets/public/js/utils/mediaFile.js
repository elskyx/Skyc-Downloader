// public/js/utils/mediaFile.js
// Recognise a download by its first bytes. HTTP 200 and "video/mp4" prove
// nothing: expired links and blocked requests often answer with a web page,
// JSON or a playlist under exactly those headers.
//
// The same rules live in src-tauri/src/media.rs and in MediaFile.java. All
// three are tested against tests/fixtures/media-signatures.tsv.

export const MEDIA_PREFIX_BYTES = 512;

const MP4_BOXES = new Set(["ftyp", "styp", "moov", "moof", "mdat", "free", "skip", "wide", "sidx"]);
const PHOTO_BRANDS = {
  avif: "avif", avis: "avif",
  heic: "heic", heix: "heic", hevc: "heic", hevx: "heic", mif1: "heic", msf1: "heic",
};

// Extensions that name the same container, so a correct one is left alone.
const SAME_CONTAINER = {
  mp4: ["mp4", "m4v", "mov", "3gp", "m4a", "m4b"],
  webm: ["webm", "mkv", "mka", "weba"],
  ogg: ["ogg", "oga", "ogv", "opus"],
  jpg: ["jpg", "jpeg"],
  heic: ["heic", "heif"],
  ts: ["ts", "m2ts", "mts"],
};
const LOSSLESS = ["flac", "wav"];
const MEDIA_KINDS = ["video", "audio", "photo"];

/** Returns { ext, kinds } for a known media signature, otherwise null. */
export function identifyMedia(bytes) {
  const text = (from, to) => String.fromCharCode(...bytes.subarray(from, to));
  const starts = (...magic) => magic.every((byte, i) => bytes[i] === byte);
  const media = (ext, ...kinds) => ({ ext, kinds });

  if (starts(0xff, 0xd8, 0xff)) return media("jpg", "photo");
  if (starts(0x89, 0x50, 0x4e, 0x47)) return media("png", "photo");
  if (/^GIF8[79]a$/.test(text(0, 6))) return media("gif", "photo");
  if (text(0, 4) === "RIFF") {
    const form = text(8, 12);
    if (form === "WEBP") return media("webp", "photo");
    if (form === "WAVE") return media("wav", "audio");
    if (form === "AVI ") return media("avi", "video");
  }
  if (text(0, 3) === "ID3") return media("mp3", "audio");
  if (text(0, 4) === "fLaC") return media("flac", "audio");
  if (text(0, 4) === "OggS") return media("ogg", "audio", "video");
  if (text(0, 3) === "FLV") return media("flv", "video");
  if (starts(0x1a, 0x45, 0xdf, 0xa3)) return media("webm", "video", "audio");
  if (bytes[0] === 0x47 && bytes[188] === 0x47) return media("ts", "video");

  // MPEG audio without tags starts directly with a frame header.
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return media("aac", "audio");
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    const layer = (bytes[1] >> 1) & 3;
    const version = (bytes[1] >> 3) & 3;
    const usable = version !== 1 && (bytes[2] >> 4) !== 15 && ((bytes[2] >> 2) & 3) !== 3;
    if ((layer === 1 || layer === 2) && usable) return media("mp3", "audio");
  }

  const box = text(4, 8);
  if (MP4_BOXES.has(box)) {
    const photo = box === "ftyp" && PHOTO_BRANDS[text(8, 12)];
    return photo ? media(photo, "photo") : media("mp4", "video", "audio");
  }
  return null;
}

/** Names the kind of document that was sent in place of media, or "". */
function documentType(bytes, mime) {
  const text = new TextDecoder().decode(bytes).trimStart();
  if (!text) return "empty";
  if (mime.includes("mpegurl") || /^#EXTM3U/i.test(text)) return "playlist";
  if (mime === "text/html" || mime === "application/xhtml+xml" ||
      /^<(?:!doctype\s+html\b|!--|(?:html|head|body|title|script|meta|div|form)\b)/i.test(text)) return "html";
  if (/[/+]json$/.test(mime) || /^\{\s*["}]/.test(text) ||
      /^\[\s*(?:["{[\]\d-]|true|false|null)/.test(text)) return "json";
  if (/[/+]xml$/.test(mime) || /^<(?:\?xml\b|[a-z][\w:.-]*(?:\s|\/?>))/i.test(text)) return "xml";
  // Media always carries control bytes this early; an error message never does.
  const printable = byte => byte >= 0x20 ? byte !== 0x7f : byte === 9 || byte === 10 || byte === 13;
  return mime.startsWith("text/") || bytes.every(printable) ? "text" : "";
}

const DOCUMENT_ERRORS = {
  empty: "Empty or incomplete download. Refresh the link and retry.",
  playlist: "The server returned a streaming playlist instead of a media file. Try another format.",
  html: "The server returned HTML instead of media. Check that the link is public.",
  json: "The server returned JSON instead of media. Try another format or refresh the link.",
  xml: "The server returned XML instead of media. Refresh the link and retry.",
  text: "The server returned text instead of media. Refresh the link and retry.",
};
const DOCUMENT_ALIAS = { htm: "html", svg: "xml" };

/**
 * Checks the first bytes of a download and returns the extension to save it with.
 * Throws when they are not what was requested. `kind` is "video", "audio" or
 * "photo". Any other value (a shared archive, for example) only rejects pages and
 * API errors, because every file type is legitimate there.
 */
export function checkMediaFile(bytes, { kind = "", ext = "", mime = "" } = {}) {
  const head = bytes.subarray(0, MEDIA_PREFIX_BYTES);
  const declared = ext.toLowerCase();
  const type = mime.split(";")[0].trim().toLowerCase();
  const found = identifyMedia(head);

  if (!found) {
    const document = documentType(head, type);
    const wanted = !MEDIA_KINDS.includes(kind) &&
      (document === "text" || document === "playlist" || document === (DOCUMENT_ALIAS[declared] || declared));
    if (document && !wanted) throw new Error(DOCUMENT_ERRORS[document]);
  }
  if (!MEDIA_KINDS.includes(kind)) return declared;

  if (!found) {
    if (type.startsWith(kind === "photo" ? "image/" : kind + "/")) return declared;
    throw new Error(`The server did not return a recognisable ${kind} file. Try another format.`);
  }
  if (!found.kinds.includes(kind)) {
    throw new Error(`Expected ${kind}, but the server returned ${found.kinds[0]} (${found.ext.toUpperCase()}). Try another format.`);
  }
  if (LOSSLESS.includes(declared) && !LOSSLESS.includes(found.ext)) {
    throw new Error(`The source sent compressed ${found.ext.toUpperCase()} audio, not the ${declared.toUpperCase()} file that was requested.`);
  }
  if (kind === "audio" && found.ext === "mp4") return declared === "m4b" ? "m4b" : "m4a";
  return (SAME_CONTAINER[found.ext] || [found.ext]).includes(declared) ? declared : found.ext;
}

/** Replaces the extension of a file name or path when the check returned another one. */
export function withExtension(name, ext) {
  const current = name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1];
  if (!ext || current?.toLowerCase() === ext) return name;
  return (current ? name.slice(0, -current.length - 1) : name) + "." + ext;
}
