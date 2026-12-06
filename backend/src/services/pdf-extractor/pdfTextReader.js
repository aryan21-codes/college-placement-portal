const pdfParse = require("pdf-parse/lib/pdf-parse.js");
const { isPdfMagicBytes } = require("../../middleware/upload.middleware");

const MIN_MEANINGFUL_CHARS = 40;

async function readPdfText(buffer) {
  if (!isPdfMagicBytes(buffer)) {
    throw new Error("Invalid PDF file header");
  }

  const parsed = await pdfParse(buffer);
  const rawText = typeof parsed?.text === "string" ? parsed.text : "";
  const normalizedText = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const meaningfulChars = normalizedText.replace(/[^a-zA-Z0-9]/g, "").length;
  const isScannedOrEmpty = meaningfulChars < MIN_MEANINGFUL_CHARS;

  return {
    text: normalizedText,
    pageCount: parsed?.numpages || 1,
    meaningfulChars,
    isScannedOrEmpty,
    warning: isScannedOrEmpty
      ? "No extractable text was detected in this PDF. It may be a scanned or image-based document. Your PDF is still attached—please continue and enter the job details manually."
      : null
  };
}

module.exports = {
  readPdfText
};
