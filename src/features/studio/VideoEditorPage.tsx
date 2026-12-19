import { CreativeProjects } from './CreativeProjects';
import { StudioTabs } from './StudioTabs';
import './studio.css';

export function VideoEditorPage() {
  return <section className="studio-page">
    <header className="studio-header"><h1>Video studiyasi</h1></header>
    <StudioTabs />
    <CreativeProjects kind="video" />
  </section>;
}
