process.env.PORT = "0";
process.env.DB = ":memory:";
if (!process.env.LIVE) delete process.env.GEMINI_API_KEY;
export const { server } = await import("./server.js");
export const base = "http://127.0.0.1:" + server.address().port;
export async function api(path, body, token) {
  const response = await fetch(base + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data =
    path === "chat"
      ? (await response.text()).trim().split("\n").map(JSON.parse)
      : await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
export async function fresh(p = {}) {
  return (await api("eval/token", p)).token;
}
