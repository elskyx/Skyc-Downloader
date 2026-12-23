// Some providers alternate between an HTML fragment and a JSON envelope.
// Accept either representation when using rawText across all transports.
export function responseHtml(response) {
  if (typeof response === "string" && response.trimStart().startsWith("{")) {
    try {
      response = JSON.parse(response);
    } catch {
      return "";
    }
  }
  const html = typeof response === "string" ? response : response?.data;
  return typeof html === "string" ? html.replace(/&amp;|&#38;/g, "&") : "";
}
