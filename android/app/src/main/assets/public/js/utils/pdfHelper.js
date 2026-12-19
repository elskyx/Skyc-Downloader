// public/js/utils/pdfHelper.js

/**
 * Compiles a list of image URLs or Blobs into a single PDF document
 * @param {Array<string>} imageUrls - List of image URLs
 * @param {string} title - Document title
 * @param {function} onProgress - Progress callback (percentage, text)
 * @returns {Promise<Blob>} Compiled PDF Blob
 */
export async function compileImagesToPdf(imageUrls, title = "Skyc-Album", onProgress = () => {}) {
  if (!imageUrls || imageUrls.length === 0) {
    throw new Error("No images provided for PDF compilation");
  }

  onProgress(10, "Initializing PDF compiler...");

  // Check if PDFLib is available globally (from pdf-lib.min.js)
  const PDFLib = window.PDFLib;

  if (PDFLib && PDFLib.PDFDocument) {
    const pdfDoc = await PDFLib.PDFDocument.create();
    pdfDoc.setTitle(title);
    pdfDoc.setAuthor("Skyc Media Downloader");

    const total = imageUrls.length;

    for (let i = 0; i < total; i++) {
      const url = imageUrls[i];
      onProgress(10 + Math.floor((i / total) * 80), `Embedding image ${i + 1} of ${total}...`);

      try {
        const response = url instanceof Blob ? new Response(url) : await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        let embeddedImg;
        if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
          embeddedImg = await pdfDoc.embedPng(bytes);
        } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
          embeddedImg = await pdfDoc.embedJpg(bytes);
        } else {
          const bitmap = await createImageBitmap(new Blob([bytes]));
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          try {
            canvas.getContext("2d").drawImage(bitmap, 0, 0);
          } finally {
            bitmap.close();
          }
          const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
          embeddedImg = await pdfDoc.embedPng(await png.arrayBuffer());
        }

        const { width, height } = embeddedImg.scale(1.0);
        const page = pdfDoc.addPage([width, height]);
        page.drawImage(embeddedImg, {
          x: 0,
          y: 0,
          width,
          height,
        });
      } catch (err) {
        throw new Error(`Image ${i + 1} of ${total} failed (${err.message}). Retry the download.`);
      }
    }

    onProgress(95, "Generating final PDF file...");
    const pdfBytes = await pdfDoc.save();
    return new Blob([pdfBytes], { type: "application/pdf" });
  }

  // Canvas Fallback if pdf-lib is not available
  throw new Error("PDFLib is not loaded in this environment.");
}
