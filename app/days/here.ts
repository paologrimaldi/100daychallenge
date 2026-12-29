export const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export async function post(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}
