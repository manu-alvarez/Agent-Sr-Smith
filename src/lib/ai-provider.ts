export type AiProviderId = "ollama" | "openai" | "openrouter" | "nvidia" | "openai-compatible" | "anthropic" | "google";

export interface AiProviderConfig {
  provider: AiProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Ephemeral browser-only owner selection; never persist or export it. */
  personalSession?: boolean;
  /** Explicit zero-price BYOK consent; never persisted. */
  freeConsent?: boolean;
}

export const PROVIDERS: Array<{ id: AiProviderId; label: string; baseUrl: string; keyRequired: boolean }> = [
  { id: "ollama", label: "Ollama local", baseUrl: "http://localhost:11434", keyRequired: false },
  { id: "openrouter", label: "OpenRouter Free (clave propia)", baseUrl: "https://openrouter.ai/api/v1", keyRequired: true },
];
const OPENROUTER_BASE="https://openrouter.ai/api/v1";
const directOptions={credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer"} as const;
export function zeroPriceModel(item:{id?:unknown;pricing?:Record<string,unknown>}):item is {id:string;pricing:Record<string,unknown>}{
 const p=item.pricing;return typeof item.id==='string' && Boolean(p) && p?.prompt!=null && p?.completion!=null && Object.values(p!).every(v=>(typeof v==='string'&&v.trim()!==''||typeof v==='number')&&Number.isFinite(Number(v))&&Number(v)===0);
}
async function freeCatalog(signal?:AbortSignal):Promise<string[]>{
 const response=await fetch(OPENROUTER_BASE+'/models',{...directOptions,signal});if(!response.ok)throw Error('No se pudo verificar el catálogo gratuito de OpenRouter.');
 const body=await response.json() as {data?:Array<{id?:unknown;pricing?:Record<string,unknown>}>};return (body.data??[]).filter(zeroPriceModel).map(m=>m.id);
}
function fixedLocal(base:string):string{
 const url=new URL(base);if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||!['http:','https:'].includes(url.protocol))throw Error('Ollama solo admite una URL de loopback de tu dispositivo.');return url.origin;
}

export const AI_PROVIDER_STORAGE_KEY = "sr-smith-ai-provider";
export const PERSONAL_MODEL = "deepseek/deepseek-v4.1-flash-1214";
export const PERSONAL_AI_SETUP = "https://manuelalvarez.dev/MSB/apps/personal-ai/";
const PERSONAL_ORIGIN = "https://manuelalvarez.dev";
const PERSONAL_BASE = "https://personal-ai-gateway.manuelalvarezdianez.workers.dev/v1";
const PERSONAL_SESSION_KEY = "msb.personal.ai.session.v1";
const PERSONAL_ERROR = "DeepSeek personal no está disponible. Comprueba tu conexión o renueva el acceso personal. No se ha recurrido a otra IA.";

