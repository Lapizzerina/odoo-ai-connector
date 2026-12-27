const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const code = readFileSync(require("node:path").join(__dirname, "index.js"), "utf8");
const start = code.indexOf("function satJson(raw)");
const stop = code.indexOf('app.get(', start);
assert.ok(start >= 0 && stop > start);
const sat = (reply) => new Function("requestSatProvider", code.slice(start, stop) + "\nreturn {satPrompt,satAnalyzeParts,satResearchContext};")(async () => ({raw:JSON.stringify(reply),usage:{provider:"mock"}}));
test("SAT contract preserves urgency, routing and reference proposals", async () => {
  const agent = sat({response_text:"Prueba",urgency_assessment:"urgent",urgency_reason:"Riesgo reportado",routing_decision:"master",routing_reason:"Revisión necesaria",reference_image_ids:["a","a","b","c"]});
  const prompt = agent.satPrompt("Prueba",{});
  for (const key of ["urgency_assessment","urgency_reason","routing_decision","routing_reason","reference_image_ids"]) assert.ok(prompt.includes(key));
  const result = await agent.satAnalyzeParts([]);
  assert.equal(result.structured.response_text,"Prueba");
  assert.equal(result.structured.urgency_assessment,"urgent");
  assert.equal(result.structured.urgency_reason,"Riesgo reportado");
  assert.equal(result.structured.routing_decision,"master");
  assert.equal(result.structured.routing_reason,"Revisión necesaria");
  assert.deepEqual(result.structured.reference_image_ids,["a","b"]);
});
test("SAT contract rejects invalid proposals and defaults missing fields", async () => {
  const result = await sat({urgency_assessment:"INVALID",urgency_reason:{unsafe:true},routing_decision:"execute",routing_reason:"x".repeat(1500),reference_image_ids:[null,1,"", "x".repeat(201)]}).satAnalyzeParts([]);
  assert.equal(result.structured.urgency_assessment,"unknown");
  assert.equal(result.structured.urgency_reason,"");
  assert.equal(result.structured.routing_decision,"unresolved");
  assert.equal(result.structured.routing_reason.length,1000);
  assert.deepEqual(result.structured.reference_image_ids,[]);
  const old = await sat({response_text:"old"}).satAnalyzeParts([]);
  assert.equal(old.structured.response_text,"old");
  assert.equal(old.structured.urgency_assessment,"unknown");
});

test("research protocol explicitly acknowledges read-only requests and rejects invalid instructions", async () => {
  const agent=sat({research_request:{tool:"search_knowledge",query:"X15"},source_ids:["A","A"],next_action:{kind:"dispatch",owner:"master",reason:"review",due_minutes:30}});
  const valid=agent.satResearchContext({version:"bounded-v1",step:1,remaining_tool_calls:5,available_tools:["search_knowledge"],observations:[]});
  assert.ok(valid);assert.match(agent.satPrompt("Test",{research:valid}),/research_request/);
  const r=await agent.satAnalyzeParts([],true);assert.equal(r.research_protocol,"bounded-v1");assert.deepEqual(r.structured.research_request,{tool:"search_knowledge",query:"X15"});assert.deepEqual(r.structured.source_ids,["A"]);
  const invalid=await sat({research_request:{tool:"execute_sql",query:"select"}}).satAnalyzeParts([],true);assert.equal(invalid.structured.research_request.tool,"invalid");
  assert.equal(agent.satResearchContext({...valid,step:6,remaining_tool_calls:5}),null);
  const old=await agent.satAnalyzeParts([]);assert.equal(old.research_protocol,undefined);assert.equal(old.structured.research_request,undefined);
});

 test("SAT lists individually identified stock machines without exposing aggregate stock",()=>{
  const list=new Function(code.slice(code.indexOf("function satMachineList("),stop)+"\nreturn satMachineList;")();
  const items=list([{id:1,x_name:"Cliente",x_studio_x_machine_uid:"37",x_studio_x_propietario:[8,"Usuario"]},{id:2,x_name:"Stock",x_studio_x_machine_uid:"M-000088",x_mac_code:"2021082810300034"},{id:3,x_name:"Stock"},{id:4,x_name:"Stock",x_studio_x_machine_uid:"M37"},{id:5,x_name:"Stock",x_studio_x_machine_uid:"0"}]);
  assert.deepEqual(items.map(i=>i.id),[1,2]);assert.equal(items[1].machine_uid,"M-000088");assert.equal(items[1].customer,"Piznalia");assert.equal(items[1].name,"Stock · 2021082810300034");assert.deepEqual(items[0].customer,[8,"Usuario"]);
 });

test("SAT selects the explicit MAC field, retaining original ID and exact label",()=>{
 const {satMacField,satMachineList}=new Function(code.slice(code.indexOf("function satMacField("),stop)+"\nreturn {satMacField,satMachineList};")();
 const fields={x_custom:{type:"char",string:"Código MAC"}};
 assert.equal(satMacField(fields),"x_custom");assert.equal(satMacField({}),null);
 const [item]=satMachineList([{id:88,x_name:"Stock",x_studio_x_machine_uid:"M-000088",x_custom:"2021082810300034"}],satMacField(fields));assert.equal(item.name,"Stock · 2021082810300034");assert.equal(item.mac_code,"2021082810300034");assert.equal(item.machine_uid,"M-000088");
});
test('Text timeout is bounded and media retains its own deadline',async()=>{
 const times=[];
 const {satTextTimeout,satAnalyzeParts}=new Function('requestSatProvider',code.slice(start,stop)+';return {satTextTimeout,satAnalyzeParts}')(async(_,ms)=>{times.push(ms);return {raw:'{}',usage:{}}});
 for(const v of ['','-1','1.2','Infinity','abc','0'])assert.equal(satTextTimeout(v),18000);
 assert.equal(satTextTimeout('30000'),30000);
 assert.equal(satTextTimeout('90000'),40000);
 assert.equal(satTextTimeout('1'),1000);
 await satAnalyzeParts([],false,70000);
 assert.deepEqual(times,[70000]);
});
