import { useEffect, useRef, useState, createContext, useContext } from 'react';
import { BrowserRouter, Routes, Route, Link, NavLink, useNavigate, useParams, useSearchParams, useLocation } from 'react-router-dom';
import { api, fmt, img, STATUS } from './api.js';
import Admin from './Admin.jsx';

const CartCtx = createContext();
const useCart = () => useContext(CartCtx);

function CartProvider({ children }) {
  const [items, set] = useState(() => { try { return JSON.parse(localStorage.getItem('sv_cart')) || []; } catch { return []; } });
  useEffect(() => localStorage.setItem('sv_cart', JSON.stringify(items)), [items]);
  const add = (p, qty = 1) => set((c) => {
    const x = c.find((i) => i.id === p._id);
    if (x) return c.map((i) => (i.id === p._id ? { ...i, qty: Math.min(p.stock, i.qty + qty) } : i));
    return [...c, { id: p._id, title: p.title, price: p.price, image: p.images?.[0] || '', stock: p.stock, qty }];
  });
  const setQty = (id, qty) => set((c) => (qty < 1 ? c.filter((i) => i.id !== id) : c.map((i) => (i.id === id ? { ...i, qty: Math.min(i.stock, qty) } : i))));
  const clear = () => set([]);
  const count = items.reduce((a, i) => a + i.qty, 0), sub = items.reduce((a, i) => a + i.qty * i.price, 0);
  return <CartCtx.Provider value={{ items, add, setQty, clear, count, sub }}>{children}</CartCtx.Provider>;
}

const fa = (n) => Number(n).toLocaleString('fa-IR');
const DEFAULT_ABOUT = 'شهر ورزش فروشگاه آنلاین پوشاک، کفش و تجهیزات ورزشی است. هدف ما این است که ورزشکار حرفه‌ای و کسی که تازه شروع کرده، هر دو بتوانند کالای مناسب خود را با قیمت منصفانه، بدون دردسر و با ارسال به سراسر ایران تهیه کنند.';
const TRUST = [['اصالت کالا', 'همه کالاها اورجینال و دارای ضمانت'], ['پرداخت امن', 'پرداخت در محل یا درگاه بانکی'], ['ارسال به سراسر ایران', 'ارسال سریع با پست و پیک'], ['بازگشت ۷ روزه', 'تعویض و بازگشت کالا بدون دردسر']];
const WHY = [['اصالت کالا', 'کالاها را مستقیم از تأمین‌کنندگان معتبر می‌گیریم و روی اصالتشان تعهد داریم.'], ['قیمت منصفانه', 'قیمت‌ها شفاف و بدون هزینه پنهان است؛ تخفیف‌ها هم واقعی هستند.'], ['پرداخت امن', 'می‌توانید در محل پرداخت کنید یا از درگاه امن بانکی استفاده کنید.'], ['ارسال سریع', 'سفارش‌ها در کمترین زمان آماده و به سراسر کشور ارسال می‌شوند.'], ['بازگشت ۷ روزه', 'اگر کالا مناسب نبود، تا ۷ روز می‌توانید آن را تعویض یا مرجوع کنید.'], ['پشتیبانی واقعی', 'برای انتخاب سایز و مدل با شما همراهیم، قبل و بعد از خرید.']];
const soc = (v, p) => (v.startsWith('http') ? v : p + v.replace(/^@/, ''));

function useTitle(t) { useEffect(() => { document.title = t ? `${t} | شهر ورزش` : 'شهر ورزش | فروشگاه تجهیزات ورزشی'; }, [t]); }

