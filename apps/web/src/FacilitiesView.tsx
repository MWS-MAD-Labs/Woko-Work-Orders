import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, Check, ClipboardCheck, PackagePlus, Plus, RotateCcw, Wrench, X } from 'lucide-react';
import { ApiError, api, authLoginUrl } from './api';
import './facilities.css';
import type { Locale } from './i18n';
import type { CurrentUser } from './types';
import { userCan } from './permissions';
import { assetCategory, FacilityAssetFilters, matchesAsset } from './FacilityAssetFilters';
import { FacilityInventory } from './FacilityInventory';
import { ModalLayer } from './ModalLayer';

export interface FacilityAsset { id: string; name: string; asset_code: string; category?: string; quantity: number; active: boolean; }
export interface FacilityRequestItem { asset_id: string; asset_name: string; quantity: number; returned_quantity?: number; condition?: 'GOOD' | 'DAMAGED' | 'MISSING'; issue_note?: string; issue_resolved_at?: string | null; }
export interface FacilityRequest { id: string; purpose: string; location: string; starts_at: string; ends_at: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'RETURNED' | 'RETURNED_WITH_ISSUES'; requester_id: string; requester_name: string; approver_id: string | null; approver_name: string | null; items: FacilityRequestItem[]; decision_note?: string | null; return_note?: string | null; }

type BookingLine = { assetId: string; quantity: number };
const copy = {
  en: { title: 'Facilities bookings', subtitle: 'Request equipment and track returns', book: 'New booking', myBookings: 'My bookings', allBookings: 'All bookings', inventory: 'Asset register', purpose: 'Purpose', location: 'Location', starts: 'Starts at', ends: 'Ends at', assets: 'Assets', add: 'Add asset', submit: 'Request booking', cancel: 'Cancel', quantity: 'Quantity', asset: 'Asset', noAssets: 'No active assets are available. Ask a facilities manager to add one to the asset register.', empty: 'No bookings yet.', requester: 'Requester', approver: 'Facilities manager', decision: 'Decision', decisionNote: 'Decision note', approve: 'Approve', reject: 'Reject', return: 'Verify return', returnNote: 'Return note', condition: 'Condition', issue: 'Damage or missing-item note', good: 'Good', damaged: 'Damaged', missing: 'Missing', save: 'Save', resolveIssues: 'Resolve issues', resolutionNote: 'Resolution note', resolve: 'Resolve', addAsset: 'Add asset', name: 'Asset name', code: 'Asset code', available: 'Available quantity', active: 'Active', inactive: 'Inactive', awaiting: 'Awaiting return inspection', overdue: 'Overdue — awaiting return inspection', pastStart: 'The booking must start after the current time (WIB).', endBeforeStart: 'The booking must end after it starts.', outsideWindow: 'The booking must start and end within two calendar months from today (WIB).', required: 'Complete the purpose, location, dates, and at least one asset.', created: 'Booking request submitted.', updated: 'Booking updated.', error: 'The request could not be completed. Please try again.', noPermission: 'An active Facilities Manager or Administrator role is required.', status_PENDING: 'PENDING', status_APPROVED: 'APPROVED', status_REJECTED: 'REJECTED', status_CANCELLED: 'CANCELLED', status_RETURNED: 'RETURNED', status_RETURNED_WITH_ISSUES: 'RETURNED WITH ISSUES', manage: 'Manage inventory', requests: 'Booking requests', remove: 'Remove', requestEnd: 'Booking ends', returned: 'Returned quantity' },
  id: { title: 'Peminjaman fasilitas', subtitle: 'Ajukan peralatan dan lacak pengembaliannya', book: 'Peminjaman baru', myBookings: 'Peminjaman saya', allBookings: 'Semua peminjaman', inventory: 'Daftar aset', purpose: 'Keperluan', location: 'Lokasi', starts: 'Mulai', ends: 'Selesai', assets: 'Aset', add: 'Tambah aset', submit: 'Ajukan peminjaman', cancel: 'Batal', quantity: 'Jumlah', asset: 'Aset', noAssets: 'Belum ada aset aktif. Minta manajer fasilitas menambahkannya ke daftar aset.', empty: 'Belum ada peminjaman.', requester: 'Pemohon', approver: 'Manajer Fasilitas', decision: 'Keputusan', decisionNote: 'Catatan keputusan', approve: 'Setujui', reject: 'Tolak', return: 'Verifikasi pengembalian', returnNote: 'Catatan pengembalian', condition: 'Kondisi', issue: 'Catatan kerusakan atau kehilangan', good: 'Baik', damaged: 'Rusak', missing: 'Hilang', save: 'Simpan', resolveIssues: 'Selesaikan masalah', resolutionNote: 'Catatan penyelesaian', resolve: 'Selesaikan', addAsset: 'Tambah aset', name: 'Nama aset', code: 'Kode aset', available: 'Jumlah tersedia', active: 'Aktif', inactive: 'Tidak aktif', awaiting: 'Menunggu pemeriksaan pengembalian', overdue: 'Terlambat — menunggu pemeriksaan pengembalian', pastStart: 'Waktu mulai peminjaman harus setelah waktu sekarang (WIB).', endBeforeStart: 'Waktu selesai peminjaman harus setelah waktu mulai.', outsideWindow: 'Tanggal mulai dan selesai peminjaman harus dalam dua bulan kalender dari hari ini (WIB).', required: 'Lengkapi keperluan, lokasi, waktu, dan setidaknya satu aset.', created: 'Permohonan peminjaman dikirim.', updated: 'Peminjaman diperbarui.', error: 'Permintaan tidak dapat diselesaikan. Silakan coba lagi.', noPermission: 'Peran Manajer Fasilitas atau Administrator yang aktif diperlukan.', status_PENDING: 'MENUNGGU', status_APPROVED: 'DISETUJUI', status_REJECTED: 'DITOLAK', status_CANCELLED: 'DIBATALKAN', status_RETURNED: 'DIKEMBALIKAN', status_RETURNED_WITH_ISSUES: 'DIKEMBALIKAN DENGAN MASALAH', manage: 'Kelola aset', requests: 'Permohonan peminjaman', remove: 'Hapus', requestEnd: 'Peminjaman berakhir', returned: 'Jumlah dikembalikan' },
} as const satisfies Record<Locale, Record<string, string>>;
type Copy = { [Key in keyof typeof copy.en]: string };

