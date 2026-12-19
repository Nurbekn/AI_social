import { handleDemoApiRequest } from './demoMockApi';

export function isDemoMode(): boolean {
  return typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
}
export function useOwnerSession() { return true; }
const statusMessages:Record<number,string>={400:'Yuborilgan ma’lumot noto‘g‘ri.',401:'Avtorizatsiya talab qilinadi.',403:'Ushbu amal uchun ruxsat yo‘q.',404:'So‘ralgan ma’lumot yoki API topilmadi.',409:'Ma’lumot o‘zgargan. Sahifani yangilang.',413:'Fayl yoki so‘rov hajmi juda katta.',422:'Ma’lumotni qayta tekshiring.',429:'So‘rovlar limiti tugagan.',500:'Serverda ichki xatolik yuz berdi.',502:'Tashqi xizmat javob bermadi.',503:'Xizmat vaqtincha mavjud emas.',504:'Server javobi kechikmoqda.'};
export class ApiError extends Error { readonly status:number; constructor(status:number,message?:string){super(message||statusMessages[status]||`So‘rov bajarilmadi (${status})`);this.name='ApiError';this.status=status;} }
async function readError(response:Response,path:string) {
 const status=response.status;const readable=[400,409,422].includes(status)||(path==='/api/video/music'&&[403,503].includes(status))||(path==='/api/video/reels/publish'&&[403,404,502,503].includes(status))||((path.startsWith('/api/video/flow-prompts')||path.startsWith('/api/video/daily-reel-idea'))&&[429,502,503,504].includes(status))||((path.startsWith('/api/studio/')||path.startsWith('/api/publishing/'))&&status>=400&&status<500);
 if(!readable)return new ApiError(status);
 try {const data=await response.json() as {message?:unknown};const messages=Array.isArray(data.message)?data.message.filter((item):item is string=>typeof item==='string'):typeof data.message==='string'?[data.message]:[];const message=messages.join('; ').slice(0,350);if(message&&!/password|secret|bearer|authorization|database_url|api[_ -]?key/i.test(message))return new ApiError(status,message);}catch{/* use status fallback */}
 return new ApiError(status);
}
export async function apiRequest<T>(path:string,method:'GET'|'POST'|'PATCH'|'DELETE'='GET',timeout=30000,body?:unknown,responseType:'json'|'blob'='json',signal?:AbortSignal):Promise<T> {
 if(!path.startsWith('/api/'))throw new Error('Invalid API path');
 if(isDemoMode())return handleDemoApiRequest<T>(path,method,body,responseType);
 const multipart=body instanceof FormData;const timeoutSignal=AbortSignal.timeout(timeout);const requestSignal=signal?AbortSignal.any([signal,timeoutSignal]):timeoutSignal;
 try {const response=await fetch(path,{method,headers:{Accept:'application/json',...(body!==undefined&&!multipart?{'Content-Type':'application/json'}:{})},body:multipart?body:body!==undefined?JSON.stringify(body):undefined,cache:'no-store',redirect:'error',signal:requestSignal});if(!response.ok)throw await readError(response,path);return await(responseType==='blob'?response.blob():response.json()) as T;
 }catch(error){if(signal?.aborted)throw error;if(error instanceof ApiError)throw error;if(timeoutSignal.aborted)throw new ApiError(408,method==='GET'?'Server javobi kechikmoqda.':'So‘rov kechikdi. Qayta yuborishdan oldin natijani tekshiring.');if(error instanceof TypeError)throw new ApiError(0,'Backend bilan aloqa o‘rnatilmadi.');if(error instanceof SyntaxError)throw new ApiError(502,'Server noto‘g‘ri formatda javob qaytardi.');throw error;}
}
export async function withOwnerToken<T>(_action:(token:string)=>Promise<T>):Promise<T>{void _action;throw new Error('Legacy desktop authentication is disabled');}