function Shell({ children }) {
  const { count } = useCart(); const nav = useNavigate(); const [cats, setCats] = useState([]); const [s, setS] = useState({}); const [q, setQ] = useState('');
  useEffect(() => { api('/categories').then(setCats).catch(() => {}); api('/settings').then(setS).catch(() => {}); }, []);
  const socials = [['instagram', 'اینستاگرام', 'https://instagram.com/'], ['telegram', 'تلگرام', 'https://t.me/'], ['whatsapp', 'واتس‌اپ', 'https://wa.me/']].filter(([k]) => s[k]);
  return (
    <>
      <div className="ann">ارسال رایگان برای خریدهای بالای {fa(s.freeOver ?? 2000000)} تومان</div>
      <header className="top">
        <div className="wrap row">
          <Link to="/" className="logo"><span className="logo-mark" />شهر ورزش</Link>
          <form className="search" onSubmit={(e) => { e.preventDefault(); nav('/shop?q=' + encodeURIComponent(q)); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو در محصولات…" aria-label="جستجو" />
            <button>جستجو</button>
          </form>
          <Link to="/cart" className="cartlink">سبد خرید{count > 0 && <b>{count.toLocaleString('fa-IR')}</b>}</Link>
        </div>
        <nav className="wrap cats">
          <NavLink to="/shop" end>همه محصولات</NavLink>
          {cats.map((c) => <Link key={c} to={'/shop?category=' + encodeURIComponent(c)}>{c}</Link>)}
          <Link to="/about" className="grow-end">درباره ما</Link><Link to="/contact">تماس با ما</Link><Link to="/track">پیگیری سفارش</Link>
        </nav>
      </header>
      <main className="wrap">{children}</main>
      <footer className="foot"><div className="wrap">
        <div className="trustbar">{TRUST.map(([t, d]) => <div key={t}><b>{t}</b><span>{d}</span></div>)}</div>
        <div className="cols">
          <div><h4>شهر ورزش</h4><p>{(s.about || DEFAULT_ABOUT).slice(0, 170)}…</p>
            {socials.length > 0 && <div className="soc">{socials.map(([k, n, p]) => <a key={k} href={soc(s[k], p)} target="_blank" rel="noopener noreferrer">{n}</a>)}</div>}</div>
          <div><h4>فروشگاه</h4><Link to="/shop">همه محصولات</Link>{cats.slice(0, 5).map((c) => <Link key={c} to={'/shop?category=' + encodeURIComponent(c)}>{c}</Link>)}<Link to="/shop?off=1">تخفیف‌دارها</Link></div>
          <div><h4>راهنمای مشتریان</h4><Link to="/track">پیگیری سفارش</Link><Link to="/page/shipping">ارسال و تحویل</Link><Link to="/page/returns">بازگشت کالا</Link><Link to="/page/faq">پرسش‌های متداول</Link><Link to="/page/terms">قوانین و مقررات</Link></div>
          <div><h4>تماس با ما</h4>
            {s.phone && <span>تلفن: <bdi>{s.phone}</bdi></span>}{s.email && <span>ایمیل: <bdi>{s.email}</bdi></span>}{s.address && <span>{s.address}</span>}{s.hours && <span>ساعت کاری: {s.hours}</span>}
            <Link to="/contact">ارسال پیام</Link><Link to="/about">درباره ما</Link></div>
        </div>
        <div className="badges">{s.enamadUrl && <a href={s.enamadUrl} target="_blank" rel="noreferrer">استعلام اینماد</a>}<span>پرداخت امن</span><span>ضمانت اصالت کالا</span><span>بازگشت ۷ روزه</span></div>
        <div className="copy">© {new Date().getFullYear().toLocaleString('fa-IR', { useGrouping: false })} شهر ورزش — تمامی حقوق محفوظ است.</div>
      </div></footer>
    </>
  );
}

function Card({ p }) {
  const off = p.price > 0 && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  return (
    <Link to={'/product/' + p._id} className="card">
      <div className="ph">{p.images?.[0] ? <img src={img(p.images[0])} alt={p.title} loading="lazy" /> : <span>بدون تصویر</span>}{off > 0 && <i className="off">٪{off.toLocaleString('fa-IR')}</i>}{p.price > 0 && p.stock < 1 && <i className="sold">ناموجود</i>}</div>
      <h3>{p.title}</h3>
      <div className="pr">{p.price > 0 && p.oldPrice > p.price && <s>{fmt(p.oldPrice)}</s>}<b>{p.price > 0 ? fmt(p.price) : 'قیمت به‌زودی اعلام می‌شود'}</b></div>
    </Link>
  );
}

function Section({ title, to, items }) {
  const ref = useRef(null);
  if (!items.length) return null;
  const go = (n) => { const el = ref.current; const dir = getComputedStyle(el).direction === 'rtl' ? -1 : 1; el.scrollBy({ left: n * dir * el.clientWidth * 0.8, behavior: 'smooth' }); };
  return (
    <>
      <div className="sec"><h2>{title}</h2>
        <span className="arrows"><Link to={to}>مشاهده همه</Link>
          <button onClick={() => go(-1)} aria-label="قبلی">›</button><button onClick={() => go(1)} aria-label="بعدی">‹</button></span></div>
      <div className="slider" ref={ref}>{items.map((p) => <Card key={p._id} p={p} />)}</div>
    </>
  );
}

function Home() {
  useTitle(); const [d, setD] = useState({ fresh: [], off: [], best: [] }); const [cats, setCats] = useState([]); const [brands, setBrands] = useState([]); const [s, setS] = useState({});
  useEffect(() => {
    Promise.all([api('/products?size=12'), api('/products?size=12&off=1'), api('/products?size=12&sort=best')]).then(([a, b, c]) => setD({ fresh: a.items, off: b.items, best: c.items.filter((p) => p.sold > 0) })).catch(() => {});
    api('/categories').then(setCats).catch(() => {}); api('/brands').then(setBrands).catch(() => {}); api('/settings').then(setS).catch(() => {});
  }, []);
  return (
    <>
      <section className="hero">
        <div><h1>تجهیزات ورزشی، از اولین تمرین تا خط پایان</h1>
          <p>پوشاک، کفش و ابزار تمرین با ارسال به سراسر ایران؛ ارسال رایگان برای خریدهای بالای {fa(s.freeOver ?? 2000000)} تومان.</p>
          <Link to="/shop" className="btn">دیدن محصولات</Link></div>
      </section>
      <section className="perks">{TRUST.map(([t, x]) => <div key={t}><b>{t}</b><span>{x}</span></div>)}</section>
      {cats.length > 0 && <><h2 className="sec">دسته‌بندی‌ها</h2><div className="chips big">{cats.map((c) => <Link key={c} to={'/shop?category=' + encodeURIComponent(c)}>{c}</Link>)}</div></>}
      <Section title="تازه‌ترین محصولات" to="/shop" items={d.fresh} />
      <Section title="تخفیف‌دارها" to="/shop?off=1" items={d.off} />
      <Section title="پرفروش‌ترین‌ها" to="/shop?sort=best" items={d.best} />
      {!d.fresh.length && <p className="empty">هنوز محصولی ثبت نشده است.</p>}
      {brands.length > 0 && <><h2 className="sec">برندها</h2><div className="chips big">{brands.map((b) => <Link key={b} to={'/shop?brand=' + encodeURIComponent(b)}>{b}</Link>)}</div></>}
      <h2 className="sec">چرا شهر ورزش؟</h2>
      <section className="why">{WHY.map(([t, x]) => <div key={t}><b>{t}</b><p>{x}</p></div>)}</section>
      <section className="aboutband"><div><h2>درباره شهر ورزش</h2><p>{(s.about || DEFAULT_ABOUT).slice(0, 220)}</p></div><div className="cta"><Link to="/about" className="btn">بیشتر بدانید</Link><Link to="/contact" className="btn ghost">تماس با ما</Link></div></section>
    </>
  );
}

function Shop() {
  const [sp, setSp] = useSearchParams(); const [d, setD] = useState({ items: [], pages: 1 }); const [cats, setCats] = useState([]); const [load, setLoad] = useState(true);
  const category = sp.get('category') || '', qq = sp.get('q') || '', sort = sp.get('sort') || 'new', page = +sp.get('page') || 1;
  useTitle(category || (qq ? `جستجوی ${qq}` : 'همه محصولات'));
  useEffect(() => { api('/categories').then(setCats).catch(() => {}); }, []);
  useEffect(() => { setLoad(true); api('/products?' + sp.toString()).then(setD).finally(() => setLoad(false)); }, [sp]);
  const upd = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); if (k !== 'page') n.delete('page'); setSp(n); };
  return (
    <div className="shop">
      <aside>
        <h4>دسته‌بندی</h4>
        <button className={!category ? 'on' : ''} onClick={() => upd('category', '')}>همه</button>
        {cats.map((c) => <button key={c} className={category === c ? 'on' : ''} onClick={() => upd('category', c)}>{c}</button>)}
      </aside>
      <section>
        <div className="bar">
          <span>{qq && <>نتیجه برای «{qq}» — </>}{(d.total || 0).toLocaleString('fa-IR')} محصول</span>
          <select value={sort} onChange={(e) => upd('sort', e.target.value)} aria-label="مرتب‌سازی"><option value="new">جدیدترین</option><option value="best">پرفروش‌ترین</option><option value="cheap">ارزان‌ترین</option><option value="exp">گران‌ترین</option></select>
        </div>
        {!load && !d.items.length ? <p className="empty">محصولی پیدا نشد.</p> : <div className="grid">{d.items.map((p) => <Card key={p._id} p={p} />)}</div>}
        {d.pages > 1 && <div className="pager">{Array.from({ length: d.pages }, (_, i) => <button key={i} className={page === i + 1 ? 'on' : ''} onClick={() => { upd('page', String(i + 1)); scrollTo(0, 0); }}>{(i + 1).toLocaleString('fa-IR')}</button>)}</div>}
      </section>
    </div>
  );
}

