export function googleReviewLink(value?: string | null): string | undefined {
  if (!value?.trim()) return undefined;
  const text = value.trim();
  if (
    text.length > 2048 ||
    Array.from(text).some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || (code >= 127 && code <= 159);
    })
  )
    return undefined;
  try {
    const url = new URL(text);
    const hosts = [
      "g.page",
      "google.com",
      "www.google.com",
      "maps.google.com",
      "search.google.com",
      "maps.app.goo.gl",
      "google.co.in",
      "www.google.co.in",
      "maps.google.co.in",
    ];
    return url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      hosts.includes(url.hostname)
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
