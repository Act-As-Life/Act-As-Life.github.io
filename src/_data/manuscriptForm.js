import { LIMITS } from "../assets/manuscripts/schema.js";
export default function () {
  const raw = process.env.MANUSCRIPT_MAX_FILE_BYTES?.trim() || String(LIMITS.fileBytes);
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 10000000) throw Error("Invalid manuscript file size configuration");
  return { ...LIMITS, fileBytes: Number(raw) };
}
