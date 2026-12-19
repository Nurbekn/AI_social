import { useEffect, useState } from 'react';
import { Workflow, Gauge, Layers, Link2, Users } from 'lucide-react';
import { ProvidersPanel } from './ProvidersPanel';
import { AgentModelsPanel } from './AgentModelsPanel';
import { RoutingPolicyPanel } from './RoutingPolicyPanel';
import { ModelUsagePanel } from './ModelUsagePanel';
import { AiEnginesPanel } from './AiEnginesPanel';
import './providers.css';
const tabs=[{id:'accounts',name:'Akkauntlar',icon:Link2},{id:'routing',name:'Model taqsimoti',icon:Workflow},{id:'usage',name:'Limitlar',icon:Gauge},{id:'engines',name:'AI imkoniyatlari',icon:Layers},{id:'agents',name:'Agent modellari',icon:Users}] as const;
type Tab=typeof tabs[number]['id'];
export function AiConfiguration(){
const [tab,setTab]=useState<Tab>(()=>{try{const saved=localStorage.getItem('ai-os:ai-tab');return tabs.find(item=>item.id===saved)?.id??'accounts';}catch{return 'accounts';}});
useEffect(()=>{try{localStorage.setItem('ai-os:ai-tab',tab);}catch{/* Storage unavailable */}},[tab]);
return <section className="ai-control-center"><nav className="ai-center-tabs" aria-label="AI provayder sozlamalari">{tabs.map(item=>{const Icon=item.icon;return <button type="button" key={item.id} data-selected={tab===item.id} aria-pressed={tab===item.id} onClick={()=>setTab(item.id)}><Icon size={17}/>{item.name}</button>;})}</nav>{tab==='accounts'&&<ProvidersPanel/>}{tab==='routing'&&<RoutingPolicyPanel/>}{tab==='usage'&&<ModelUsagePanel/>}{tab==='engines'&&<AiEnginesPanel/>}{tab==='agents'&&<AgentModelsPanel/>}</section>;}