function Product() {
  const { id } = useParams(); const { add } = useCart(); const [p, setP] = useState(null); const [err, setErr] = useState(''); const [k, setK] = useState(0); const [qty, setQty] = useState(1); const [ok, setOk] = useState(false);
  useEffect(() => { setP(null); api('/products/' + id).then(setP).catch((e) => setErr(e.message)); }, [id]);
  useTitle(p?.title);
  useEffect(() => {
    if (!p) return; const s = document.createElement('script'); s.type = 'application/ld+json';
    s.text = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name: p.title, brand: p.brand, description: p.description, image: p.images?.map((i) => location.origin + img(i)), ...(p.price > 0 && { offers: { '@type': 'Offer', priceCurrency: 'IRR', price: p.price * 10, availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } }) });
    document.head.appendChild(s); return () => s.remove();
  }, [p]);
  if (err) return <p className="empty">{err}</p>; if (!p) return <p className="empty">در حال بارگذاری…</p>;
  const off = p.price > 0 && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  return (
    <article className="pdp">
      <div className="gal">
        <div className="ph big">{p.images?.[k] ? <img src={img(p.images[k])} alt={p.title} /> : <span>بدون تصویر</span>}</div>
        {p.images?.length > 1 && <div className="thumbs">{p.images.map((i, n) => <button key={i} className={n === k ? 'on' : ''} onClick={() => setK(n)}><img src={img(i)} alt="" /></button>)}</div>}
      </div>
      <div className="info">
        <h1>{p.title}</h1>
        <p className="meta">{p.brand && <>برند: {p.brand} </>}{p.category && <>• دسته: {p.category}</>}</p>
        <div className="pr big">{p.price > 0 && p.oldPrice > p.price && <s>{fmt(p.oldPrice)}</s>}<b>{p.price > 0 ? fmt(p.price) : 'قیمت به‌زودی اعلام می‌شود'}</b>{off > 0 && <i className="off">٪{off.toLocaleString('fa-IR')} تخفیف</i>}</div>
        {p.price > 0 && p.stock > 0 ? (
          <div className="buy">
            <div className="qty"><button onClick={() => setQty(Math.max(1, qty - 1))} aria-label="کم کردن">−</button><span>{qty.toLocaleString('fa-IR')}</span><button onClick={() => setQty(Math.min(p.stock, qty + 1))} aria-label="زیاد کردن">+</button></div>
            <button className="btn" onClick={() => { add(p, qty); setOk(true); setTimeout(() => setOk(false), 1800); }}>{ok ? 'به سبد اضافه شد' : 'افزودن به سبد خرید'}</button>
          </div>
        ) : p.price > 0 && <p className="warn">این محصول فعلاً ناموجود است.</p>}
        {p.specs?.length > 0 && <table className="specs"><tbody>{p.specs.map((s, i) => <tr key={i}><th>{s.k}</th><td>{s.v}</td></tr>)}</tbody></table>}
        {p.description && <div className="desc">{p.description}</div>}
      </div>
    </article>
  );
}

