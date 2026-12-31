import { describe, expect, it } from "vitest";
import { distributeOtp } from "../otpInput";

const empty = ["", "", "", "", "", ""];

describe("distributeOtp", () => {
  it("spreads a full autofilled code across all boxes", () => {
    const r = distributeOtp(empty, 0, "123456", 6);
    expect(r.otp).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(r.complete).toBe(true);
    expect(r.focusIndex).toBe(5);
  });

  it("full code arriving on a later box replaces from the start", () => {
    const r = distributeOtp(["9", "", "", "", "", ""], 3, "123456", 6);
    expect(r.otp.join("")).toBe("123456");
    expect(r.complete).toBe(true);
  });

  it("strips non-digits from pasted text", () => {
    const r = distributeOtp(empty, 0, "Your code is 12-34 56", 6);
    expect(r.otp.join("")).toBe("123456");
  });

  it("partial input fills forward from the focused box", () => {
    const r = distributeOtp(["1", "2", "", "", "", ""], 2, "34", 6);
    expect(r.otp).toEqual(["1", "2", "3", "4", "", ""]);
    expect(r.focusIndex).toBe(4);
    expect(r.complete).toBe(false);
  });

  it("single digit typing works as before", () => {
    const r = distributeOtp(empty, 0, "7", 6);
    expect(r.otp[0]).toBe("7");
    expect(r.focusIndex).toBe(1);
  });

  it("empty value clears only the focused box", () => {
    const r = distributeOtp(["1", "2", "3", "", "", ""], 1, "", 6);
    expect(r.otp).toEqual(["1", "", "3", "", "", ""]);
  });
});

describe("longer code than expected", () => {
  it("grows boxes for 6-digit autofill into 5-box expectation", () => {
    const r = distributeOtp(["","","","",""], 0, "123456", 5);
    expect(r.otp.join("")).toBe("123456");
    expect(r.complete).toBe(true);
  });
});
