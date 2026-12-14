export function buildReadAloudText(label, explanation) {
  const cleanLabel = String(label || '').trim();
  const cleanExplanation = String(explanation || '').trim();
  if (!cleanExplanation) return cleanLabel;
  if (!cleanLabel) return cleanExplanation;

  if (/[:：]$/u.test(cleanLabel)) {
    return `${cleanLabel.slice(0, -1)} ${cleanExplanation}`;
  }

  const labelWithoutEndingPunctuation = cleanLabel.replace(/[.!?。！？\s]+$/u, '');
  return `${labelWithoutEndingPunctuation}. ${cleanExplanation}`;
}
