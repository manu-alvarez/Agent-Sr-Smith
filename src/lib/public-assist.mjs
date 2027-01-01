// @ts-nocheck

/* Explicit public AI assistance; no automatic prompts, keys, or fallback. */
export const BASE='https://msb-public-ai.manuelalvarezdianez.workers.dev';
const opts={credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'};
export const byteLength=s=>new TextEncoder().encode(s).length;
export function validStatus(data,app){
 return data?.enabled===true && typeof data.siteKey==='string' && data.siteKey.length>5 && data.action==='msb_assist' && Array.isArray(data.apps) && data.apps.some(a=>(typeof a==='string'?a:a?.id)===app) && Number.isSafeInteger(data.limits?.inputBytes) && data.limits.inputBytes>0;
}
export async function getStatus(app,fetcher=fetch){
 const r=await fetcher(BASE+'/v1/status?app='+encodeURIComponent(app),opts);if(!r.ok)throw Error('IA pública no disponible ('+r.status+').');
 const data=await r.json();if(!validStatus(data,app))throw Error('IA pública aún no configurada para esta aplicación.');return data;
}
export function sharedReady(status,app){return app==='agente-smith'&&status?.sharedRoutingConfigured===true&&Array.isArray(status.sharedApps)&&status.sharedApps.includes(app)&&Array.isArray(status.sharedModels)&&status.sharedModels.length>0;}
export async function sendAssist({app,text,token,status,consent,sharedConsent=false},fetcher=fetch){
 if(consent!==true||!validStatus(status,app)||typeof token!=='string'||!token||typeof text!=='string'||!text.trim()||byteLength(text)>status.limits.inputBytes)throw Error('Revisa el texto, el consentimiento y la verificación humana.');
 if(sharedConsent&&!sharedReady(status,app))throw Error('Gateway compartido no disponible.');
 const response=await fetcher(BASE+'/v1/assist',{...opts,method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({app,task:'assist',text,consent:true,turnstileToken:token,...(sharedConsent?{sharedConsent:true}:{})})});
 if(!response.ok)throw Error(response.status===429?'Cuota gratuita agotada. No se usará ningún proveedor de pago.':response.status===403?'Verificación humana no válida. Vuelve a verificar.':'IA pública no disponible ('+response.status+').');
 const data=await response.json();if(data?.ok!==true||data.app!==app||data.task!=='assist'||typeof data.text!=='string'||!data.text.trim()||typeof data.model!=='string')throw Error('Respuesta inesperada de IA.');if(!Array.isArray(status.models)||!status.models.includes(data.model)&&!(sharedConsent&&status.sharedModels.includes(data.model)))throw Error('Modelo no autorizado en esta consulta.');return data;
}
function turnstile(){
 if(window.turnstile)return Promise.resolve(window.turnstile);
 if(window.__msbTurnstile)return window.__msbTurnstile;
 window.__msbTurnstile=new Promise((resolve,reject)=>{
  const sc=document.createElement('script');sc.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';sc.async=true;sc.defer=true;
  sc.onload=()=>window.turnstile?resolve(window.turnstile):reject(Error('Verificación no disponible.'));sc.onerror=()=>reject(Error('No se pudo cargar la verificación.'));document.head.append(sc);
 }).catch(e=>{delete window.__msbTurnstile;throw e;});return window.__msbTurnstile;
}
export function mountPublicAssist(host,{app,getText,title='Asesoría IA gratuita',onResult}={}){
 const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const panel=make('details');panel.className='msb-public-assist';const summary=make('summary',title);panel.append(summary);
 const hint=make('p','Opcional: la IA propone texto y no ejecuta acciones, no necesita cuenta ni clave. No envíes credenciales ni datos privados.');
 const prepare=make('button','Preparar consulta');prepare.type='button';const form=make('div');form.hidden=true;
 const label=make('label','Texto que se enviará (editable)');const field=make('textarea');field.rows=5;field.setAttribute('aria-label','Texto de consulta IA pública');label.append(field);
 const checkbox=make('input');checkbox.type='checkbox';const consent=make('label');consent.append(checkbox,document.createTextNode(' Acepto enviar exclusivamente el texto visible a la IA pública de Cloudflare.'));
 const shared=make('input');shared.type='checkbox';const sharedLabel=make('label');sharedLabel.hidden=true;sharedLabel.append(shared,document.createTextNode(' Autorizo además que este objetivo de texto no sensible pueda llegar a proveedores Free del Gateway compartido (Groq, Z.ai, Munito y modelos locales; procesamiento internacional posible). Solo si Cloudflare no dispone de capacidad y sin reintento ambiguo. No incluyo código, documentos, secretos ni datos personales.'));
 const widget=make('div');const send=make('button','Consultar IA · gratis');send.type='button';send.disabled=true;const status=make('p','Sin conexión solicitada.');status.setAttribute('role','status');const result=make('pre');result.hidden=true;result.style.whiteSpace='pre-wrap';result.style.overflowWrap='anywhere';
 form.append(label,consent,sharedLabel,widget,send);panel.append(hint,prepare,form,status,result);host.append(panel);
 let cfg=null, token='', verifier=null, widgetId=null,busy=false,closed=false;
 function refresh(){send.disabled=busy||!cfg||!checkbox.checked||!token||!field.value.trim()||byteLength(field.value)>cfg.limits.inputBytes;}
 field.addEventListener('input',()=>{shared.checked=false;refresh();});checkbox.addEventListener('change',()=>{if(!checkbox.checked)shared.checked=false;refresh();});
 prepare.addEventListener('click',async()=>{
  if(busy||closed)return;busy=true;prepare.disabled=true;status.textContent='Comprobando disponibilidad gratuita…';token='';cfg=null;refresh();
  try{const source=String(getText?.()??'').trim();if(!source)throw Error('Escribe primero el objetivo de tu consulta.');cfg=await getStatus(app);if(closed)return;field.value=source;field.maxLength=cfg.limits.inputBytes;checkbox.checked=false;shared.checked=false;sharedLabel.hidden=!sharedReady(cfg,app);form.hidden=false;status.textContent='IA disponible. Revisa el texto y completa la verificación humana.';
   verifier=await turnstile();if(closed)return;if(widgetId!==null)verifier.remove(widgetId);
   widgetId=verifier.render(widget,{sitekey:cfg.siteKey,action:cfg.action,callback:t=>{token=t;refresh();},'expired-callback':()=>{token='';refresh();},'error-callback':()=>{token='';status.textContent='No se pudo verificar; comprueba el widget.';refresh();}});
  }catch(e){if(!closed)status.textContent=e.message;}finally{busy=false;prepare.disabled=false;refresh();}
 });
 send.addEventListener('click',async()=>{
  if(send.disabled||closed)return;const used=token;token='';busy=true;refresh();status.textContent='Consultando IA pública…';result.hidden=true;
  try{const data=await sendAssist({app,text:field.value,token:used,status:cfg,consent:checkbox.checked,sharedConsent:shared.checked&&sharedReady(cfg,app)});if(closed)return;result.textContent=data.text;result.hidden=false;status.textContent='Respuesta de '+data.model+' · sugerencia, no ejecución.';onResult?.(data);}
  catch(e){if(!closed)status.textContent=e.message;}finally{busy=false;checkbox.checked=false;shared.checked=false;if(!closed&&widgetId!==null)verifier.reset(widgetId);refresh();}
 });
 return ()=>{closed=true;if(widgetId!==null)verifier?.remove(widgetId);panel.remove();};
}
