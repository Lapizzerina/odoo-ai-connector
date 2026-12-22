const assert = require("node:assert/strict");
const {once} = require("node:events");
const express = require("express");
process.env.SAT_API_KEY = "local-regression-only";
for (const name of ["ODOO_BASE_URL","ODOO_API_KEY","GEMINI_API_KEY","OPENAI_API_KEY","ZADARMA_API_SECRET","SAT_GEMINI_API_KEY","SAT_OPENAI_API_KEY","SAT_ANTHROPIC_API_KEY","SAT_DEEPSEEK_API_KEY"]) delete process.env[name];
const originalFetch=global.fetch;
global.fetch=(url,options)=>{if(!String(url).startsWith("http://127.0.0.1:"))throw Error("External network forbidden in regression");return originalFetch(url,options);};
let app;
const init=express.application.init;
express.application.init=function(){init.call(this);app=this;};
require("./index.js");
express.application.init=init;
(async()=>{
 const server=app.listen(0,"127.0.0.1");
 try{
  await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  for(const route of ["/test/nota","/lead/analyze","/lead/analyze-and-create"]){
   for(const path of [route,route+"/",route.toUpperCase(),route.toUpperCase()+"/"]){
    for(const key of [undefined,"invalid"]){const r=await fetch(base+path,{method:"POST",headers:{"content-type":"application/json",...(key?{"x-sat-api-key":key}:{})},body:"{}"});assert.equal(r.status,401,path);await r.body?.cancel();}
   }
  }
  for(const [path,method] of [["/SAT/ANALYZE/","POST"],["/SAT/MACHINES/","GET"],["/sat/analyze-audio","POST"]]){const r=await fetch(base+path,{method});assert.equal(r.status,401);await r.body?.cancel();}
  const valid=await fetch(base+"/lead/analyze/",{method:"POST",headers:{"x-sat-api-key":"local-regression-only","content-type":"application/json"},body:"{}"});assert.equal(valid.status,400);await valid.body?.cancel();
  const health=await fetch(base+"/health");assert.equal(health.status,200);await health.body?.cancel();
  console.log("29 HTTP checks passed");
 }finally{server.close();global.fetch=originalFetch;}
})().catch(error=>{console.error(error);process.exitCode=1;});
