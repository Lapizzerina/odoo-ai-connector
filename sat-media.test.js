const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const code=fs.readFileSync(require("node:path").join(__dirname,"index.js"),"utf8");
const {requestSatProvider}=require("./sat-provider");
const start=code.indexOf("function satJson(raw)"),stop=code.indexOf('app.get(',start);
assert.ok(start>=0&&stop>start);
const helpers=(provider)=>new Function("requestSatProvider",code.slice(start,stop)+"\nreturn {satMediaPrompt,satMediaError,satAnalyzeParts};")(provider);
test("multimedia prompt retains the question, reference and provenance, and describes the media type",()=>{
 const h=helpers(async()=>{}),body={text:"¿Qué muestra X2?",sourceLibraryId:"evidence-A",frameProvenance:{timestamp:2},referenceObservations:[{id:"reference-B"}]};
 const img=h.satMediaPrompt(body,"image/png"),aud=h.satMediaPrompt(body,"audio/wav"),vid=h.satMediaPrompt(body,"video/mp4");
 for(const t of [img,aud,vid])for(const x of ["¿Qué muestra X2?","evidence-A","reference-B","timestamp"])assert.ok(t.includes(x));
 assert.match(img,/solamente lo visible/);assert.match(aud,/solo lo que se oye/);assert.match(vid,/vídeo/);
});
test("media boundary rejects excessive or invalid input before provider invocation",()=>{
 const h=helpers(async()=>{throw Error("must not be called")});
 assert.equal(h.satMediaError({mimeType:"video/mp4",audioBase64:"A".repeat(16*1024*1024)}),null);
 assert.equal(h.satMediaError({mimeType:"video/mp4",audioBase64:"A".repeat(16*1024*1024+4)})[0],413);
 assert.equal(h.satMediaError({mimeType:"application/pdf",audioBase64:"AAAA"})[0],415);
 assert.equal(h.satMediaError({mimeType:"image/png",audioBase64:"A?AA"})[0],400);
});
test("multimedia timeout is explicit, invalid JSON preserves known provider usage",async()=>{
 const usage={provider:"gemini",model:"test",inputTokens:11,outputTokens:4};
 const h=helpers(async(parts,timeout)=>{assert.equal(timeout,70000);assert.equal(parts[0].inline_data.data,"AAAA");return {raw:"not JSON",usage}});
 await assert.rejects(h.satAnalyzeParts([{inline_data:{mime_type:"image/png",data:"AAAA"}}],false,70000),e=>e.satUsage.inputTokens===11);
});
test("truncated provider responses retain known usage without retrying",async()=>{
 let calls=0;
 await assert.rejects(requestSatProvider([{text:"test"}],1000,{SAT_AI_PROVIDER:"gemini",SAT_AI_MODEL:"test",GEMINI_API_KEY:"fake"},async()=>{calls++;return Response.json({candidates:[{finishReason:"MAX_TOKENS"}],usageMetadata:{promptTokenCount:11,candidatesTokenCount:4,totalTokenCount:15}})}),e=>e.satUsage.totalTokens===15);
 assert.equal(calls,1);
});
