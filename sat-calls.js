"use strict";
const crypto = require("node:crypto");

// Only the server chooses destinations. No case data goes to the carrier.
function callbackRequest(key, secret, phone) {
  if (!/^34[67][0-9]{8}$/.test(phone) || !key || !secret) throw Error("configuration");
  const path = "/v1/request/callback/";
  const query = new URLSearchParams({from:"200", sip:"200", to:phone}).toString();
  const md5 = crypto.createHash("md5").update(query).digest("hex");
  const hex = crypto.createHmac("sha1", secret).update(path + query + md5).digest("hex");
  return ["https://api.zadarma.com" + path + "?" + query, {
    headers:{Authorization:key + ":" + Buffer.from(hex).toString("base64")},
    redirect:"error", signal:AbortSignal.timeout(10000), cache:"no-store"
  }];
}

function handler(env = process.env, send = globalThis.fetch) {
  let used = false; // Single-process pilot only. Never retry after uncertain delivery.
  return async (req, res) => {
    const reply = (code, state) => res.status(code).json({state});
    if (!req.is("application/json")) return reply(415, "json_required");
    const b = req.body;
    if (!b || Object.keys(b).some(k => !["caseId","requestId","target","mode"].includes(k))
      || typeof b.caseId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(b.caseId)
      || typeof b.requestId !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(b.requestId)
      || b.target !== "guard" || !["simulate","pilot"].includes(b.mode)) return reply(400,"invalid");
    const info = {caseId:b.caseId, requestId:b.requestId, target:"guard", from:"200"};
    if (b.mode === "simulate") return res.status(200).json({...info,state:"simulated"});
    const until = Date.parse(env.SAT_CALL_UNTIL || "");
    const remaining = until - Date.now();
    if (!(remaining > 0 && remaining <= 900000) || env.SAT_CALL_CASE !== b.caseId ||
        env.SAT_CALL_REQUEST !== b.requestId) return reply(403,"pilot_disabled");
    const token = Buffer.from(req.get("x-sat-call-key") || "");
    const expected = Buffer.from(env.SAT_CALL_KEY || "");
    if (expected.length < 32 || expected.length !== token.length ||
        env.SAT_CALL_KEY === env.SAT_API_KEY || !crypto.timingSafeEqual(expected,token))
      return reply(403,"pilot_disabled");
    let args;
    try {
      args = callbackRequest(env.ZADARMA_API_KEY,env.ZADARMA_API_SECRET,env.SAT_GUARD_PHONE);
    } catch { return reply(503,"not_configured"); }
    if (used) return reply(409,"already_attempted");
    used = true;
    try {
      const r = await send(...args);
      const data = await r.json();
      if (r.ok && data.status === "success")
        return res.status(202).json({...info,state:"requested"});
      if (data.status === "error") return reply(502,"rejected");
    } catch { /* Do not log numbers, URLs, credentials or retry. */ }
    return reply(502,"unknown");
  };
}
module.exports = {handler, callbackRequest};
