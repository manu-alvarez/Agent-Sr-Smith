import {useEffect,useRef} from 'react';
import {mountPublicAssist} from '../../lib/public-assist.mjs';
export function PublicGuide({objective}:{objective:string}){
 const ref=useRef<HTMLDivElement>(null), goal=useRef(objective);goal.current=objective;
 useEffect(()=>{if(!ref.current)return;return mountPublicAssist(ref.current,{app:'agente-smith',title:'Asesoría IA gratuita para proyecto',getText:()=>goal.current});},[]);
 return <div ref={ref} className="rounded-panel border border-line bg-surface p-4 mt-4"/>;
}
