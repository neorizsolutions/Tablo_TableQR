export async function sendWebsiteEnquiry(
  data: FormData,
  kind: "demo" | "contact",
  apiBase: string,
  request: typeof fetch = fetch,
  timeoutMs = 15000,
): Promise<string> {
  const value = (name: string) => {
    const entry = data.get(name);
    return typeof entry === "string" ? entry.trim() : "";
  };
  const payload = {
    name: value("name"),
    restaurant: value("restaurant"),
    email: value("email"),
    phone: value("phone"),
    city: value("city"),
    plan: value("plan"),
    preferredTime: value("preferredTime"),
    message:
      value("trial") === "premium" && kind === "demo"
        ? "One-month Premium trial request. " + value("message")
        : value("message"),
    website: value("website"),
    consent: value("consent"),
    kind,
  };
  if (!payload.name || !payload.restaurant || !payload.city)
    throw new Error("Please enter your name, restaurant and city.");
  if (!/^[^\s@]+@[^\s@]+$/.test(payload.email))
    throw new Error("Please enter a valid email address.");
  if (!/^[+0-9() .-]{7,25}$/.test(payload.phone))
    throw new Error("Please enter a valid phone number.");
  if (payload.consent !== "true")
    throw new Error("Please agree to be contacted about this enquiry.");
  if (kind === "contact" && !payload.message) throw new Error("Please tell us how we can help.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await request(`${apiBase}/website/enquiries`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok)
      throw new Error(
        response.status === 429
          ? "Too many requests. Please wait a minute and try again."
          : "We couldn’t save your enquiry. Please try again.",
      );
    let result: { reference?: unknown };
    try {
      result = await response.json();
    } catch {
      throw new Error("We couldn’t confirm your enquiry. Please try again later.");
    }
    if (typeof result?.reference !== "string" || !result.reference.trim())
      throw new Error("We couldn’t confirm your enquiry. Please try again later.");
    return result.reference.trim();
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error("The request timed out before we could confirm it. Please try again later.");
    if (error instanceof TypeError)
      throw new Error("Couldn’t connect. Check your connection and try again.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
