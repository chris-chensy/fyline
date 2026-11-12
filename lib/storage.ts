const KEY = "fyline.workbook.v1";

export interface StoredWorkbook {
  savedAt: string;
  snapshot: unknown;
}

export function loadStoredWorkbook(): StoredWorkbook | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredWorkbook;
    if (!parsed || typeof parsed !== "object" || !parsed.snapshot) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function storeWorkbook(snapshot: unknown): string {
  const savedAt = new Date().toISOString();
  window.localStorage.setItem(KEY, JSON.stringify({ savedAt, snapshot }));
  return savedAt;
}

export function clearStoredWorkbook(): void {
  window.localStorage.removeItem(KEY);
}
