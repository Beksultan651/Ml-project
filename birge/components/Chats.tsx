'use client';

import Link from 'next/link';
import { useLanguage } from '@/components/LanguageProvider';
import { useRouter } from 'next/navigation';
import { useSiteSearchParams } from '@/lib/use-site-search-params';
import { Check, CheckCheck, MessageCircle, Plus, Send, Users, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Conversation } from '@/lib/types';
import { useBirge } from './AppProvider';
import { Avatar } from './Avatar';

function formatTime(value: string, locale: string) {
  return new Date(value).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function ChatsContent() {
  const { t, locale } = useLanguage();
  const { data, loading, error: connectionError, mutate, refresh } = useBirge();
  const router = useRouter();
  const requestedConversation = useSiteSearchParams().get('conversation');
  const [composer, setComposer] = useState<'direct' | 'group' | null>(null);
  const [title, setTitle] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [personQuery, setPersonQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [readError, setReadError] = useState('');
  const readAttempts = useRef(new Set<string>());
  const messageList = useRef<HTMLDivElement>(null);
  const newChatButton = useRef<HTMLButtonElement>(null);

  const conversations = [...(data?.conversations || [])].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const selected = requestedConversation ? conversations.find(conversation => conversation.id === requestedConversation) : conversations[0];
  const selectedId = selected?.id || '';
  const messages = (data?.messages || []).filter(message => message.conversationId === selectedId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const incomingUnread = messages.filter(message => !message.read && message.senderId !== data?.profile.id).map(message => message.id).join(',');
  const unread = selected?.unread || 0;
  const readKey = `${selectedId}:${incomingUnread}:${unread}`;

  useEffect(() => {
    setSendError(''); setReadError('');
  }, [selectedId]);
  useEffect(() => {
    const pane = messageList.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [selectedId, messages.length]);
  useEffect(() => {
    if (!selectedId || (!unread && !incomingUnread)) return;
    function markVisibleRead() {
      if (document.visibilityState !== 'visible' || readAttempts.current.has(readKey)) return;
      readAttempts.current.add(readKey);
      void mutate({ action: 'readConversation', data: { id: selectedId } }).catch(problem => {
        setReadError(problem instanceof Error ? problem.message : 'Оқылғаны туралы белгі сақталмады.');
      });
    }
    markVisibleRead();
    document.addEventListener('visibilitychange', markVisibleRead);
    return () => document.removeEventListener('visibilitychange', markVisibleRead);
  }, [selectedId, unread, incomingUnread, readKey, mutate]);

  function startComposer(kind: 'direct' | 'group') {
    setComposer(kind); setMembers([]); setTitle(''); setPersonQuery(''); setCreateError('');
  }
  function closeComposer() { setComposer(null); newChatButton.current?.focus(); }
  async function createConversation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating || data?.profile.blocked) return;
    if (composer === 'group' && members.length < 2) { setCreateError('Топқа өзіңізден басқа кемінде екі адамды таңдаңыз.'); return; }
    if (composer === 'direct' && members.length !== 1) { setCreateError('Хат жазатын адамды таңдаңыз.'); return; }
    if (composer === 'group' && !title.trim()) { setCreateError('Топтың атауын жазыңыз.'); return; }
    setCreating(true); setCreateError('');
    try {
      const result = await mutate({ action: 'conversation', data: { members, ...(composer === 'group' ? { title: title.trim() } : {}) } });
      if (!result.id) throw new Error('Чат құрылмады. Қайта көріңіз.');
      closeComposer(); router.push(`/chats?conversation=${encodeURIComponent(result.id)}`, { scroll: false });
    } catch (problem) { setCreateError(problem instanceof Error ? problem.message : 'Чат құру мүмкін болмады.'); }
    finally { setCreating(false); }
  }
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || sending || data?.profile.blocked) return;
    const rawBody = drafts[selectedId] || '';
    const body = rawBody.trim();
    if (!body) { setSendError('Хабарлама мәтінін жазыңыз.'); return; }
    const conversationId = selectedId;
    setSending(true); setSendError('');
    try {
      await mutate({ action: 'message', data: { conversationId, body } });
      setDrafts(previous => ({ ...previous, [conversationId]: previous[conversationId] === rawBody ? '' : previous[conversationId] }));
    } catch (problem) { setSendError(problem instanceof Error ? problem.message : 'Хабарлама жіберілмеді. Мәтін сақталды, қайта көріңіз.'); }
    finally { setSending(false); }
  }
  async function retryRead() {
    if (!selectedId) return;
    setReadError('');
    try { await mutate({ action: 'readConversation', data: { id: selectedId } }); }
    catch (problem) { setReadError(problem instanceof Error ? problem.message : 'Оқылғаны туралы белгі сақталмады.'); }
  }

  if (!data) return <><h1>{t('Хабарламалар')}</h1><section className="card social-empty">{loading ? <p role="status">{t('Хабарламалар жүктелуде…')}</p> : <><p role="alert">{t(connectionError || 'Хабарламалар жүктелмеді.')}</p><button className="button soft" onClick={() => void refresh()}>{t('Қайта жүктеу')}</button></>}</section></>;
  const people = data.people.filter(person => person.id !== data.profile.id);
  const personById = (id: string) => id === data.profile.id ? data.profile : people.find(person => person.id === id);
  const conversationName = (conversation: Conversation) => conversation.kind === 'group' ? conversation.title : personById(conversation.members.find(id => id !== data.profile.id) || '')?.name || conversation.title || t('Жеке чат');
  const selectedPeople = selected?.members.filter(id => id !== data.profile.id).map(personById).filter(person => Boolean(person)) || [];
  const selectedOther = selected?.kind === 'direct' ? selectedPeople[0] : undefined;
  const cannotSend = data.profile.blocked || Boolean(selectedOther?.blocked || selectedOther?.deleted);
  const visiblePeople = people.filter(person => !person.blocked && !person.deleted && `${person.name} ${person.handle} ${person.city}`.toLocaleLowerCase(locale).includes(personQuery.trim().toLocaleLowerCase(locale)));

  return <div className="social-page">
    <header className="social-heading"><div><h1>{t('Хабарламалар')}</h1><p>{t('Жеке әңгімелер мен ортақ істерге арналған топтар.')}</p></div><div className="quick"><button ref={newChatButton} className="button soft" disabled={data.profile.blocked} onClick={() => startComposer('direct')}><Plus size={18} />{t('Жаңа чат')}</button><button className="button primary" disabled={data.profile.blocked} onClick={() => startComposer('group')}><Users size={18} />{t('Топ құру')}</button></div></header>
    {connectionError && <p className="social-error" role="alert">{t(connectionError)}</p>}
    {composer && !data.profile.blocked && <section className="card social-chat-create" aria-labelledby="new-chat-title"><div className="social-heading"><h2 id="new-chat-title">{composer === 'group' ? t('Жаңа топ') : t('Жаңа жеке чат')}</h2><button className="social-icon-button" aria-label={t('Чат құруды жабу')} disabled={creating} onClick={closeComposer}><X size={20} /></button></div><form className="draft profile-form" onSubmit={createConversation}>
      {composer === 'group' && <label>{t('Топ атауы')}<input autoFocus required maxLength={80} value={title} disabled={creating} onChange={event => setTitle(event.target.value)} /></label>}
      <label>{t('Адамдарды іздеу')}<input autoFocus={composer === 'direct'} type="search" placeholder={t('Аты, @аты немесе қаласы')} value={personQuery} onChange={event => setPersonQuery(event.target.value)} /></label>
      <fieldset className="social-member-fieldset" disabled={creating}><legend>{composer === 'group' ? t('Қатысушылар — {count} адам таңдалды', { count: members.length }) : t('Бір адамды таңдаңыз')}</legend><div className="social-members">{visiblePeople.length ? visiblePeople.map(person => <label className="social-member" key={person.id}><input type={composer === 'group' ? 'checkbox' : 'radio'} name="chat-member" checked={members.includes(person.id)} onChange={event => setMembers(previous => composer === 'direct' ? [person.id] : event.target.checked ? [...previous, person.id] : previous.filter(id => id !== person.id))} /><Avatar person={person} /><span><strong>{person.name}</strong><small>{person.handle} · {person.city}</small></span>{person.isDemo && <span className="social-tag">{t('Үлгі')}</span>}</label>) : <p>{t('Адам табылмады.')}</p>}</div></fieldset>
      <small>{composer === 'group' ? t('Өзіңіз автоматты түрде қосыласыз. Кемінде тағы екі адам таңдаңыз.') : ''} {t('Үлгі профильдер автоматты жауап жібермейді.')}</small>
      {createError && <p className="social-error" role="alert">{t(createError)}</p>}
      <div className="quick"><button className="button primary" type="submit" disabled={creating || (composer === 'group' ? members.length < 2 || !title.trim() : members.length !== 1)}>{creating ? t('Құрылуда…') : composer === 'group' ? t('Топты құру') : t('Чатты ашу')}</button><button className="button soft" type="button" disabled={creating} onClick={closeComposer}>{t('Бас тарту')}</button></div>
    </form></section>}
    <div className="card chat-workspace"><aside className="chat-list" aria-label={t('Чаттар тізімі')}><h2>{t('Чаттар')} <span>{conversations.length}</span></h2>
      {conversations.length ? conversations.map(conversation => {
        const other = conversation.kind === 'direct' ? personById(conversation.members.find(id => id !== data.profile.id) || '') : undefined;
        const lastMessage = data.messages.filter(message => message.conversationId === conversation.id).sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
        return <Link key={conversation.id} className={`chat-list-item${conversation.id === selectedId ? ' selected' : ''}`} href={`/chats?conversation=${encodeURIComponent(conversation.id)}`} scroll={false} aria-current={conversation.id === selectedId ? 'page' : undefined}>
          {other ? <Avatar person={other} /> : <span className="social-avatar"><Users size={23} /></span>}<div><strong>{conversationName(conversation)}</strong><small>{lastMessage ? (lastMessage.senderId === data.profile.id ? t('Сіз: {message}', { message: lastMessage.body }) : lastMessage.body) : t('Әңгімені бастаңыз')}</small>{other?.isDemo && <span className="social-tag">{t('Үлгі')}</span>}</div>{conversation.unread > 0 && <span className="chat-unread" aria-label={t('{count} оқылмаған хабарлама', { count: conversation.unread })}>{conversation.unread}</span>}
        </Link>;
      }) : <div className="social-empty"><MessageCircle size={28} /><p>{t('Әзірге чат жоқ.')}</p><button className="social-text-button" disabled={data.profile.blocked} onClick={() => startComposer('direct')}>{t('Алғашқы хатты жазу')}</button></div>}
    </aside>
    <section className="chat-conversation" aria-label={t('Ашық чат')}>
      {selected ? <><header className="chat-header">{selectedOther ? <Link className="social-person-title" href={`/profile?user=${encodeURIComponent(selectedOther.id)}`}><Avatar person={selectedOther} /><div><h2>{conversationName(selected)}</h2><small>{selectedOther.handle}</small></div></Link> : <div><h2>{conversationName(selected)}</h2><small>{t('{count} қатысушы', { count: selected.members.length })}</small></div>}
        {selected.kind === 'group' && <p className="chat-participants">{selected.members.map(id => personById(id)?.name || t('Қатысушы')).join(', ')}</p>}
        {selectedPeople.some(person => person?.isDemo) && <small className="chat-demo-note">{t('Үлгі қатысушылар бар. Олар автоматты түрде жауап бермейді.')}</small>}
      </header>
      <div ref={messageList} className="chat-messages" role="log" aria-label={t('Хабарламалар')} aria-live="polite" aria-relevant="additions">
        {messages.length ? messages.map(message => <article className={`chat-message${message.senderId === data.profile.id ? ' outgoing' : ''}`} key={message.id}>
          {selected.kind === 'group' && message.senderId !== data.profile.id && <Link className="chat-message-author" href={`/profile?user=${encodeURIComponent(message.senderId)}`}>{personById(message.senderId)?.name || t('Қатысушы')}</Link>}
          <p>{message.body}</p><div className="chat-message-meta"><time dateTime={message.createdAt}>{formatTime(message.createdAt, locale)}</time>{message.senderId === data.profile.id && <span>{message.read ? <CheckCheck size={14} /> : <Check size={14} />}{message.read ? t('Оқылды') : t('Жіберілді')}</span>}</div>
        </article>) : <div className="social-empty"><MessageCircle size={32} /><h3>{t('Әңгімені бастаңыз')}</h3><p>{t('Алғашқы хабарламаңызды жазыңыз.')}</p></div>}
      </div>
      {readError && <div className="chat-inline-error"><p className="social-error" role="alert">{t(readError)}</p><button className="social-text-button" onClick={() => void retryRead()}>{t('Қайта белгілеу')}</button></div>}
      {cannotSend && <p className="chat-inline-error" role="status">{data.profile.blocked ? t('Аккаунтыңыз бұғатталғандықтан, хабарлама жібере алмайсыз.') : selectedOther?.deleted ? t('Бұл қатысушының аккаунты жойылған.') : t('Бұл қатысушының аккаунты бұғатталған.')}</p>}
      <form className="chat-compose" onSubmit={send}><label className="social-sr-only" htmlFor="chat-body">{t('Хабарлама мәтіні')}</label><textarea id="chat-body" rows={2} maxLength={4000} placeholder={t('Хабарлама жазыңыз…')} value={drafts[selectedId] || ''} disabled={sending || cannotSend} onChange={event => { const body = event.target.value; setDrafts(previous => ({ ...previous, [selectedId]: body })); setSendError(''); }} /><button className="button primary" type="submit" aria-label={sending ? t('Жіберілуде…') : t('Жіберу')} disabled={sending || cannotSend || !(drafts[selectedId] || '').trim()}><Send size={18} /><span>{sending ? t('Жіберілуде…') : t('Жіберу')}</span></button>{sendError && <p className="social-error" role="alert">{t(sendError)}</p>}</form>
      </> : <div className="social-empty"><MessageCircle size={40} /><h2>{requestedConversation ? t('Чат табылмады') : t('Бірге сөйлесейік')}</h2><p>{requestedConversation ? t('Чаттар тізімінен басқа әңгімені таңдаңыз.') : t('Жеке чат ашыңыз немесе жаңа топ құрыңыз.')}</p><Link className="button soft" href="/people">{t('Адамдарды табу')}</Link></div>}
    </section></div>
  </div>;
}

export default function Chats() {
  const { t } = useLanguage();
  return <Suspense fallback={<p role="status">{t('Хабарламалар жүктелуде…')}</p>}><ChatsContent /></Suspense>;
}
