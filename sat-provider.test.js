const test=require("node:test");
const assert=require("node:assert/strict");
const {requestSatProvider}=require("./sat-provider");
const text=[{text:"Devuelve JSON"}],image=[...text,{inline_data:{mime_type:"image/png",data:"AAAA"}}],audio=[...text,{inline_data:{mime_type:"audio/wav",data:"AAAA"}}];
const outputs={
 gemini:{candidates:[{finishReason:"STOP",content:{parts:[{text:'{"ok":true}'}]}}],usageMetadata:{promptTokenCount:10,candidatesTokenCount:2,totalTokenCount:12}},
 openai:{choices:[{finish_reason:"stop",message:{content:'{"ok":true}'}}],usage:{prompt_tokens:10,completion_tokens:2,total_tokens:12}},
 claude:{stop_reason:"end_turn",content:[{type:"text",text:'{"ok":true}'}],usage:{input_tokens:10,output_tokens:2}},
 deepseek:{choices:[{finish_reason:"stop",message:{content:'{"ok":true}'}}],usage:{prompt_tokens:10,completion_tokens:2,total_tokens:12}}
};
const config=p=>({SAT_AI_PROVIDER:p,SAT_AI_MODEL:"model-test",GEMINI_API_KEY:"fake-key",OPENAI_API_KEY:"fake-key",ANTHROPIC_API_KEY:"fake-key",DEEPSEEK_API_KEY:"fake-key"});
for(const p of Object.keys(outputs))test(p+" validates request and exposes measured tokens",async()=>{
 let calls=0;
 const r=await requestSatProvider(text,1000,config(p),async(url,o)=>{
  calls++;assert.match(url,/^https:\/\//);assert.equal(o.redirect,"error");assert.match(o.body,/Devuelve JSON/);
  assert.ok(url.includes("model-test")||JSON.parse(o.body).model==="model-test");
  return Response.json(outputs[p]);
 });
 assert.equal(calls,1);assert.equal(r.usage.provider,p);assert.equal(r.usage.inputTokens,10);assert.equal(r.usage.outputTokens,2);assert.deepEqual(JSON.parse(r.raw),{ok:true});
});
test("media routing is explicit; never routes unsupported media to an alternate paid provider",async()=>{
 let calls=0;const send=async(url,o)=>{calls++;assert.ok(url.includes("googleapis.com"));return Response.json(outputs.gemini)};
 await assert.rejects(requestSatProvider(audio,1000,config("openai"),send),/unsupported/);
 await assert.rejects(requestSatProvider(image,1000,config("deepseek"),send),/unsupported/);
 assert.equal(calls,0);
 const r=await requestSatProvider(audio,1000,{...config("deepseek"),SAT_MEDIA_PROVIDER:"gemini",SAT_MEDIA_MODEL:"media-test"},send);
 assert.equal(r.usage.model,"media-test");assert.equal(calls,1);
});
test("network/HTTP error never retries or switches providers; missing model/key rejects before network",async()=>{
 let calls=0;const send=async()=>{calls++;return new Response("",{status:503})};
 await assert.rejects(requestSatProvider(text,1000,config("gemini"),send),/503/);assert.equal(calls,1);
 await assert.rejects(requestSatProvider(text,1000,{SAT_AI_PROVIDER:"claude",ANTHROPIC_API_KEY:"fake"},send),/model/);
 await assert.rejects(requestSatProvider(text,1000,{SAT_AI_PROVIDER:"openai",SAT_AI_MODEL:"test"},send),/credentials/);
 assert.equal(calls,1);
});
test("image requests format Claude and OpenAI payloads without altering bytes",async()=>{
 for(const p of ["claude","openai"])await requestSatProvider(image,1000,config(p),async(_,o)=>{
  const content=JSON.parse(o.body).messages[0].content[1];assert.equal(p==="claude"?content.source.data:content.image_url.url,p==="claude"?"AAAA":"data:image/png;base64,AAAA");
  return Response.json(outputs[p]);
 });
});
