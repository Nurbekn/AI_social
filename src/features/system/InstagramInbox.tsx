import { useState } from 'react';
import { MessageCircle, MessagesSquare, RefreshCw, ArrowLeft } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { BrandIcon } from '../../components/ui/BrandIcon';

type Post = { id: string; content: string; commentCount: number };
type Conversation = { id: string; participantName?: string; lastMessage: string | null; unreadCount: number | null };
type Comment = { id: string; message: string; createdTime: string; from?: { name?: string; username?: string; isOwner?: boolean } };
type Page<T> = { items: T[]; hasMore: boolean; checkedAt: string };
type InboxData = { posts: Page<Post> | null; conversations: Page<Conversation> | null };
const endpoint = '/api/publishing/instagram/inbox';
export function InstagramInbox() {
  const [data, setData] = useState<InboxData>();
  const [tab, setTab] = useState<'comments' | 'messages'>('comments');
  const [selected, setSelected] = useState<Post>();
  const [comments, setComments] = useState<Comment[]>([]);
  const [moreComments, setMoreComments] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    setBusy(true); setError(''); setData(undefined); setSelected(undefined); setComments([]);
    try { setData(await apiRequest<InboxData>(endpoint, 'GET', 120000)); }
    catch { setError('Instagram inbox yuklanmadi.'); }
    finally { setBusy(false); }
  }
  async function openPost(post: Post) {
    setBusy(true); setError(''); setSelected(undefined); setComments([]);
    try {
      const result = await apiRequest<{ comments: Comment[]; hasMore: boolean }>(`${endpoint}/comments/${encodeURIComponent(post.id)}`, 'GET', 200000);
      setComments(result.comments); setMoreComments(result.hasMore); setSelected(post);
    } catch { setError('Post izohlarini yuklab bo‘lmadi.'); }
    finally { setBusy(false); }
  }
  return <section className="settings-card">
    <div className="integration-heading"><BrandIcon brand="instagram" size={42} /><div><h3>Instagram Inbox</h3><p>Powered by Zernio</p></div>
      <button type="button" className="settings-button" disabled={busy} onClick={() => void load()}><RefreshCw size={16} />{busy ? 'Yuklanmoqda...' : 'Yangilash'}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!data && !busy && <p>Instagram xabarlarini ko‘rish uchun Yangilash tugmasini bosing.</p>}
    {data && <>
      <div className="instagram-inbox-tabs">
        <button type="button" data-selected={tab === 'comments'} aria-pressed={tab === 'comments'} disabled={busy} onClick={() => setTab('comments')}><MessageCircle color="#e1306c" size={21} />Comments</button>
        <button type="button" data-selected={tab === 'messages'} aria-pressed={tab === 'messages'} disabled={busy} onClick={() => setTab('messages')}><MessagesSquare color="#a78bfa" size={21} />Direct Messages</button>
      </div>
      {tab === 'comments' && <>
        {!data.posts && <p role="alert">Izohlarni o‘qish ruxsati tekshirilmadi. Zernio va Instagram ulanishini tekshiring.</p>}
        {data.posts && !selected && <><small>Oxirgi 20 tagacha post</small>
          {!data.posts.items.length && <p>Postlar topilmadi.</p>}
          {data.posts.items.map(post => <button type="button" key={post.id} className="instagram-post-row" disabled={busy} onClick={() => void openPost(post)}><span>{post.content?.slice(0, 180) || 'Instagram post'}</span><small><MessageCircle size={15} />{post.commentCount} ta izoh</small></button>)}
          {data.posts.hasMore && <small>Boshqa postlar ham mavjud.</small>}
        </>}
        {selected && <><button type="button" className="settings-button" onClick={() => setSelected(undefined)}><ArrowLeft size={16} />Postlarga qaytish</button><h3>Post izohlari</h3>
          {!comments.length && <p>Izohlar topilmadi.</p>}
          {comments.map(comment => <article className="community-message" key={comment.id}><strong>{comment.from?.username || comment.from?.name || 'Instagram user'}</strong><p>{comment.message}</p><small>{new Date(comment.createdTime).toLocaleString()}</small></article>)}
          {moreComments && <small>Qo‘shimcha izohlar mavjud.</small>}
        </>}
      </>}
      {tab === 'messages' && <>
        {!data.conversations && <p role="alert">Direct Messages ruxsati tekshirilmadi.</p>}
        {data.conversations && <><small>Oxirgi 20 tagacha suhbat</small>
          {!data.conversations.items.length && <p>Suhbatlar topilmadi.</p>}
          {data.conversations.items.map(item => <article className="community-message" key={item.id}><strong>{item.participantName || 'Instagram user'}</strong><p>{item.lastMessage ?? 'Matn mavjud emas'}</p><small>{item.unreadCount === null ? 'O‘qilmagan xabarlar: noma’lum' : `${item.unreadCount} ta o‘qilmagan xabar`}</small></article>)}
        </>}
      </>}
    </>}
    <small>Read-only mode. Avtomatik javob jo‘natish hali yoqilmagan.</small>
  </section>;
}
