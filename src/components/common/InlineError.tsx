import { AlertCircle, RefreshCw } from 'lucide-react';
import './feedback.css';
export function InlineError({message,onRetry}:{message:string;onRetry?:()=>void}) {
 if(!message)return null;
 return <div className="inline-error" role="alert"><AlertCircle size={19}/><span>{message}</span>{onRetry&&<button type="button" onClick={onRetry} aria-label="Qayta yuklash"><RefreshCw size={16}/></button>}</div>;
}