function isManager(user: CurrentUser) { return userCan(user, 'facilities.manage'); }
function formatDate(value: string, locale: Locale) { return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-GB', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) + ' WIB'; }
function bookingWindowEnd(now = new Date()) { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now); const part = (type: string) => Number(parts.find((value) => value.type === type)!.value); const next = new Date(Date.UTC(part('year'), part('month') + 1, 1)); const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate(); return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(part('day'), lastDay)).padStart(2, '0')}T23:59`; }
function jakartaIso(value: string) { const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value); if (!match) return null; return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]) - 7, Number(match[5]))).toISOString(); }

export function FacilitiesView({ currentUser, locale, onSessionRestored }: { currentUser: CurrentUser; locale: Locale; onSessionRestored?: (user: CurrentUser) => void }) {
  const [search, setSearch] = useState(''); const [category, setCategory] = useState('');
  const t: Copy = copy[locale]; const manager = isManager(currentUser);
  const [assets, setAssets] = useState<FacilityAsset[]>([]); const [requests, setRequests] = useState<FacilityRequest[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [showForm, setShowForm] = useState(false); const [showInventory, setShowInventory] = useState(false);
  const load = async () => { setLoading(true); setError(''); try { const [loadedAssets, loadedRequests] = await Promise.all([api<FacilityAsset[]>('/facilities/assets'), api<FacilityRequest[]>('/facilities/requests')]); setAssets(loadedAssets); setRequests(loadedRequests); } catch (caught) { setError(caught instanceof Error ? caught.message : t.error); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  const visibleRequests = manager ? requests : requests.filter((request) => request.requester_id === currentUser.id);
  return <section className="facilities-view"><header className="page-header facilities-header"><div><span className="eyebrow">{t.requests}</span><h1>{t.title}</h1><p>{t.subtitle}</p></div><div className="header-actions"><button className="secondary-button" onClick={() => setShowInventory(true)} hidden={!manager}><PackagePlus /> {t.manage}</button><button className="primary-button" onClick={() => setShowForm(true)}><Plus /> {t.book}</button></div></header>
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="success-message" role="status">{notice}</p>}
    {loading ? <p className="muted">…</p> : <div className="facilities-layout"><section className="facility-request-list" aria-label={manager ? t.allBookings : t.myBookings}><header><h2>{manager ? t.allBookings : t.myBookings}</h2><span>{visibleRequests.length}</span></header>{visibleRequests.length ? visibleRequests.map((request) => <RequestCard key={request.id} request={request} currentUser={currentUser} locale={locale} onSessionRestored={onSessionRestored} onChanged={async (message) => { setNotice(message); await load(); }} onError={setError} />) : <p className="empty-work">{t.empty}</p>}</section><aside className="facility-summary"><h2>{t.assets}</h2><FacilityAssetFilters assets={assets.filter((asset) => asset.active)} locale={locale} search={search} category={category} onSearch={setSearch} onCategory={setCategory} />{assets.filter((asset) => asset.active && matchesAsset(asset, search, category)).map((asset) => <div key={asset.id}><strong>{asset.name}</strong><small>{assetCategory(asset)} · {asset.asset_code} · {asset.quantity} {t.available.toLowerCase()}</small></div>)}{!assets.some((asset) => asset.active) ? <p>{t.noAssets}</p> : !assets.some((asset) => asset.active && matchesAsset(asset, search, category)) && <p>{locale === 'id' ? 'Tidak ada item yang cocok.' : 'No matching items.'}</p>}</aside></div>}
    {showForm && <BookingForm assets={assets} locale={locale} onClose={() => setShowForm(false)} onCreated={async () => { setShowForm(false); setNotice(t.created); await load(); }} onError={setError} />}
    {showInventory && manager && <Sheet title={t.inventory} closeLabel={locale === 'id' ? 'Tutup' : 'Close'} onClose={() => setShowInventory(false)}>{() => <FacilityInventory assets={assets} locale={locale} onChanged={async () => { setNotice(t.updated); await load(); }} onError={setError} />}</Sheet>}
  </section>;
}

function BookingForm({ assets, locale, onClose, onCreated, onError }: { assets: FacilityAsset[]; locale: Locale; onClose: () => void; onCreated: () => Promise<void>; onError: (value: string) => void }) {
  const [search, setSearch] = useState(''); const [category, setCategory] = useState('');
  const t: Copy = copy[locale]; const active = assets.filter((asset) => asset.active); const [purpose, setPurpose] = useState(''); const [location, setLocation] = useState(''); const [startsAt, setStartsAt] = useState(''); const [endsAt, setEndsAt] = useState(''); const [items, setItems] = useState<BookingLine[]>(active[0] ? [{ assetId: active[0].id, quantity: 1 }] : []); const [saving, setSaving] = useState(false); const [formError, setFormError] = useState(''); const maxDate = bookingWindowEnd();
  const initialSnapshot = useRef(JSON.stringify({ purpose: '', location: '', startsAt: '', endsAt: '', items: active[0] ? [{ assetId: active[0].id, quantity: 1 }] : [] }));
  const dirty = JSON.stringify({ purpose, location, startsAt, endsAt, items }) !== initialSnapshot.current;
  const submit = async (event: FormEvent) => { event.preventDefault(); setFormError(''); const start = jakartaIso(startsAt); const end = jakartaIso(endsAt); if (!purpose.trim() || !location.trim() || !start || !end || !items.length || items.some((item) => !item.assetId || item.quantity < 1)) { setFormError(t.required); return; }
    if (new Date(start) <= new Date()) { setFormError(t.pastStart); return; }
    if (end <= start) { setFormError(t.endBeforeStart); return; }
    if (startsAt > maxDate || endsAt > maxDate) { setFormError(t.outsideWindow); return; }
    setSaving(true); try { await api('/facilities/requests', { method: 'POST', body: JSON.stringify({ purpose: purpose.trim(), location: location.trim(), startsAt: start, endsAt: end, items: items.map((item) => ({ assetId: item.assetId, quantity: item.quantity })) }) }); await onCreated(); } catch (caught) { const message = caught instanceof Error ? caught.message : t.error; setFormError(message); onError(message); } finally { setSaving(false); } };
  const matching = active.filter((asset) => matchesAsset(asset, search, category));
  const available = matching.filter((asset) => !items.some((item) => item.assetId === asset.id));
  return <Sheet title={t.book} closeLabel={locale === 'id' ? 'Tutup' : 'Close'} onClose={onClose} dirty={dirty} discardMessage={locale === 'id' ? 'Buang perubahan peminjaman yang belum disimpan?' : 'Discard the unsaved booking changes?'}>{(requestClose) => <form className="facility-form" onSubmit={submit}>
    <label>{t.purpose}<input aria-label={t.purpose} value={purpose} onChange={(event) => setPurpose(event.target.value)} maxLength={500} required /></label>
    <label>{t.location}<input aria-label={t.location} value={location} onChange={(event) => setLocation(event.target.value)} maxLength={300} required /></label>
    <p className="muted">{locale === 'id' ? 'Semua waktu peminjaman menggunakan waktu Jakarta (WIB, UTC+7).' : 'All booking times are Jakarta time (WIB, UTC+7).'}</p>
    <div className="facility-dates"><label>{t.starts}<input aria-label={t.starts} type="datetime-local" step="60" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required /></label><label>{t.ends}<input aria-label={t.ends} type="datetime-local" step="60" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} required /></label></div>
    <fieldset><legend>{t.assets}</legend><FacilityAssetFilters assets={active} locale={locale} search={search} category={category} onSearch={setSearch} onCategory={setCategory} />
      {items.map((item, index) => <div className="facility-item-row" key={index}><select aria-label={`${t.asset} ${index + 1}`} value={item.assetId} onChange={(event) => setItems((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, assetId: event.target.value } : line))}>
        {active.filter((asset) => asset.id === item.assetId || (matchesAsset(asset, search, category) && !items.some((line) => line.assetId === asset.id))).map((asset) => <option key={asset.id} value={asset.id}>{asset.name} ({asset.asset_code}) · {assetCategory(asset)}</option>)}
      </select><input aria-label={`${t.quantity} ${index + 1}`} type="number" min="1" max={active.find((asset) => asset.id === item.assetId)?.quantity ?? 1} value={item.quantity} onChange={(event) => setItems((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, quantity: Number(event.target.value) } : line))} /><button className="icon-button" type="button" aria-label={t.remove} disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, lineIndex) => lineIndex !== index))}><X /></button></div>)}
      <button type="button" className="secondary-button" disabled={!available.length} onClick={() => setItems((current) => [...current, { assetId: available[0]!.id, quantity: 1 }])}><Plus /> {t.add}</button>
      {!matching.length && active.length > 0 && <p>{locale === 'id' ? 'Tidak ada item yang cocok.' : 'No matching items.'}</p>}{!active.length && <p className="form-error">{t.noAssets}</p>}
    </fieldset>{formError && <p className="form-error" role="alert">{formError}</p>}<footer className="sheet-actions"><button type="button" className="secondary-button" onClick={requestClose}>{t.cancel}</button><button className="primary-button" disabled={saving || !active.length}>{t.submit}</button></footer>
  </form>}</Sheet>;
}

function RequestCard({ request, currentUser, locale, onChanged, onError, onSessionRestored }: { request: FacilityRequest; currentUser: CurrentUser; locale: Locale; onSessionRestored?: (user: CurrentUser) => void; onChanged: (message: string) => Promise<void>; onError: (value: string) => void }) {
  const t: Copy = copy[locale]; const manager = isManager(currentUser); const canReturn = manager && request.status === 'APPROVED' && new Date(request.ends_at) <= new Date(); const hasUnresolvedIssues = request.status === 'RETURNED_WITH_ISSUES' && request.items.some((item) => !item.issue_resolved_at); const overdue = request.status === 'APPROVED' && new Date(request.ends_at) < new Date(); const [decisionOpen, setDecisionOpen] = useState(false); const [returnOpen, setReturnOpen] = useState(false); const [resolveOpen, setResolveOpen] = useState(false); const [busy, setBusy] = useState(false);
  const cancel = async () => { setBusy(true); try { await api(`/facilities/requests/${request.id}/cancel`, { method: 'POST', body: JSON.stringify({}) }); await onChanged(t.updated); } catch (caught) { onError(caught instanceof Error ? caught.message : t.error); } finally { setBusy(false); } };
  return <article className="facility-request-card"><header><div><span className={`facility-status status-${request.status.toLowerCase()}`}>{t[`status_${request.status}`]}</span><h3>{request.purpose}</h3><p>{request.location} · {formatDate(request.starts_at, locale)} – {formatDate(request.ends_at, locale)}</p></div>{overdue ? <span className="facility-alert"><AlertTriangle /> {t.overdue}</span> : request.status === 'APPROVED' ? <span className="facility-awaiting"><ClipboardCheck /> {t.awaiting}</span> : null}</header><dl><div><dt>{t.requester}</dt><dd>{request.requester_name}</dd></div><div><dt>{t.approver}</dt><dd>{request.approver_name ?? '—'}</dd></div></dl><ul>{request.items.map((item) => <li key={item.asset_id}>{item.asset_name} <strong>×{item.quantity}</strong>{item.returned_quantity != null && <small> · {t.returned}: {item.returned_quantity} · {item.condition}</small>}{item.issue_note && <small> · {item.issue_note}</small>}</li>)}</ul>{request.decision_note && <p className="facility-note">{t.decisionNote}: {request.decision_note}</p>}{request.return_note && <p className="facility-note">{t.returnNote}: {request.return_note}</p>}<footer>{request.requester_id === currentUser.id && request.status === 'PENDING' && <button className="secondary-button" disabled={busy} onClick={() => void cancel()}>{t.cancel}</button>}{manager && request.status === 'PENDING' && <button className="primary-button" disabled={busy} onClick={() => setDecisionOpen(true)}><Check /> {t.decision}</button>}{canReturn && <button className="primary-button" disabled={busy} onClick={() => setReturnOpen(true)}><RotateCcw /> {t.return}</button>}{manager && hasUnresolvedIssues && <button className="primary-button" disabled={busy} onClick={() => setResolveOpen(true)}><Wrench /> {t.resolveIssues}</button>}</footer>{decisionOpen && <DecisionForm request={request} currentUser={currentUser} locale={locale} onClose={() => setDecisionOpen(false)} onChanged={onChanged} onSessionRestored={onSessionRestored} />}{returnOpen && <ReturnForm request={request} locale={locale} onClose={() => setReturnOpen(false)} onChanged={onChanged} onError={onError} />}{resolveOpen && <ResolveIssuesForm request={request} locale={locale} onClose={() => setResolveOpen(false)} onChanged={onChanged} onError={onError} />}</article>;
}

function DecisionForm({ request, currentUser, locale, onClose, onChanged, onSessionRestored }: {
  request: FacilityRequest; currentUser: CurrentUser; locale: Locale; onClose: () => void;
  onChanged: (message: string) => Promise<void>; onSessionRestored?: (user: CurrentUser) => void;
}) {
  const t = copy[locale];
  const recovery = locale === 'id' ? {
    required: 'wajib diisi', missing: 'Isi catatan keputusan.',
    ended: 'Sesi Anda berakhir. Masuk kembali di tab baru, lalu periksa sesi di sini. Catatan Anda tetap tersimpan di formulir ini.',
    signIn: 'Masuk kembali', check: 'Periksa sesi', wrongAccount: 'Masuk dengan akun yang sama untuk melanjutkan.',
    restored: 'Sesi aktif. Pilih Setujui atau Tolak untuk mengirim keputusan.',
  } : {
    required: 'required', missing: 'Enter a decision note.',
    ended: 'Your session ended. Sign in again in a new tab, then check your sign-in here. Your note stays in this form.',
    signIn: 'Sign in again', check: 'Check sign-in', wrongAccount: 'Sign in with the same account to continue.',
    restored: 'You’re signed in. Choose Approve or Reject to submit the decision.',
  };
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const submit = async (decision: 'APPROVED' | 'REJECTED') => {
    if (busy || needsSignIn) return;
    setError(''); setNotice('');
    if (!note.trim()) { setError(recovery.missing); return; }
    setBusy(true);
    try {
      await api(`/facilities/requests/${request.id}/decision`, { method: 'POST', body: JSON.stringify({ decision, note: note.trim() }) });
      onClose();
      await onChanged(t.updated);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setNeedsSignIn(true);
        setError(recovery.ended);
      } else setError(caught instanceof Error ? caught.message : t.error);
    } finally { setBusy(false); }
  };
  const checkSignIn = async () => {
    setBusy(true);
    try {
      const user = await api<CurrentUser>('/me', { cache: 'no-store' });
      if (user.id !== currentUser.id) { setError(recovery.wrongAccount); return; }
      onSessionRestored?.(user);
      setNeedsSignIn(false); setError(''); setNotice(recovery.restored);
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status === 401 ? recovery.ended : caught instanceof Error ? caught.message : t.error);
    } finally { setBusy(false); }
  };
  return <div className="facility-inline-form">
    <label>{t.decisionNote} ({recovery.required})<textarea required value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {needsSignIn && <>
      <a className="secondary-button" href={authLoginUrl('/?view=facilities')} target="_blank" rel="noopener noreferrer">{recovery.signIn}</a>
      <button className="secondary-button" disabled={busy} onClick={() => void checkSignIn()}>{recovery.check}</button>
    </>}
    <button className="primary-button" disabled={busy || needsSignIn} onClick={() => void submit('APPROVED')}>{t.approve}</button>
    <button className="secondary-button" disabled={busy || needsSignIn} onClick={() => void submit('REJECTED')}>{t.reject}</button>
    <button className="icon-button" aria-label={t.cancel} disabled={busy} onClick={onClose}><X /></button>
  </div>;
}

function ReturnForm({ request, locale, onClose, onChanged, onError }: { request: FacilityRequest; locale: Locale; onClose: () => void; onChanged: (message: string) => Promise<void>; onError: (value: string) => void }) { const t: Copy = copy[locale]; const [items, setItems] = useState<Array<{ assetId: string; returnedQuantity: number; condition: 'GOOD' | 'DAMAGED' | 'MISSING'; issueNote: string }>>(request.items.map((item) => ({ assetId: item.asset_id, returnedQuantity: item.quantity, condition: 'GOOD', issueNote: '' }))); const [note, setNote] = useState(''); const submit = async () => { try { await api(`/facilities/requests/${request.id}/return`, { method: 'POST', body: JSON.stringify({ items, note }) }); onClose(); await onChanged(t.updated); } catch (caught) { onError(caught instanceof Error ? caught.message : t.error); } }; return <div className="facility-return-form"><h4>{t.return}</h4>{items.map((item, index) => <div key={item.assetId}><strong>{request.items[index]?.asset_name}</strong><input aria-label={`${t.returned} ${index + 1}`} type="number" min="0" max={request.items[index]?.quantity} value={item.returnedQuantity} onChange={(event) => setItems((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, returnedQuantity: Number(event.target.value) } : line))} /><select aria-label={`${t.condition} ${index + 1}`} value={item.condition} onChange={(event) => setItems((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, condition: event.target.value as 'GOOD' | 'DAMAGED' | 'MISSING' } : line))}><option value="GOOD">{t.good}</option><option value="DAMAGED">{t.damaged}</option><option value="MISSING">{t.missing}</option></select><input aria-label={`${t.issue} ${index + 1}`} placeholder={t.issue} value={item.issueNote} onChange={(event) => setItems((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, issueNote: event.target.value } : line))} /></div>)}<label>{t.returnNote}<textarea value={note} onChange={(event) => setNote(event.target.value)} /></label><button className="primary-button" onClick={() => void submit()}>{t.save}</button><button className="secondary-button" onClick={onClose}>{t.cancel}</button></div>; }

function ResolveIssuesForm({ request, locale, onClose, onChanged, onError }: { request: FacilityRequest; locale: Locale; onClose: () => void; onChanged: (message: string) => Promise<void>; onError: (value: string) => void }) {
  const t: Copy = copy[locale]; const [note, setNote] = useState('');
  const submit = async () => { try { await api(`/facilities/requests/${request.id}/resolve`, { method: 'POST', body: JSON.stringify({ note }) }); onClose(); await onChanged(t.updated); } catch (caught) { onError(caught instanceof Error ? caught.message : t.error); } };
  return <div className="facility-inline-form"><label>{t.resolutionNote}<textarea aria-label={t.resolutionNote} value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} required /></label><button className="primary-button" onClick={() => void submit()}>{t.resolve}</button><button className="secondary-button" onClick={onClose}>{t.cancel}</button></div>;
}

function Sheet({ title, closeLabel, onClose, dirty = false, discardMessage, children }: { title: string; closeLabel: string; onClose: () => void; dirty?: boolean; discardMessage?: string; children: (requestClose: () => void) => ReactNode }) {
  return <ModalLayer backdropClassName="sheet-backdrop" surfaceClassName="sheet facility-sheet" ariaLabel={title} onClose={onClose} dirty={dirty} discardMessage={discardMessage}>
    {(requestClose) => <><header className="sheet-header"><h2>{title}</h2><button className="icon-button" onClick={requestClose} aria-label={closeLabel}><X /></button></header><div className="sheet-content">{children(requestClose)}</div></>}
  </ModalLayer>;
}
