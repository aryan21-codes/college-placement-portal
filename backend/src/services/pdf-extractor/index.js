const { readPdfText } = require("./pdfTextReader");
const { parseWithKeywords } = require("./keywordJobParser");

// Modular parser registry so an LLM-backed extractor can be plugged in later
const PARSER_STRATEGIES = {
  keyword: parseWithKeywords
};

async function extractJobDraftFromPdf(buffer, fileName = "document.pdf", options = {}) {
  const strategyName = options.strategy || "keyword";
  const parser = PARSER_STRATEGIES[strategyName] || PARSER_STRATEGIES.keyword;

  const pdfInfo = await readPdfText(buffer);
  const parsed = parser(pdfInfo.isScannedOrEmpty ? "" : pdfInfo.text, { fileName });

  return {
    extraction: {
      extractor: parsed.extractor,
      pageCount: pdfInfo.pageCount,
      isScannedOrEmpty: pdfInfo.isScannedOrEmpty,
      warning: pdfInfo.warning,
      detectedCount: parsed.summary.detectedCount,
      needsReviewCount: parsed.summary.needsReviewCount,
      totalFields: parsed.summary.totalFields
    },
    draft: parsed.draft,
    fieldMeta: parsed.fieldMeta
  };
}

module.exports = {
  extractJobDraftFromPdf,
  PARSER_STRATEGIES
};