function getPersonalSession(): string {
  try {
    if (typeof location === "undefined" || location.origin !== PERSONAL_ORIGIN) return "";
    return localStorage.getItem(PERSONAL_SESSION_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function hasPersonalSession(): boolean {
  return Boolean(getPersonalSession());
}

export function personalProviderConfig(): AiProviderConfig {
  return { provider: "openai-compatible", baseUrl: PERSONAL_BASE, model: PERSONAL_MODEL, apiKey: "", personalSession: true };
}

export function portableProviderConfig(config: AiProviderConfig): AiProviderConfig {
  // A downloaded runtime cannot use a browser-origin session; keep Ollama local.
  return config.personalSession ? defaultProviderConfig() : {...config,apiKey:"",freeConsent:false};
}

export function canUseProvider(config: AiProviderConfig): boolean {
  return Boolean(config.model && (config.personalSession ? hasPersonalSession() : config.provider === "ollama" || (config.provider==="openrouter"&&config.freeConsent===true&&config.apiKey)) );
}

export function providerLabel(config: AiProviderConfig): string {
  return config.personalSession ? "DeepSeek personal" : PROVIDERS.find((item) => item.id === config.provider)?.label ?? config.provider;
}

async function validatePersonalSession(session: string, signal?: AbortSignal): Promise<void> {
  if (!session) throw new Error(PERSONAL_ERROR);
  const r = await fetch(PERSONAL_BASE + "/models", {
    headers: { authorization: "Bearer " + session }, signal,
    credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
  });
  const catalog = r.ok ? await r.json() as {data?: Array<{id?: string}>} : null;
  if (!Array.isArray(catalog?.data) || !catalog.data.some((m) => m?.id === PERSONAL_MODEL) || getPersonalSession() !== session) {
    throw new Error(PERSONAL_ERROR);
  }
}

async function personalChat(system: string, user: string, signal: AbortSignal): Promise<string> {
  const session = getPersonalSession();
  try {
    await validatePersonalSession(session, signal);
    const response = await fetch(PERSONAL_BASE + "/chat/completions", {
      method: "POST",
      headers: { authorization: "Bearer " + session, "content-type": "application/json" },
      body: JSON.stringify({ model: PERSONAL_MODEL, max_tokens: 16384, stream: false, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      signal, credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error(PERSONAL_ERROR);
    const answer = (await response.json() as {choices?: Array<{message?: {content?: string}}>}).choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) throw new Error(PERSONAL_ERROR);
    return answer.trim();
  } catch {
    throw new Error(PERSONAL_ERROR);
  }
}

export function storedProviderConfig(): AiProviderConfig {
  const fallback = defaultProviderConfig();
  if (typeof localStorage === "undefined") return fallback;
  try {
    const saved = JSON.parse(localStorage.getItem(AI_PROVIDER_STORAGE_KEY) ?? "{}") as Partial<AiProviderConfig>;
    const provider = PROVIDERS.some((item) => item.id === saved.provider) ? saved.provider! : fallback.provider;
    const preset = PROVIDERS.find((item) => item.id === provider)!;
    return { ...fallback, provider, baseUrl: typeof saved.baseUrl === "string" ? saved.baseUrl : preset.baseUrl, model: typeof saved.model === "string" ? saved.model : "", apiKey: "" };
  } catch { return fallback; }
}

export function defaultProviderConfig(): AiProviderConfig {
  return { provider: "ollama", baseUrl: "http://localhost:11434", apiKey: "", model: "" };
}

export async function discoverProviderModels(config: AiProviderConfig, signal?: AbortSignal): Promise<string[]> {
  if (config.personalSession) {
    try { await validatePersonalSession(getPersonalSession(), signal); return [PERSONAL_MODEL]; }
    catch (error) { if (signal?.aborted) throw error; throw new Error(PERSONAL_ERROR); }
  }
  if(config.provider==='ollama'){
    try{const response=await fetch(fixedLocal(config.baseUrl)+'/api/tags',{...directOptions,signal});if(!response.ok)throw Error('Ollama devolvió HTTP '+response.status);const body=await response.json() as {models?:Array<{name?:string}>};return(body.models??[]).flatMap(m=>typeof m.name==='string'?[m.name]:[]);}catch(e){if(signal?.aborted)throw e;throw Error('Ollama local no disponible. Inícialo en tu dispositivo y autoriza el origen exacto en OLLAMA_ORIGINS.');}
  }
  if(config.provider!=='openrouter')throw Error('Proveedor no habilitado en modo público de coste cero.');
  return freeCatalog(signal);
}

export async function providerChat(
  config: AiProviderConfig,
  system: string,
  user: string,
  signal?: AbortSignal,
): Promise<string> {
  signal ??= AbortSignal.timeout(120_000);
  if (config.personalSession) return personalChat(system, user, signal);
  if(!config.model.trim())throw Error('Selecciona un modelo.');
  let response:Response;
  if(config.provider==='ollama'){
    response=await fetch(fixedLocal(config.baseUrl)+'/api/chat',{...directOptions,method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:config.model,stream:false,options:{num_predict:16384},messages:[{role:'system',content:system},{role:'user',content:user}]}),signal});
  }else if(config.provider==='openrouter'){
    if(config.freeConsent!==true||!config.apiKey.trim())throw Error('Confirma el envío a OpenRouter Free con tu propia clave.');
    const models=await freeCatalog(signal);if(!models.includes(config.model))throw Error('El modelo no tiene un precio cero verificado. No se realizará la consulta.');
    response=await fetch(OPENROUTER_BASE+'/chat/completions',{...directOptions,method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+config.apiKey.trim()},body:JSON.stringify({model:config.model,max_tokens:8192,stream:false,messages:[{role:'system',content:system},{role:'user',content:user}]}),signal});
  }else throw Error('Proveedor no habilitado en modo público de coste cero.');
  if(!response.ok)throw Error('El proveedor devolvió HTTP '+response.status+'. No se usará otro proveedor.');
  const result=await response.json() as {message?:{content?:string};choices?:Array<{message?:{content?:string}}>};
  const answer=config.provider==='ollama'?result.message?.content:result.choices?.[0]?.message?.content;
  if(typeof answer!=='string'||!answer.trim())throw Error('El proveedor no devolvió texto.');return answer.trim();
}