function Cart() {
  useTitle('سبد خرید'); const { items, setQty, sub } = useCart();
  if (!items.length) return <p className="empty">سبد خرید شما خالی است. <Link to="/shop">رفتن به فروشگاه</Link></p>;
  return (
    <div className="cartpage">
      <div>{items.map((i) => (
        <div className="line" key={i.id}>
          <div className="ph sm">{i.image && <img src={img(i.image)} alt="" />}</div>
          <div className="grow"><Link to={'/product/' + i.id}>{i.title}</Link><b>{fmt(i.price)}</b></div>
          <div className="qty"><button onClick={() => setQty(i.id, i.qty - 1)} aria-label="کم کردن">−</button><span>{i.qty.toLocaleString('fa-IR')}</span><button onClick={() => setQty(i.id, i.qty + 1)} aria-label="زیاد کردن">+</button></div>
        </div>))}</div>
      <aside className="sum"><div><span>جمع کالاها</span><b>{fmt(sub)}</b></div><p className="hint">هزینه ارسال در مرحله بعد محاسبه می‌شود.</p><Link to="/checkout" className="btn">ادامه و ثبت سفارش</Link></aside>
    </div>
  );
}

function Checkout() {
  useTitle('ثبت سفارش'); const { items, sub, clear } = useCart(); const nav = useNavigate(); const [s, setS] = useState({ shippingFee: 50000, freeOver: 2000000 });
  const [f, setF] = useState({ name: '', phone: '', city: '', address: '', postal: '' }); const [pay, setPay] = useState('cod'); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/settings').then(setS).catch(() => {}); }, []);
  if (!items.length) return <p className="empty">سبد خرید خالی است.</p>;
  const ship = sub >= s.freeOver ? 0 : s.shippingFee; const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api('/orders', { method: 'POST', body: { items: items.map((i) => ({ id: i.id, qty: i.qty })), customer: f, payMethod: pay } });
      clear(); if (r.payUrl) location.href = r.payUrl; else nav(`/track?code=${encodeURIComponent(r.code)}&new=1`, { state: { phone: f.phone, payError: r.payError } });
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <form className="cartpage" onSubmit={submit}>
      <div className="formcol">
        <h2>اطلاعات ارسال</h2>
        <label>نام و نام خانوادگی<input required value={f.name} onChange={set('name')} /></label>
        <label>شماره موبایل<input required inputMode="numeric" dir="ltr" placeholder="09123456789" value={f.phone} onChange={set('phone')} /></label>
        <label>شهر<input required value={f.city} onChange={set('city')} /></label>
        <label>آدرس کامل<textarea required rows="3" value={f.address} onChange={set('address')} /></label>
        <label>کد پستی<input inputMode="numeric" dir="ltr" value={f.postal} onChange={set('postal')} /></label>
        <h2>روش پرداخت</h2>
        <label className="radio"><input type="radio" checked={pay === 'cod'} onChange={() => setPay('cod')} />پرداخت در محل</label>
        {s.online && <label className="radio"><input type="radio" checked={pay === 'online'} onChange={() => setPay('online')} />پرداخت آنلاین (زرین‌پال)</label>}
      </div>
      <aside className="sum">
        {items.map((i) => <div key={i.id}><span>{i.title} × {i.qty.toLocaleString('fa-IR')}</span></div>)}
        <div><span>جمع کالاها</span><b>{fmt(sub)}</b></div><div><span>هزینه ارسال</span><b>{ship ? fmt(ship) : 'رایگان'}</b></div>
        <div className="tot"><span>مبلغ قابل پرداخت</span><b>{fmt(sub + ship)}</b></div>
        {err && <p className="warn">{err}</p>}
        <button className="btn" disabled={busy}>{busy ? 'در حال ثبت…' : 'ثبت نهایی سفارش'}</button>
      </aside>
    </form>
  );
}

