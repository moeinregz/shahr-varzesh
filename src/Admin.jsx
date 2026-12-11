import { useEffect, useState } from 'react';
import { Routes, Route, NavLink, Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { adm, api, compress, fmt, getToken, img, setToken, STATUS } from './api.js';

const PL = { torob: 'ترب', digikala: 'دیجی‌کالا', snappmarket: 'اسنپ‌مارکت', basalam: 'باسلام' };

function Login() {
  const nav = useNavigate(); const [f, setF] = useState({ user: '', pass: '' }); const [err, setErr] = useState('');
  const go = async (e) => { e.preventDefault(); try { const r = await api('/admin/login', { method: 'POST', body: f }); setToken(r.token); nav('/admin'); } catch (x) { setErr(x.message); } };
  return (
    <form className="login" onSubmit={go}>
      <h2>ورود به پنل شهر ورزش</h2>
      <label>نام کاربری<input dir="ltr" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} /></label>
      <label>رمز عبور<input type="password" dir="ltr" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} /></label>
      {err && <p className="warn">{err}</p>}<button className="btn">ورود</button>
    </form>
  );
}

function Dash() {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    adm('/stats').then(setS).catch((err) => setError(err.message));
  }, []);
  if (error) return <p className="warn" role="alert">{error}</p>;
  if (!s) return <p role="status">در حال بارگذاری…</p>;
  return (
    <>
      <div className="stats">
        <div><span>محصولات</span><b>{s.products.toLocaleString('fa-IR')}</b></div>
        <div><span>سفارش‌ها</span><b>{s.orders.toLocaleString('fa-IR')}</b></div>
        <div><span>در انتظار بررسی</span><b>{s.pending.toLocaleString('fa-IR')}</b></div>
        <div><span>جمع فروش</span><b>{fmt(s.revenue)}</b></div>
      </div>
      {s.low.length > 0 && <><h3>موجودی کم</h3><ul>{s.low.map((p) => <li key={p._id}><Link to={'/admin/products/' + p._id}>{p.title}</Link> — {p.stock.toLocaleString('fa-IR')} عدد</li>)}</ul></>}
    </>
  );
}

function ListingChips({ l = {} }) {
  return <span className="lchips">{Object.keys(PL).map((k) => l[k] && <em key={k} className={l[k].status} title={l[k].message}>{PL[k]}: {l[k].status === 'live' ? 'ثبت‌شده' : 'خطا'}</em>)}</span>;
}

