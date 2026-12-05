export async function api(path, { method = "GET", data, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      signal,
      credentials: "same-origin",
      ...(data === undefined ? {} : {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      }),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("ارتباط با سایت برقرار نشد. دوباره تلاش کنید.");
  }

  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) {
    const error = new Error(result?.error || "پاسخ سایت دریافت نشد. دوباره تلاش کنید.");
    error.status = response.status;
    throw error;
  }
  return result;
}