function Track() {
  useTitle('پیگیری سفارش'); const [sp] = useSearchParams(); const { state } = useLocation(); const [code, setCode] = useState(sp.get('code') || ''); const [phone, setPhone] = useState(state?.phone || sp.get('phone') || ''); const [o, setO] = useState(null); const [err, setErr] = useState('');
  const look = async (c = code, p = phone) => { setErr(''); setO(null); try { setO(await api(`/orders/track?code=${encodeURIComponent(c)}&phone=${encodeURIComponent(p)}`)); } catch (e) { setErr(e.message); } };
  useEffect(() => { if (code && phone) look(code, phone); }, []);
  return (
    <div className="narrow">
      {sp.get('new') && <p className="ok">سفارش شما ثبت شد. کد پیگیری را نگه دارید: <b>{sp.get('code')}</b></p>}
      {sp.get('payment') === 'success' && <p className="ok">برای مشاهده تأیید پرداخت، شماره موبایل سفارش را وارد کنید.</p>}
      {state?.payError && <p className="warn">{state.payError}</p>}
      {sp.get('payment') === 'unknown' && <p className="warn">تأیید پرداخت در دسترس نبود. وضعیت سفارش را بررسی کنید.</p>}
      {sp.get('payment') === 'failed' && <p className="warn">پرداخت انجام نشد. سفارش ثبت شده و می‌توانید با ما تماس بگیرید.</p>}
      <h2>پیگیری سفارش</h2>
      <form onSubmit={(e) => { e.preventDefault(); look(); }} className="formcol">
        <label>کد پیگیری<input required dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        <label>شماره موبایل<input required dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <button className="btn">نمایش وضعیت</button>
      </form>
      {err && <p className="warn">{err}</p>}
      {o && <div className="ordercard"><p>وضعیت: <b>{STATUS[o.status]}</b> {o.paid && <em>• پرداخت‌شده</em>}</p>{o.items.map((i, n) => <div key={n}>{i.title} × {i.qty.toLocaleString('fa-IR')}</div>)}<p>مبلغ کل: <b>{fmt(o.total)}</b></p></div>}
    </div>
  );
}