function ImportDrafts({ onComplete }) {
  const [publish, setPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [errors, setErrors] = useState([]);
  const run = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setErrors([]);
    setProgress('');
    try {
      const rows = JSON.parse(await file.text());
      if (!Array.isArray(rows) || !rows.length || rows.length > 250 ||
          rows.some((row) => typeof row?.title !== 'string' || typeof row.image !== 'string')) {
        throw new Error('فایل باید فهرستی از کالاها با نام و تصویر باشد.');
      }
      let created = 0;
      let existing = 0;
      const failed = [];
      for (const [index, row] of rows.entries()) {
        setProgress(`در حال بررسی ${index + 1} از ${rows.length}`);
        try {
          const result = await adm('/import-draft', { method: 'POST', body: { title: row.title, image: row.image, publish } });
          if (result.created) created += 1;
          else existing += 1;
        } catch (error) {
          failed.push(`${row.title} — ${error.message}`);
        }
      }
      setProgress(publish ? `${created + existing} محصول منتشر شد، ${failed.length} خطا.` : `${created} پیش‌نویس ثبت شد، ${existing} مورد قبلاً ثبت شده بود، ${failed.length} خطا.`);
      setErrors(failed);
      await onComplete();
    } catch (error) {
      setErrors([error.message]);
    } finally {
      setBusy(false);
    }
  };
  return <details>
    <summary>ورود گروهی محصولات</summary>
    <label className="radio"><input type="checkbox" checked={publish} disabled={busy} onChange={(event) => setPublish(event.target.checked)} />نمایش در فروشگاه پس از ورود</label>
    <label>فایل محصولات (JSON) <input aria-label="فایل محصولات" type="file" accept=".json,application/json" disabled={busy} onChange={run} /></label>
    {progress && <p role="status">{progress}</p>}
    {errors.length > 0 && <ul className="warn">{errors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
  </details>;
}

function Products() {
  const [list, setList] = useState([]); const [q, setQ] = useState('');
  const load = () => adm('/products' + (q ? '?q=' + encodeURIComponent(q) : '')).then(setList);
  useEffect(() => { load(); }, []);
  const del = async (p) => { if (confirm(`«${p.title}» حذف شود؟`)) { await adm('/products/' + p._id, { method: 'DELETE' }); load(); } };
  const exp = async () => { const r = await api('/admin/export', { auth: true, raw: true }); const u = URL.createObjectURL(await r.blob()); const a = document.createElement('a'); a.href = u; a.download = 'products.csv'; a.click(); };
  return (
    <>
      <div className="bar"><form onSubmit={(e) => { e.preventDefault(); load(); }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو…" /></form><span><button className="btn ghost" onClick={exp}>خروجی CSV برای پنل فروشندگان</button> <Link className="btn" to="/admin/products/new">محصول جدید</Link></span></div>
      <ImportDrafts onComplete={load} />
      <table className="tbl"><thead><tr><th></th><th>عنوان</th><th>قیمت</th><th>موجودی</th><th>بازارگاه‌ها</th><th></th></tr></thead><tbody>
        {list.map((p) => <tr key={p._id}><td><div className="ph sm">{p.images?.[0] && <img src={img(p.images[0])} alt="" />}</div></td><td><Link to={'/admin/products/' + p._id}>{p.title}</Link>{!p.active && <em className="off2"> (پنهان)</em>}</td><td>{p.price ? fmt(p.price) : 'تعیین نشده'}</td><td>{p.stock.toLocaleString('fa-IR')}</td><td><ListingChips l={p.listings} /></td><td><button className="link" onClick={() => del(p)}>حذف</button></td></tr>)}
        {!list.length && <tr><td colSpan="6" className="empty">هنوز محصولی ندارید.</td></tr>}
      </tbody></table>
    </>
  );
}

const blank = { title: '', brand: '', category: '', price: '', oldPrice: '', stock: 1, sku: '', weight: '', basalamCategoryId: '', description: '', specs: [], images: [], active: true };

function ProductForm() {
  const { id } = useParams(); const nav = useNavigate(); const [f, setF] = useState(blank); const [cats, setCats] = useState([]); const [pl, setPl] = useState({}); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const [listings, setListings] = useState({});
  useEffect(() => { api('/categories').then(setCats); if (id !== 'new') adm('/products/' + id).then((p) => { setF({ ...blank, ...p }); setListings(p.listings || {}); setPl(Object.fromEntries(Object.keys(PL).map((key) => [key, !!p.listings?.[key]]))); }).catch((error) => setMsg(error.message)); }, [id]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const upload = async (e) => {
    setMsg('در حال آپلود تصویر…');
    try { const ids = []; for (const file of e.target.files) { const r = await adm('/upload', { method: 'POST', body: { data: await compress(file) } }); ids.push(r.id); } setF((x) => ({ ...x, images: [...x.images, ...ids].slice(0, 8) })); setMsg(''); } catch (x) { setMsg(x.message); }
    e.target.value = '';
  };
  const save = async (send) => {
    setBusy(true); setMsg('');
    try {
      const body = { ...f, platforms: send ? Object.keys(pl).filter((k) => pl[k]) : [], ...(send && { torobEnabled: !!pl.torob }) };
      const r = id === 'new' ? await adm('/products', { method: 'POST', body }) : await adm('/products/' + id, { method: 'PUT', body });
      setListings(r.listings || {}); setMsg('ذخیره شد.'); if (id === 'new') nav('/admin/products/' + r._id, { replace: true });
    } catch (x) { setMsg(x.message); } finally { setBusy(false); }
  };
  const sp = (i, k, v) => setF({ ...f, specs: f.specs.map((s, n) => (n === i ? { ...s, [k]: v } : s)) });
  return (
    <div className="pform">
      <h2>{id === 'new' ? 'محصول جدید' : 'ویرایش محصول'}</h2>
      <label>عنوان محصول<input value={f.title} onChange={set('title')} /></label>
      <div className="two"><label>برند<input value={f.brand} onChange={set('brand')} /></label>
        <label>دسته‌بندی<input list="cats" value={f.category} onChange={set('category')} /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></label></div>
      <div className="two"><label>قیمت (تومان)<input type="number" inputMode="numeric" value={f.price} onChange={set('price')} /></label><label>قیمت قبل از تخفیف (اختیاری)<input type="number" inputMode="numeric" value={f.oldPrice} onChange={set('oldPrice')} /></label></div>
      <div className="two"><label>موجودی<input type="number" value={f.stock} onChange={set('stock')} /></label><label>کد کالا (SKU)<input dir="ltr" value={f.sku} onChange={set('sku')} /></label></div>
      <div className="two"><label>وزن (گرم)<input type="number" min="0" value={f.weight} onChange={set('weight')} /></label><label>شناسه دسته باسلام (اختیاری)<input type="number" min="1" value={f.basalamCategoryId || ''} onChange={set('basalamCategoryId')} /></label></div>
      <label>توضیحات<textarea rows="5" value={f.description} onChange={set('description')} /></label>
      <div><b>تصاویر</b> <small>(حداکثر ۸ تصویر؛ خودکار فشرده می‌شوند)</small>
        <div className="imgs">{f.images.map((i, n) => <div key={i} className="ph sm"><img src={img(i)} alt="" /><button type="button" onClick={() => setF({ ...f, images: f.images.filter((_, x) => x !== n) })} aria-label="حذف تصویر">×</button></div>)}
          <label className="add">+ افزودن<input type="file" accept="image/*" multiple hidden onChange={upload} /></label></div></div>
      <div><b>مشخصات فنی</b>{f.specs.map((s, i) => <div className="two" key={i}><input placeholder="ویژگی (مثلاً جنس)" value={s.k} onChange={(e) => sp(i, 'k', e.target.value)} /><input placeholder="مقدار" value={s.v} onChange={(e) => sp(i, 'v', e.target.value)} /></div>)}
        <button type="button" className="link" onClick={() => setF({ ...f, specs: [...f.specs, { k: '', v: '' }] })}>+ افزودن ویژگی</button></div>
      <label className="radio"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />نمایش در فروشگاه</label>
      <fieldset><legend>ثبت در بازارگاه‌ها</legend>
        {Object.entries(PL).map(([k, v]) => <label key={k} className="radio"><input type="checkbox" checked={!!pl[k]} onChange={(e) => setPl({ ...pl, [k]: e.target.checked })} />{v}{listings[k] && <em className={listings[k].status}> — {({ live: 'در فید', sent: 'دریافت‌شده', error: 'خطا' })[listings[k].status]}{listings[k].message && ` (${listings[k].message})`}</em>}</label>)}
      </fieldset>
      {msg && <p className={msg === 'ذخیره شد.' ? 'ok' : 'warn'}>{msg}</p>}
      <div className="acts"><button className="btn" disabled={busy} onClick={() => save(false)}>ذخیره</button><button className="btn ghost" disabled={busy} onClick={() => save(true)}>ذخیره و ارسال به بازارگاه‌های انتخاب‌شده</button></div>
    </div>
  );
}

function Orders() {
  const [list, setList] = useState([]); const [error, setError] = useState('');
  const load = () => adm('/orders').then(setList).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const st = async (o, status) => {
    setError('');
    try { await adm('/orders/' + o._id, { method: 'PUT', body: { status } }); await load(); }
    catch (e) { setError(e.message); }
  };
  return (
    <div>{error && <p className="warn">{error}</p>}{list.map((o) => (
      <div className="ordercard" key={o._id}>
        <div className="bar"><b>سفارش {o.code}</b><span>{new Date(o.createdAt).toLocaleString('fa-IR')}</span></div>
        <p>{o.customer.name} — <bdi>{o.customer.phone}</bdi> — {o.customer.city}، {o.customer.address}</p>
        {o.items.map((i, n) => <div key={n}>{i.title} × {i.qty.toLocaleString('fa-IR')}</div>)}
        <p>مبلغ: <b>{fmt(o.total)}</b> • {o.payMethod === 'online' ? (o.paid ? 'پرداخت آنلاین (پرداخت‌شده)' : 'پرداخت آنلاین (پرداخت‌نشده)') : 'پرداخت در محل'}</p>
        <select value={o.status} disabled={o.status === 'canceled'} onChange={(e) => st(o, e.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>))}{!list.length && <p className="empty">سفارشی ثبت نشده است.</p>}</div>
  );
}

function Settings() {
  const [s, setS] = useState(null); const [cats, setCats] = useState([]); const [nc, setNc] = useState(''); const [msg, setMsg] = useState('');
  const loadC = () => api('/categories').then(setCats); useEffect(() => { adm('/settings').then(setS).catch((e) => setMsg(e.message)); loadC(); }, []);
  if (!s) return <p>{msg || 'در حال بارگذاری…'}</p>;
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value }); const mk = (p, k) => (e) => setS({ ...s, marketplaces: { ...s.marketplaces, [p]: { ...s.marketplaces?.[p], [k]: e.target.value } } });
  const g = (p, k) => s.marketplaces?.[p]?.[k] || '';
  const save = async () => {
    setMsg('');
    try {
      await adm('/settings', { method: 'PUT', body: { ...s, shippingFee: +(s.shippingFee ?? 50000), freeOver: +(s.freeOver ?? 2000000) } });
      setMsg('تنظیمات ذخیره شد.');
    } catch (e) { setMsg(e.message); }
  };
  return (
    <div className="pform">
      <h2>دسته‌بندی‌ها</h2>
      <div className="chips">{cats.map((c) => <span key={c} className="chip">{c} <button className="link" onClick={async () => { await adm('/categories/' + encodeURIComponent(c), { method: 'DELETE' }); loadC(); }}>×</button></span>)}</div>
      <form className="two" onSubmit={async (e) => { e.preventDefault(); await adm('/categories', { method: 'POST', body: { name: nc } }); setNc(''); loadC(); }}><input placeholder="نام دسته جدید" value={nc} onChange={(e) => setNc(e.target.value)} /><button className="btn">افزودن دسته</button></form>
      <h2>فروشگاه</h2>
      <label>آدرس سایت (مثلاً https://shahrvarzesh.ir)<input dir="ltr" value={s.siteUrl || ''} onChange={set('siteUrl')} /></label>
      <div className="two"><label>تلفن<input value={s.phone || ''} onChange={set('phone')} /></label><label>آدرس<input value={s.address || ''} onChange={set('address')} /></label></div>
      <div className="two"><label>هزینه ارسال (تومان)<input type="number" value={s.shippingFee ?? 50000} onChange={set('shippingFee')} /></label><label>ارسال رایگان بالای (تومان)<input type="number" value={s.freeOver ?? 2000000} onChange={set('freeOver')} /></label></div>
      <label>مرچنت‌کد زرین‌پال (برای پرداخت آنلاین)<input dir="ltr" value={s.zarinpalMerchant || ''} onChange={set('zarinpalMerchant')} /></label>
      <h2>اطلاعات تماس و اعتماد</h2>
      <div className="two"><label>ایمیل<input dir="ltr" value={s.email || ''} onChange={set('email')} /></label><label>ساعت کاری<input placeholder="شنبه تا پنج‌شنبه، ۹ تا ۲۱" value={s.hours || ''} onChange={set('hours')} /></label></div>
      <div className="two"><label>اینستاگرام (آیدی)<input dir="ltr" value={s.instagram || ''} onChange={set('instagram')} /></label><label>تلگرام (آیدی)<input dir="ltr" value={s.telegram || ''} onChange={set('telegram')} /></label></div>
      <label>واتس‌اپ (شماره با کد کشور، مثل 989123456789)<input dir="ltr" value={s.whatsapp || ''} onChange={set('whatsapp')} /></label>
      <label>متن «درباره ما»<textarea rows="4" value={s.about || ''} onChange={set('about')} placeholder="خالی بماند تا متن پیش‌فرض نمایش داده شود" /></label>
      <label>لینک تأیید اینماد<input type="url" dir="ltr" value={s.enamadUrl || ''} onChange={set('enamadUrl')} /></label>
      <h2>اتصال بازارگاه‌ها</h2>
      <p className="hint">فید ترب در مسیر <bdi dir="ltr">/api/torob</bdi> در دسترس است. پذیرش فید را در پنل ترب پیگیری کنید.</p>
      <fieldset><legend>باسلام</legend>
        <p className="hint">توکن برنامه در متغیر BASALAM_TOKEN روی سرور تنظیم می‌شود.</p>
        <div className="two"><label>شناسه غرفه<input type="number" min="1" dir="ltr" value={g('basalam', 'vendorId')} onChange={mk('basalam', 'vendorId')} /></label><label>شناسه دسته پیش‌فرض<input type="number" min="1" dir="ltr" value={g('basalam', 'categoryId')} onChange={mk('basalam', 'categoryId')} /></label></div>
        <label>زمان آماده‌سازی (روز)<input type="number" min="0" dir="ltr" value={s.marketplaces?.basalam?.preparationDays ?? 2} onChange={mk('basalam', 'preparationDays')} /></label>
      </fieldset>
      <fieldset><legend>دیجی‌کالا و اسنپ‌مارکت</legend><p className="hint">ارسال از طریق رابط سازگار با API حساب فروشندگی انجام می‌شود. آدرس و کلید رابط در تنظیمات محیط Vercel وارد می‌شوند.</p></fieldset>
      {msg && <p className="ok">{msg}</p>}<button className="btn" onClick={save}>ذخیره تنظیمات</button>
    </div>
  );
}

function Messages() {
  const [list, setList] = useState([]); const load = () => adm('/messages').then(setList); useEffect(() => { load(); }, []);
  return (
    <div>{list.map((m) => (
      <div className="ordercard" key={m._id} style={m.read ? { opacity: 0.65 } : {}}>
        <div className="bar"><b>{m.name} — <bdi>{m.phone}</bdi></b><span>{new Date(m.createdAt).toLocaleString('fa-IR')}</span></div>
        <p style={{ whiteSpace: 'pre-wrap' }}>{m.message}</p>
        <button className="link" onClick={async () => { await adm('/messages/' + m._id, { method: 'PUT', body: { read: !m.read } }); load(); }}>{m.read ? 'علامت‌گذاری به‌عنوان نخوانده' : 'خوانده شد'}</button>{' '}
        <button className="link" onClick={async () => { if (confirm('پیام حذف شود؟')) { await adm('/messages/' + m._id, { method: 'DELETE' }); load(); } }}>حذف</button>
      </div>))}{!list.length && <p className="empty">پیامی دریافت نشده است.</p>}</div>
  );
}

export default function Admin() {
  const nav = useNavigate();
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route path="*" element={!getToken() ? <Navigate to="/admin/login" replace /> : (
        <div className="admin">
          <aside><b className="logo"><span className="logo-mark" />پنل شهر ورزش</b>
            <NavLink to="/admin" end>داشبورد</NavLink><NavLink to="/admin/products">محصولات</NavLink><NavLink to="/admin/orders">سفارش‌ها</NavLink><NavLink to="/admin/messages">پیام‌ها</NavLink><NavLink to="/admin/settings">تنظیمات</NavLink>
            <Link to="/">مشاهده فروشگاه</Link><button className="link" onClick={() => { setToken(null); nav('/admin/login'); }}>خروج</button></aside>
          <section><Routes><Route index element={<Dash />} /><Route path="products" element={<Products />} /><Route path="products/:id" element={<ProductForm />} /><Route path="orders" element={<Orders />} /><Route path="messages" element={<Messages />} /><Route path="settings" element={<Settings />} /></Routes></section>
        </div>)} />
    </Routes>
  );
}
