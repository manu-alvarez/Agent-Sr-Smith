import { useEffect, useState, useRef } from "react";
import {
  discoverProviderModels,
  AI_PROVIDER_STORAGE_KEY,
  PROVIDERS,
  hasPersonalSession,
  personalProviderConfig,
  PERSONAL_AI_SETUP,
  type AiProviderConfig,
} from "../../lib/ai-provider";

export function OllamaBar({
  config,
  onConfig,
}: {
  config: AiProviderConfig;
  onConfig: (config: AiProviderConfig) => void;
}) {
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState("Configura el proveedor y consulta sus modelos.");
  const [loading, setLoading] = useState(false);
  const [personalAvailable, setPersonalAvailable] = useState(false);
  useEffect(() => {
    const refresh = () => setPersonalAvailable(hasPersonalSession());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => { window.removeEventListener("storage", refresh); window.removeEventListener("focus", refresh); };
  }, []);
  const selected = PROVIDERS.find((item) => item.id === config.provider) ?? PROVIDERS[0]!;

  const { personalSession } = config;
  const [checkedConfig,setCheckedConfig]=useState("");
  const configStamp=`${config.provider}:${config.baseUrl}:${Boolean(config.personalSession)}`;
  const latest=useRef(config);latest.current=config;
  useEffect(()=>{setModels([]);setCheckedConfig("");setStatus("Pulsa Consultar modelos para comprobar disponibilidad, sin enviar un objetivo.");},[configStamp]);
  async function checkModels(){
    setLoading(true);setStatus("Comprobando catálogo, sin inferencia…");
    try{const found=await discoverProviderModels(config,AbortSignal.timeout(15000));
      const current=latest.current;if(current.provider!==config.provider||current.baseUrl!==config.baseUrl||current.personalSession!==config.personalSession)return;
      setModels(found);setCheckedConfig(configStamp);
      if(!found.includes(current.model))onConfig({...current,model:found[0]??"",freeConsent:false});
      setStatus(found.length?`${found.length} modelos disponibles${config.provider==='openrouter'&&!personalSession?' con precios cero verificados':''}.`:"No hay modelos verificados.");
    }catch(error){setModels([]);setStatus(error instanceof Error?error.message:"Proveedor no disponible.");}finally{setLoading(false);}
  }

  function update(next: AiProviderConfig) {
    onConfig(next);
    if (next.personalSession) return;
    try {
      localStorage.setItem(AI_PROVIDER_STORAGE_KEY, JSON.stringify({
        provider: next.provider,
        baseUrl: next.baseUrl,
        model: next.model,
      }));
    } catch {
      // The provider remains usable for this session if storage is unavailable.
    }
  }

  return (
    <section className="rounded-panel border border-line bg-surface p-4">
      <p className="font-mono text-xs tracking-widest text-signal">MODELO DE IA</p>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        El proveedor seleccionado redacta los artefactos del proyecto. Las claves API no se guardan ni se incluyen en el ZIP.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <select
          aria-label="Proveedor de IA"
          value={personalSession ? "owner-deepseek" : config.provider}
          onChange={(event) => {
            if (event.target.value === "owner-deepseek") {
              if (hasPersonalSession()) update(personalProviderConfig());
              setModels([]);
              return;
            }
            const provider = event.target.value as AiProviderConfig["provider"];
            const preset = PROVIDERS.find((item) => item.id === provider)!;
            update({ provider, baseUrl: preset.baseUrl, apiKey: "", model: "", freeConsent:false });
            setModels([]);
          }}
          className="h-11 min-w-0 rounded-panel border border-line bg-bg px-3 text-sm text-fg outline-none focus:border-signal"
        >
          {PROVIDERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          {(personalAvailable || personalSession) && <option value="owner-deepseek">DeepSeek 1214 · personal</option>}
        </select>
        <input
          aria-label="Modelo de IA"
          list="sr-smith-models"
          value={config.model}
          readOnly={Boolean(personalSession)}
          onChange={(event) => update({ ...config, model: event.target.value, freeConsent:false })}
          placeholder={loading ? "Consultando modelos…" : "Selecciona o escribe un modelo"}
          className="h-11 min-w-0 rounded-panel border border-line bg-bg px-3 text-sm text-fg outline-none focus:border-signal"
        />
        <datalist id="sr-smith-models">
          {models.map((model) => <option key={model} value={model} />)}
        </datalist>
        <input
          aria-label="URL base del proveedor"
          value={config.baseUrl}
          readOnly={Boolean(personalSession)||config.provider==="openrouter"}
          onChange={(event) => update({ ...config, baseUrl: event.target.value, model:"", freeConsent:false })}
          placeholder="URL base del proveedor"
          className="h-11 min-w-0 rounded-panel border border-line bg-bg px-3 font-mono text-xs text-fg outline-none focus:border-signal sm:col-span-2"
        />
        {selected.keyRequired && !personalSession && (
          <input
            aria-label="API key"
            type="password"
            autoComplete="off"
            value={config.apiKey}
            onChange={(event) => onConfig({ ...config, apiKey: event.target.value, freeConsent:false })}
            placeholder="API key (solo memoria de esta sesión)"
            className="h-11 min-w-0 rounded-panel border border-line bg-bg px-3 font-mono text-xs text-fg outline-none focus:border-signal sm:col-span-2"
          />
        )}
      </div>
      <button type="button" onClick={()=>void checkModels()} disabled={loading} className="mt-3 rounded-panel border border-line px-3 py-2 text-sm text-signal disabled:opacity-50">{loading?'Consultando…':'Consultar modelos'}</button>
      {config.provider==='openrouter'&&!personalSession&&<label className="mt-3 flex gap-2 text-xs text-muted"><input type="checkbox" checked={Boolean(config.freeConsent)} disabled={checkedConfig!==configStamp||!models.includes(config.model)||!config.apiKey.trim()} onChange={event=>onConfig({...config,freeConsent:event.target.checked})}/>Acepto enviar el objetivo a OpenRouter con mi clave de sesión, exclusivamente a modelos de coste cero verificado. No incluyas datos privados.</label>}
      {personalSession && <p className="mt-2 text-sm leading-relaxed text-signal">Las solicitudes de generación que elijas se enviarán a dl.new con tu cuota personal. El ZIP mantiene su configuración local: no incluye tu sesión ni la pasarela.{" "}<a href={PERSONAL_AI_SETUP} target="_blank" rel="noopener noreferrer" className="underline">Gestionar acceso</a>.</p>}
      <p role="status" className="mt-2 text-sm text-muted">{status}</p>
      <p className="mt-1 text-xs text-muted">
        El modo público admite Ollama en tu dispositivo u OpenRouter Free con clave propia en memoria. No hay fallback de pago. Si Ollama no responde, verifica que esté en marcha y que OLLAMA_ORIGINS permita el origen exacto.
      </p>
    </section>
  );
}
