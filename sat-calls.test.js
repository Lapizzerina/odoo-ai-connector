const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const {handler} = require("./sat-calls");
const body = {caseId:"TEST-37",requestId:"12345678-0000-4000-8000-012345678901",target:"guard",mode:"pilot"};
const key = "x".repeat(36);
const env = {SAT_CALL_CASE:body.caseId,SAT_CALL_REQUEST:body.requestId,SAT_CALL_KEY:key,
 SAT_CALL_UNTIL:new Date(Date.now()+300000).toISOString(),SAT_GUARD_PHONE:"34600000000",
 ZADARMA_API_KEY:"fake",ZADARMA_API_SECRET:"fake"};
const headers = {"content-type":"application/json","x-sat-call-key":key};
for (const [label,changes,config,code,state] of [
 ["simulation",{mode:"simulate"},{},200,"simulated"],
 ["disabled",{},{},403,"pilot_disabled"],
 ["expired",{},{...env,SAT_CALL_UNTIL:"2000-01-01"},403,"pilot_disabled"],
 ["case",{caseId:"other"},env,403,"pilot_disabled"],
 ["request",{requestId:"00000000-0000-4000-8000-012345678901"},env,403,"pilot_disabled"],
 ["phone injection",{to:"123"},env,400,"invalid"],
 ["bad destination",{},{...env,SAT_GUARD_PHONE:"invalid"},503,"not_configured"],
 ["wrong key",{},{...env,SAT_CALL_KEY:"y".repeat(36)},403,"pilot_disabled"],
 ["success",{},env,202,"requested"],["timeout",{},env,502,"unknown"],["error",{},env,502,"rejected"]
]) test(label, async t=>{
 let sent=0, url;
 const app=express();
 app.post("/sat/calls",express.json(),handler(config,async u=>{
   sent++; url=u;
   if(label==="timeout")throw Error("timeout");
   return {ok:true,json:async()=>({status:label})};
 }));
 const server=app.listen(0,"127.0.0.1");
 await require("node:events").once(server,"listening");
 t.after(()=>server.close());
 const post=()=>fetch("http://127.0.0.1:"+server.address().port+"/sat/calls",
  {method:"POST",headers,body:JSON.stringify({...body,...changes})});
 const r=await post();
 assert.equal(r.status,code);
 assert.equal((await r.json()).state,state);
 if(["success","timeout","error"].includes(label)){
   assert.equal(url,"https://api.zadarma.com/v1/request/callback/?from=200&sip=200&to=34600000000");
   assert.equal((await post()).status,409);
   assert.equal(sent,1);
 }else assert.equal(sent,0);
});
