"use strict";
const crypto = require("node:crypto");
// Manual pilot only. No retries, no automatic execution on import.
async function request(path, params = {}) {
  const key = process.env.ZADARMA_API_KEY, secret = process.env.ZADARMA_API_SECRET;
  if (!key || !secret) throw new Error("Zadarma credentials missing");
  const query = new URLSearchParams(Object.entries(params).sort(([a],[b]) => a.localeCompare(b))).toString();
  const md5 = crypto.createHash("md5").update(query).digest("hex");
  const mac = crypto.createHmac("sha1", secret).update(path + query + md5).digest("hex");
  const response = await fetch("https://api.zadarma.com" + path + (query ? "?" + query : ""), {
    headers: { Authorization: key + ":" + Buffer.from(mac).toString("base64") },
    redirect: "error", signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok || result.status !== "success") throw new Error("Zadarma HTTP " + response.status + ": " + String(result.message || result.status || "error").slice(0,200));
  return result;
}
async function main() {
  const action = process.argv[2];
  if (action === "balance") return request("/v1/info/balance/");
  if (action !== "call" || process.argv[3] !== "--confirm") throw new Error("Use balance or call --confirm");
  const to = String(process.env.ZADARMA_RECORDING_PILOT_PHONE || "").replace(/[^0-9]/g,"");
  const from = String(process.env.ZADARMA_RECORDING_PILOT_EXTENSION || "");
  if (!/^34[67][0-9]{8}$/.test(to) || !/^\d{3}$/.test(from)) throw new Error("Pilot phone or extension invalid; check existing configuration");
  if (process.env.ZADARMA_OUTBOUND_PILOT_ENABLED !== "true") throw new Error("Pilot disabled");
  return request("/v1/request/callback/", {from, to});
}
if (require.main === module) main().then(r => console.log(JSON.stringify({status:r.status,balance:r.balance,currency:r.currency,time:r.time}))).catch(e => {console.error(e.message);process.exitCode=1;});
module.exports = {request};