function About() {
  useTitle('درباره ما'); const [s, setS] = useState({}); useEffect(() => { api('/settings').then(setS).catch(() => {}); }, []);
  return (
    <div className="doc">
      <h1>درباره شهر ورزش</h1>
      <p className="lead">{s.about || DEFAULT_ABOUT}</p>
      <h2>ارزش‌های ما</h2>
      <div className="why">{WHY.map(([t, x]) => <div key={t}><b>{t}</b><p>{x}</p></div>)}</div>
      <h2>خرید از ما چطور است؟</h2>
      <ol className="steps"><li><b>انتخاب</b><span>محصول و سایز مناسب را از فروشگاه انتخاب کنید.</span></li><li><b>ثبت سفارش</b><span>اطلاعات ارسال را وارد کنید و روش پرداخت را برگزینید.</span></li><li><b>ارسال</b><span>سفارش آماده و با کد پیگیری برایتان ارسال می‌شود.</span></li><li><b>تحویل و بازگشت</b><span>تا ۷ روز فرصت تعویض یا بازگشت کالا دارید.</span></li></ol>
      <div className="cta"><Link className="btn" to="/shop">رفتن به فروشگاه</Link><Link className="btn ghost" to="/contact">تماس با ما</Link></div>
    </div>
  );
}

