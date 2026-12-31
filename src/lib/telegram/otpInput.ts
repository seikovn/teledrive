/**
 * Distribute an incoming verification-code string across the OTP boxes.
 *
 * iOS one-time-code autofill (SMS/email suggestion bar) and paste deliver
 * the WHOLE code in a single change event on whichever box is focused, so
 * the receiving box must accept multiple digits and spread them out.
 */
export function distributeOtp(
  current: string[],
  startIndex: number,
  rawValue: string,
  codeLength: number,
): { otp: string[]; focusIndex: number; complete: boolean } {
  const digits = rawValue.replace(/[^0-9]/g, "");
  // Grow beyond the expected length when a longer code arrives (e.g. a
  // 6-digit SMS/email code while Telegram reported 5): never drop a digit
  // or leave the user one box short. Cap at 8.
  const effectiveLength = Math.min(8, Math.max(codeLength, current.length,
    digits.length > codeLength ? digits.length : codeLength,
    startIndex + digits.length > codeLength && digits.length > 1 ? startIndex + digits.length : codeLength));
  const next = Array.from({ length: effectiveLength }, (_, i) => current[i] ?? "");
  if (!digits) {
    if (startIndex >= 0 && startIndex < effectiveLength) next[startIndex] = "";
    return { otp: next, focusIndex: Math.max(0, startIndex), complete: false };
  }
  // A full-length code arriving anywhere (autofill) replaces from the start;
  // a partial string fills forward from the focused box.
  const from = digits.length >= codeLength ? 0 : startIndex;
  for (let i = 0; i < digits.length && from + i < effectiveLength; i++) {
    next[from + i] = digits[i];
  }
  const focusIndex = Math.min(from + digits.length, effectiveLength - 1);
  return { otp: next, focusIndex, complete: next.join("").length >= codeLength && !next.slice(0, Math.max(codeLength, digits.length)).includes("") };
}
