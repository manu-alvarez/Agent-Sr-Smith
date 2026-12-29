import test from "node:test";
import assert from "node:assert/strict";
import {
  personalProviderConfig, portableProviderConfig, hasPersonalSession, discoverProviderModels,
  providerChat, PERSONAL_MODEL, defaultProviderConfig,
} from "./ai-provider.ts";

let token = "";
let origin = "https://manuelalvarez.dev";
Object.defineProperty(globalThis, "location", { configurable: true, get: () => ({ origin }) });
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => key === "msb.personal.ai.session.v1" ? token : null } });
let calls: Array<{url:string; options?:RequestInit}> = [];
function mock(responses: Array<{status:number; body:unknown}>) {
  calls = [];
  globalThis.fetch = async (input, options) => {
    calls.push({url:String(input), options});
    const result = responses.shift();
    assert.ok(result, "Llamada no prevista");
    return new Response(JSON.stringify(result.body), {status:result.status});
  };
}
const config = personalProviderConfig();

test("sesión ausente: ninguna llamada", async () => {
  token = ""; mock([]);
  assert.equal(hasPersonalSession(), false);
  await assert.rejects(providerChat(config,"sistema","usuario"), /No se ha recurrido/);
  assert.equal(calls.length, 0);
});
test("el acceso no está disponible en otro origen", async () => {
  token = "dummy"; origin = "https://otro.invalid"; mock([]);
  await assert.rejects(discoverProviderModels(config));
  assert.equal(calls.length, 0);
  origin = "https://manuelalvarez.dev";
});
test("el catálogo personal no ejecuta inferencia", async () => {
  token = "dummy"; mock([{status:200,body:{data:[{id:PERSONAL_MODEL}]}}]);
  assert.deepEqual(await discoverProviderModels(config), [PERSONAL_MODEL]);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith("/models"));
});
test("sesión inválida o modelo ausente: no se transmite el objetivo", async () => {
  token = "dummy"; mock([{status:401,body:{}}]);
  await assert.rejects(providerChat(config,"sistema","usuario"));
  assert.equal(calls.length, 1);
  mock([{status:200,body:{data:[{id:"otro"}]}}]);
  await assert.rejects(providerChat(config,"sistema","usuario"));
  assert.equal(calls.length, 1);
});
test("solo el destino y el modelo fijos, aunque cambie la configuración local", async () => {
  token = "dummy"; mock([{status:200,body:{data:[{id:PERSONAL_MODEL}]}},{status:200,body:{choices:[{message:{content:"Código simulado"}}]}}]);
  assert.equal(await providerChat({...config, baseUrl:"https://otro.invalid", model:"otro", apiKey:"no-utilizar"},"sistema","usuario"), "Código simulado");
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url,"https://personal-ai-gateway.manuelalvarezdianez.workers.dev/v1/chat/completions");
  assert.equal(calls[1].options?.credentials, "omit");
  assert.equal(calls[1].options?.redirect, "error");
  assert.equal(new Headers(calls[1].options?.headers).get("authorization"),"Bearer dummy");
  assert.equal(JSON.parse(String(calls[1].options?.body)).model,PERSONAL_MODEL);
});
test("cuota agotada: sin fallback", async () => {
  token = "dummy"; mock([{status:200,body:{data:[{id:PERSONAL_MODEL}]}},{status:429,body:{}}]);
  await assert.rejects(providerChat(config,"sistema","usuario"), /No se ha recurrido/);
  assert.equal(calls.length,2);
});
test("la descarga no incluye el acceso personal", () => {
  const exported = portableProviderConfig({...config, apiKey:"dummy"});
  assert.deepEqual(exported, defaultProviderConfig());
  assert.equal(JSON.stringify(exported).includes("personal-ai-gateway"),false);
  assert.equal(JSON.stringify(exported).includes("dummy"),false);
});
test("un proveedor habitual conserva su ruta", async () => {
  token = "dummy"; mock([{status:200,body:{message:{content:"Respuesta local"}}}]);
  assert.equal(await providerChat({...defaultProviderConfig(), model:"modelo-local"},"sistema","usuario"), "Respuesta local");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url,"http://localhost:11434/api/chat");
});

const freeConfig={provider:'openrouter' as const,baseUrl:'https://malicious.invalid',apiKey:'own-key',model:'free/model',freeConsent:true};
test('precio cero y consentimiento explícito; envío directo al proveedor oficial',async()=>{
  mock([{status:200,body:{data:[{id:'free/model',pricing:{prompt:'0',completion:'0',request:'0'}},{id:'paid/model',pricing:{prompt:'0.01',completion:'0'}}]}},{status:200,body:{choices:[{message:{content:'Asesoría de prueba'}}]}}]);
  assert.equal(await providerChat(freeConfig,'sistema','objetivo'),'Asesoría de prueba');
  assert.equal(calls.length,2);assert.equal(calls[0].url,'https://openrouter.ai/api/v1/models');assert.equal(calls[1].url,'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(new Headers(calls[1].options?.headers).get('authorization'),'Bearer own-key');
  assert.equal(calls[1].options?.redirect,'error');
});
test('modelo obsoleto o sin precio cero no transmite objetivo; sin consentimiento ni proveedor arbitrario tampoco',async()=>{
  mock([{status:200,body:{data:[{id:'free/model',pricing:{prompt:'0',completion:'0.01'}}]}}]);await assert.rejects(providerChat(freeConfig,'sistema','objetivo'),/precio cero/);assert.equal(calls.length,1);
  mock([]);await assert.rejects(providerChat({...freeConfig,freeConsent:false},'sistema','objetivo'),/Confirma/);await assert.rejects(providerChat({...freeConfig,provider:'openai'},'sistema','objetivo'),/no habilitado/);assert.equal(calls.length,0);
});
