import { Component, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';
import './feedback.css';
type Props={children:ReactNode};
type State={failed:boolean};
export class ErrorBoundary extends Component<Props,State> {
 state:State={failed:false};
 static getDerivedStateFromError():State{return{failed:true};}
 componentDidCatch(){console.error('AI OS render error');}
 render(){if(!this.state.failed)return this.props.children;return <section className="page-error" role="alert"><div className="page-error-icon"><AlertTriangle size={30}/></div><h2>Sahifada xatolik yuz berdi</h2><p>Ushbu bo‘limni ochib bo‘lmadi. Sahifani qayta yuklab ko‘ring.</p><Button variant="secondary" onClick={()=>window.location.reload()}><RefreshCw size={17}/>Qayta yuklash</Button></section>;}
}