function Contact() {
  useTitle('تماس با ما'); const [s, setS] = useState({}); const [f, setF] = useState({ name: '', phone: '', message: '' }); const [st, setSt] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { api('/settings').then(setS).catch(() => {}); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => { e.preventDefault(); setErr(''); setSt('busy'); try { await api('/contact', { method: 'POST', body: f }); setSt('ok'); setF({ name: '', phone: '', message: '' }); } catch (x) { setErr(x.message); setSt(''); } };
  const info = [['تلفن', s.phone], ['ایمیل', s.email], ['آدرس', s.address], ['ساعت کاری', s.hours]].filter(([, v]) => v);
  return (
    <div className="doc wide">
      <h1>تماس با ما</h1>
      <p className="lead">سؤالی درباره سایز، موجودی یا سفارش دارید؟ پیام بگذارید یا مستقیم تماس بگیرید؛ در اولین فرصت پاسخ می‌دهیم.</p>
      <div className="contact">
        <div className="infocards">
          {info.map(([k, v]) => <div key={k}><span>{k}</span><b dir={k === 'تلفن' || k === 'ایمیل' ? 'ltr' : undefined}>{v}</b></div>)}
          {!info.length && <div><span>اطلاعات تماس</span><b>به‌زودی تکمیل می‌شود</b></div>}
          <div><span>پیگیری سفارش</span><Link to="/track">با کد پیگیری و موبایل</Link></div>
          <div><span>راهنما</span><Link to="/page/faq">پرسش‌های متداول</Link></div>
        </div>
        {st === 'ok' ? <div className="ok formcol"><b>پیام شما ثبت شد.</b><span>به‌زودی با شما تماس می‌گیریم.</span><button className="btn" onClick={() => setSt('')}>ارسال پیام دیگر</button></div> : (
          <form className="formcol" onSubmit={send}>
            <label>نام و نام خانوادگی<input required value={f.name} onChange={set('name')} /></label>
            <label>شماره موبایل<input required dir="ltr" inputMode="numeric" placeholder="09123456789" value={f.phone} onChange={set('phone')} /></label>
            <label>پیام شما<textarea required rows="5" value={f.message} onChange={set('message')} /></label>
            {err && <p className="warn">{err}</p>}
            <button className="btn" disabled={st === 'busy'}>{st === 'busy' ? 'در حال ارسال…' : 'ارسال پیام'}</button>
          </form>)}
      </div>
    </div>
  );
}

const FAQ = [
  ['چطور سفارش بدهم؟', 'محصول را به سبد اضافه کنید، اطلاعات ارسال را وارد کنید و روش پرداخت را انتخاب کنید. کد پیگیری بعد از ثبت نمایش داده می‌شود.'],
  ['پرداخت در محل دارید؟', 'بله. می‌توانید هنگام تحویل بسته پرداخت کنید. در صورت فعال بودن درگاه، پرداخت آنلاین هم ممکن است.'],
  ['سفارشم را چطور پیگیری کنم؟', 'در صفحه «پیگیری سفارش» کد پیگیری و شماره موبایلی که با آن سفارش داده‌اید را وارد کنید.'],
  ['اگر سایز مناسب نبود چه کنم؟', 'تا ۷ روز بعد از تحویل می‌توانید کالای استفاده‌نشده را تعویض یا مرجوع کنید. جزئیات در صفحه «بازگشت کالا» است.'],
  ['هزینه ارسال چقدر است؟', 'هزینه ارسال به مبلغ سفارش بستگی دارد و برای خریدهای بالای سقف مشخص‌شده رایگان است؛ مقدار دقیق در صفحه «ارسال و تحویل» آمده است.'],
  ['کالاها اورجینال هستند؟', 'بله. کالاها از تأمین‌کنندگان معتبر تهیه می‌شوند و در صورت هر مشکلی با پشتیبانی در تماس باشید.'],
];
const PAGES = (s) => ({
  shipping: { title: 'ارسال و تحویل', body: <><p>سفارش‌ها پس از ثبت آماده‌سازی و ارسال می‌شوند. زمان تحویل بسته به شهر مقصد معمولاً ۲ تا ۵ روز کاری است.</p><p>هزینه ارسال {fa(s.shippingFee)} تومان است و برای خریدهای بالای {fa(s.freeOver)} تومان رایگان است.</p><p>بعد از ارسال، وضعیت بسته را با کد پیگیری و شماره موبایل در صفحه <Link to="/track">پیگیری سفارش</Link> ببینید.</p></> },
  returns: { title: 'بازگشت کالا', body: <><p>تا ۷ روز پس از تحویل می‌توانید کالا را تعویض یا مرجوع کنید.</p><ul><li>کالا استفاده نشده و سالم باشد.</li><li>بسته‌بندی و برچسب اصلی همراه کالا باشد.</li><li>پیش از ارسال، از طریق <Link to="/contact">تماس با ما</Link> هماهنگ کنید.</li></ul><p>پس از بررسی کالا، مبلغ پرداختی یا کالای جایگزین برای شما ارسال می‌شود.</p></> },
  terms: { title: 'قوانین و مقررات', body: <><p>با ثبت سفارش در شهر ورزش، قوانین زیر را می‌پذیرید.</p><ul><li>قیمت و موجودی کالاها ممکن است بدون اطلاع قبلی تغییر کند؛ مبنا قیمت زمان ثبت سفارش است.</li><li>اطلاعات ارسال را دقیق وارد کنید؛ مسئولیت اشتباه در آدرس یا شماره تماس با خریدار است.</li><li>در صورت ناموجود شدن کالا پس از ثبت، با شما تماس می‌گیریم و مبلغ پرداختی بازگردانده می‌شود.</li><li>اطلاعات شخصی شما فقط برای پردازش و ارسال سفارش استفاده می‌شود.</li></ul></> },
  faq: { title: 'پرسش‌های متداول', body: <div className="faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div> },
});
function InfoPage() {
  const { slug } = useParams(); const [s, setS] = useState({ shippingFee: 50000, freeOver: 2000000 }); useEffect(() => { api('/settings').then(setS).catch(() => {}); }, []);
  const pg = PAGES(s)[slug]; useTitle(pg?.title);
  if (!pg) return <p className="empty">صفحه پیدا نشد.</p>;
  return <div className="doc"><h1>{pg.title}</h1>{pg.body}</div>;
}

function Frame() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return <Shell><Routes><Route path="/" element={<Home />} /><Route path="/shop" element={<Shop />} /><Route path="/product/:id" element={<Product />} /><Route path="/cart" element={<Cart />} /><Route path="/checkout" element={<Checkout />} /><Route path="/track" element={<Track />} /><Route path="/about" element={<About />} /><Route path="/contact" element={<Contact />} /><Route path="/page/:slug" element={<InfoPage />} /><Route path="*" element={<p className="empty">صفحه پیدا نشد.</p>} /></Routes></Shell>;
}
export default function App() {
  return <BrowserRouter><CartProvider><Routes><Route path="/admin/*" element={<Admin />} /><Route path="/*" element={<Frame />} /></Routes></CartProvider></BrowserRouter>;
}
