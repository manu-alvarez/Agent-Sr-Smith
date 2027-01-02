export function mountPublicAssist(host:HTMLElement,options:{app:string;getText:()=>string;title?:string;onResult?:(data:{ok:true;text:string;model:string;app:string;task:string})=>void}):()=>void;
export interface PublicAssistStatus {enabled:boolean;siteKey:string;action:string;apps:Array<string|{id:string}>;limits:{inputBytes:number};models:string[];sharedRoutingConfigured?:boolean;sharedApps?:string[];sharedModels?:string[]}
export interface PublicAssistResult {ok:true;text:string;model:string;app:string;task:string}
export function sharedReady(status:PublicAssistStatus|null|undefined,app:string):boolean;
export function sendAssist(options:{app:string;text:string;token:string;status:PublicAssistStatus;consent:boolean;sharedConsent?:boolean},fetcher?:typeof fetch):Promise<PublicAssistResult>;
