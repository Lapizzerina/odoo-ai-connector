// SAT-only provider gateway. Existing Odoo and Zadarma analysis is not affected.
// Server-selected model, explicit media policy, a single upstream request, no silent fallback.
const choices = new Set(["gemini","openai","claude","deepseek"]);
const imageTypes = new Set(["image/jpeg","image/png","image/webp","image/gif"]);
function int(value){return Number.isSafeInteger(value)&&value>=0?value:null}
function select(parts, config){
  if(!Array.isArray(parts)||!parts.length)throw Error("SAT input missing");
  const media=parts.filter(p=>p.inline_data);
  const provider=(media.length&&config.SAT_MEDIA_PROVIDER)||config.SAT_AI_PROVIDER||"gemini";
  if(!choices.has(provider))throw Error("SAT provider invalid");
  const model=(media.length&&config.SAT_MEDIA_PROVIDER?config.SAT_MEDIA_MODEL:config.SAT_AI_MODEL)||(provider==="gemini"?"gemini-3.6-flash":"");
  if(!/^[A-Za-z0-9._:-]{1,120}$/.test(model))throw Error("SAT model not configured");
  for(const p of parts){
    if(p.inline_data){
      const {mime_type,data}=p.inline_data;
      if(typeof data!=="string"||!data.length||!(/^(image|audio|video)\/[a-z0-9.+-]+$/i.test(mime_type||"")))throw Error("SAT media invalid");
      if(provider==="deepseek"||(provider!=="gemini"&&!imageTypes.has(mime_type)))throw Error("SAT media unsupported by configured provider");
    }else if(typeof p.text!=="string")throw Error("SAT input invalid");
  }
  const cap=Number(config.SAT_AI_MAX_OUTPUT_TOKENS||4096);
  if(!Number.isInteger(cap)||cap<256||cap>8192)throw Error("SAT token limit invalid");
  return {provider,model,cap};
}
async function requestSatProvider(parts,timeoutMs=18000,config=process.env,send=fetch){
  const {provider,model,cap}=select(parts,config);
  const keyName={gemini:"GEMINI_API_KEY",openai:"OPENAI_API_KEY",claude:"ANTHROPIC_API_KEY",deepseek:"DEEPSEEK_API_KEY"}[provider];
  const key=config["SAT_"+keyName]||config[keyName];
  if(!key)throw Error("SAT provider credentials missing");
  let url,headers={"content-type":"application/json"},body;
  if(provider==="gemini"){
    url="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent";
    headers["x-goog-api-key"]=key;
    body={contents:[{role:"user",parts}],generationConfig:{maxOutputTokens:cap}};
  }else if(provider==="claude"){
    url="https://api.anthropic.com/v1/messages";headers["x-api-key"]=key;headers["anthropic-version"]="2026-10-21";
    body={model,max_tokens:cap,messages:[{role:"user",content:parts.map(p=>p.inline_data?{type:"image",source:{type:"base64",media_type:p.inline_data.mime_type,data:p.inline_data.data}}:{type:"text",text:p.text})}]};
  }else {
    url=provider==="openai"?"https://api.openai.com/v1/chat/completions":"https://api.deepseek.com/chat/completions";
    headers.authorization="Bearer "+key;
    const content=provider==="deepseek"?parts.map(p=>p.text).join("\n"):parts.map(p=>p.inline_data?{type:"image_url",image_url:{url:"data:"+p.inline_data.mime_type+";base64,"+p.inline_data.data}}:{type:"text",text:p.text});
    body={model,messages:[{role:"user",content}],response_format:{type:"json_object"},...(provider==="openai"?{max_completion_tokens:cap}:{max_tokens:cap,thinking:{type:"disabled"}})};
  }
  const response=await send(url,{method:"POST",headers,body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(timeoutMs)});
  if(!response.ok)throw Error("SAT "+provider+" HTTP "+response.status);
  const data=await response.json();
  let raw,usage,incomplete=false;
  if(provider==="gemini"){
    const candidate=data.candidates?.[0];
    incomplete=!!candidate?.finishReason&&candidate.finishReason!=="STOP";
    raw=candidate?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||"").join("");
    const u=data.usageMetadata||{};usage={inputTokens:int(u.promptTokenCount),outputTokens:int(u.candidatesTokenCount),totalTokens:int(u.totalTokenCount),cachedInputTokens:int(u.cachedContentTokenCount),reasoningTokens:int(u.thoughtsTokenCount)};
  }else if(provider==="claude"){
    incomplete=!!data.stop_reason&&data.stop_reason!=="end_turn"&&data.stop_reason!=="stop_sequence";
    raw=data.content?.filter(p=>p.type==="text").map(p=>p.text).join("");
    const u=data.usage||{};usage={inputTokens:int(u.input_tokens),outputTokens:int(u.output_tokens),totalTokens:null,cachedInputTokens:int(u.cache_read_input_tokens),cacheWriteTokens:int(u.cache_creation_input_tokens)};
  }else {
    const choice=data.choices?.[0];incomplete=!!choice?.finish_reason&&choice.finish_reason!=="stop";
    raw=choice?.message?.content;
    const u=data.usage||{};usage={inputTokens:int(u.prompt_tokens),outputTokens:int(u.completion_tokens),totalTokens:int(u.total_tokens),cachedInputTokens:int(u.prompt_tokens_details?.cached_tokens??u.prompt_cache_hit_tokens),reasoningTokens:int(u.completion_tokens_details?.reasoning_tokens)};
  }
  const measured={provider,model,...usage};
  if(incomplete||typeof raw!=="string"||!raw.trim()){const error=Error(incomplete?"SAT incomplete generation":"SAT provider returned no output");error.satUsage=measured;throw error;}
  return {raw,usage:measured};
}
module.exports={requestSatProvider};
