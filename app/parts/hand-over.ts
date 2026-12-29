/** Opens the phone's share menu with a link, or copies the link where there is none. */
export async function handOver(text: string, url: string): Promise<"shared" | "copied" | "no"> {
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      return "shared";
    } catch (error) {
      if ((error as Error)?.name === "AbortError") return "no";
    }
  }
  return navigator.clipboard?.writeText(url).then(() => "copied" as const, () => "no" as const) ?? "no";
}
