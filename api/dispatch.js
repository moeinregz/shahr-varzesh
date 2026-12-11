import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { db, ObjectId, transaction } from '../server/db.js';
import { PLATFORMS, publish, torobFeed, csv } from '../server/market.js';

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (c, m) => { throw new HttpError(c, m); };
const oid = (s) => { try { return new ObjectId(String(s)); } catch { return null; } };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'canceled'];

function auth(req) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    const claims = jwt.verify(t, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (claims.role === 'admin') return claims;
  } catch {}
  bad(401, 'ورود لازم است');
}
const getSettings = async (d) => (await d.collection('settings').findOne({ _id: 'main' })) || { _id: 'main' };
const origin = (s) => {
  const value = process.env.SITE_URL || s.siteUrl || (process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`);
  const url = value && URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password) bad(503, 'آدرس عمومی HTTPS فروشگاه را تنظیم کنید');
  return url.origin;
};
const merchant = (s) => process.env.ZARINPAL_MERCHANT_ID || s.zarinpalMerchant;
const safeEqual = (value, expected) => {
  const hash = (input) => createHash('sha256').update(String(input)).digest();
  return timingSafeEqual(hash(value), hash(expected));
};
const limitPage = (value, fallback, max) => Math.min(max, Math.max(1, Math.trunc(Number(value)) || fallback));
const enamadLink = (value) => {
  const url = typeof value === 'string' && URL.parse(value);
  return url && url.protocol === 'https:' && url.hostname === 'trustseal.enamad.ir' ? url.href : '';
};
function readImage(value) {
  const match = typeof value === 'string' && /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length > 2_800_000) bad(400, 'فرمت یا حجم تصویر معتبر نیست');
  return { type: match[1], data: Buffer.from(match[2], 'base64') };
}
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const publicOrder = { code: 1, items: 1, total: 1, status: 1, paid: 1, payMethod: 1, _id: 0 };

function cleanProduct(b) {
  const n = (x) => {
    const value = Number(x || 0);
    if (!Number.isSafeInteger(value) || value < 0 || value > 1e12) bad(400, 'اعداد محصول معتبر نیستند');
    return value;
  };
  if (!b.title?.trim()) bad(400, 'عنوان محصول لازم است');
  return {
    title: b.title.trim(), brand: (b.brand || '').trim(), category: (b.category || '').trim(), price: n(b.price),
    oldPrice: n(b.oldPrice), stock: n(b.stock), sku: (b.sku || '').trim(), weight: n(b.weight),
    description: b.description || '', specs: (b.specs || []).filter((s) => s.k && s.v), basalamCategoryId: n(b.basalamCategoryId),
    images: (b.images || []).slice(0, 8), active: b.active !== false,
  };
}

async function pushTo(d, p, platforms) {
  if (!p.price) bad(400, 'برای ارسال محصول به بازارگاه، ابتدا قیمت را وارد کنید');
  const settings = await getSettings(d);
  const products = d.collection('products');
  const loadImage = (id) => d.collection('images').findOne({ _id: oid(id) });
  await Promise.all([...new Set(platforms)].filter((platform) => Object.hasOwn(PLATFORMS, platform)).map(async (platform) => {
    const field = `listings.${platform}`;
    const lock = `publishLocks.${platform}`;
    const now = new Date();
    const claimed = await products.findOneAndUpdate({
      _id: p._id, $or: [{ [lock]: { $exists: false } }, { [lock]: { $lt: now } }],
    }, { $set: { [lock]: new Date(now.getTime() + 120000) } }, { returnDocument: 'after' });
    if (!claimed) return;
    let listing;
    try {
      const config = platform === 'basalam' ? settings : { ...settings, siteUrl: origin(settings) };
      listing = await publish(platform, claimed, config, loadImage);
    } catch (error) {
      listing = { ...claimed.listings?.[platform], status: 'error', message: error.message };
    }
    await products.updateOne({ _id: p._id }, { $set: { [field]: { ...listing, at: new Date() } }, $unset: { [lock]: '' } });
  }));
  return (await products.findOne({ _id: p._id }))?.listings;
}

async function zarinpal(path, payload) {
  const response = await fetch(`https://payment.zarinpal.com/pg/v4/payment/${path}.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Zarinpal HTTP ${response.status}`);
  return response.json();
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://x');
    const routedPath = url.pathname === '/api/dispatch' ? url.searchParams.get('__sv_path') || '' : url.pathname;
    const requestedPath = routedPath === '/sitemap.xml' ? 'sitemap' : routedPath.replace(/^\/api\/?/, '');
    const [a, b, c, e] = requestedPath.split('/').filter(Boolean);
    const q = Object.fromEntries(url.searchParams); const m = req.method; const body = req.body || {};
    if (a === 'health' && m === 'GET') {
      res.setHeader('Cache-Control', 'no-store');
      try { await (await db()).command({ ping: 1 }); return res.json({ ok: true }); }
      catch { return res.status(503).json({ ok: false }); }
    }
    if (a === 'admin' && b === 'login' && m === 'POST') {
      const { ADMIN_USER, ADMIN_PASS, JWT_SECRET } = process.env;
      if (!ADMIN_USER || !ADMIN_PASS || !JWT_SECRET) bad(503, 'ورود مدیر روی سرور تنظیم نشده است');
      if (!safeEqual(body.user, ADMIN_USER) || !safeEqual(body.pass, ADMIN_PASS)) bad(401, 'نام کاربری یا رمز اشتباه است');
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ token: jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '8h' }) });
    }
    if (a === 'admin') { auth(req); res.setHeader('Cache-Control', 'no-store'); }
    const d = await db(); const P = d.collection('products'); const O = d.collection('orders');

    // ---------- عمومی ----------
    if (a === 'products' && m === 'GET') {
      if (b) { const p = await P.findOne({ _id: oid(b), active: true }, { projection: { listings: 0, publishLocks: 0, basalamCategoryId: 0 } }); return p ? res.json(p) : bad(404, 'محصول پیدا نشد'); }
      const f = { active: true };
      if (q.q) f.$or = [{ title: { $regex: esc(q.q), $options: 'i' } }, { brand: { $regex: esc(q.q), $options: 'i' } }];
      if (q.category) f.category = q.category;
      if (q.brand) f.brand = q.brand;
      if (q.off) f.$expr = { $gt: ['$oldPrice', '$price'] };
      if (q.min || q.max) f.price = { ...(q.min && { $gte: +q.min }), ...(q.max && { $lte: +q.max }) };
      const sort = { new: { createdAt: -1 }, best: { sold: -1, createdAt: -1 }, cheap: { price: 1 }, exp: { price: -1 } }[q.sort] || { createdAt: -1 };
      const page = limitPage(q.page, 1, 100000), size = limitPage(q.size, 12, 48);
      const [items, total] = await Promise.all([P.find(f, { projection: { listings: 0, publishLocks: 0, basalamCategoryId: 0 } }).sort(sort).skip((page - 1) * size).limit(size).toArray(), P.countDocuments(f)]);
      return res.json({ items, total, pages: Math.ceil(total / size) });
    }
    if (a === 'categories' && m === 'GET') return res.json((await d.collection('categories').find().sort({ name: 1 }).toArray()).map((x) => x.name));
    if (a === 'settings' && m === 'GET') { const s = await getSettings(d); return res.json({ phone: s.phone || '', address: s.address || '', email: s.email || '', hours: s.hours || '', about: s.about || '', instagram: s.instagram || '', telegram: s.telegram || '', whatsapp: s.whatsapp || '', enamadUrl: enamadLink(s.enamadUrl), shippingFee: s.shippingFee ?? 50000, freeOver: s.freeOver ?? 2000000, online: !!merchant(s) }); }
    if (a === 'brands' && m === 'GET') return res.json((await P.distinct('brand', { active: true })).filter(Boolean).sort());
    if (a === 'contact' && m === 'POST') {
      const name = String(body.name || '').trim().slice(0, 80), phone = String(body.phone || '').trim().slice(0, 20), message = String(body.message || '').trim().slice(0, 2000);
      if (!name || !message) bad(400, 'نام و پیام را وارد کنید');
      if (!/^09\d{9}$/.test(phone)) bad(400, 'شماره موبایل معتبر نیست');
      await d.collection('messages').insertOne({ name, phone, message, read: false, createdAt: new Date() }); return res.json({ ok: 1 });
    }
    if (a === 'image' && m === 'GET') {
      const im = await d.collection('images').findOne({ _id: oid(b) }); if (!im) return res.status(404).end();
      res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Content-Type', imageTypes.has(im.type) ? im.type : 'application/octet-stream'); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); return res.send(im.data.buffer);
    }

    if (a === 'orders' && b === 'track' && m === 'GET') {
      res.setHeader('Cache-Control', 'no-store');
      const o = await O.findOne({ code: q.code || '', 'customer.phone': (q.phone || '').trim() }, { projection: publicOrder });
      return o ? res.json(o) : bad(404, 'سفارشی با این مشخصات پیدا نشد');
    }
    if (a === 'orders' && !b && m === 'POST') {
      const { items, customer: input, payMethod = 'cod' } = body;
      if (!Array.isArray(items) || !items.length || items.length > 50) bad(400, 'سبد خرید معتبر نیست');
      if (!['online', 'cod'].includes(payMethod)) bad(400, 'روش پرداخت معتبر نیست');
      const s = await getSettings(d);
      const merchantId = payMethod === 'online' ? merchant(s) : '';
      if (payMethod === 'online' && !merchantId) bad(400, 'پرداخت آنلاین فعال نیست');
      const callbackOrigin = merchantId && origin(s);
      const customer = {};
      for (const field of ['name', 'phone', 'city', 'address', 'postal']) {
        customer[field] = typeof input?.[field] === 'string' ? input[field].trim().slice(0, 500) : '';
        if (!customer[field] && field !== 'postal') bad(400, 'اطلاعات ارسال را کامل کنید');
      }
      if (!/^09\d{9}$/.test(customer.phone)) bad(400, 'شماره موبایل معتبر نیست');
      const quantities = new Map();
      for (const item of items) {
        const id = oid(item?.id);
        const qty = item?.qty;
        if (!id || !Number.isSafeInteger(qty) || qty < 1 || qty > 1000) bad(400, 'تعداد یا شناسه کالا معتبر نیست');
        const key = String(id);
        quantities.set(key, (quantities.get(key) || 0) + qty);
      }
      const code = randomBytes(9).toString('hex');
      const order = await transaction(async (session) => {
        const lines = [];
        for (const [id, qty] of quantities) {
          const product = await P.findOneAndUpdate({ _id: oid(id), active: true, price: { $gt: 0 }, stock: { $gte: qty } }, {
            $inc: { stock: -qty, sold: qty }, $set: { updatedAt: new Date() },
          }, { session });
          if (!product) bad(409, 'موجودی یکی از کالاهای سبد کافی نیست');
          lines.push({ id, qty, title: product.title, price: product.price, image: product.images?.[0] || '' });
        }
        const subtotal = lines.reduce((sum, line) => sum + line.qty * line.price, 0);
        const shipping = subtotal >= (s.freeOver ?? 2000000) ? 0 : (s.shippingFee ?? 50000);
        const total = subtotal + shipping;
        if (!Number.isSafeInteger(total * 10) || total < 1) bad(400, 'مبلغ سفارش معتبر نیست');
        const doc = { code, items: lines, subtotal, shipping, total, customer, payMethod, status: 'pending', paid: false, createdAt: new Date() };
        if (merchantId) { doc.gatewayMerchant = merchantId; doc.paymentAmount = total * 10; }
        const { insertedId } = await O.insertOne(doc, { session });
        return { ...doc, _id: insertedId };
      });
      if (!merchantId) return res.json({ code });
      try {
        const result = await zarinpal('request', {
          merchant_id: merchantId, amount: order.paymentAmount, currency: 'IRR',
          callback_url: `${callbackOrigin}/api/pay/callback?code=${code}`,
          description: `سفارش ${code} شهر ورزش`, metadata: { mobile: customer.phone },
        });
        const authority = result.data?.authority;
        if (result.data?.code === 100 && typeof authority === 'string' && /^[a-z0-9]+$/i.test(authority)) {
          const updated = await O.updateOne({ _id: order._id, status: 'pending' }, { $set: { authority } });
          if (updated.modifiedCount) return res.json({ code, payUrl: `https://payment.zarinpal.com/pg/StartPay/${authority}` });
        }
      } catch {
        console.error('Zarinpal request failed');
      }
      return res.json({ code, payError: 'اتصال به درگاه ممکن نشد. سفارش ثبت شد.' });
    }
    if (a === 'pay' && b === 'callback' && m === 'GET') {
      res.setHeader('Cache-Control', 'no-store');
      const o = await O.findOne({ code: q.code || '', payMethod: 'online' });
      if (!o?.authority || q.Authority !== o.authority) return res.redirect(302, '/track');
      const back = (status) => res.redirect(302, `/track?code=${encodeURIComponent(o.code)}&payment=${status}`);
      if (o.paid) return back('success');
      if (q.Status !== 'OK' || o.status === 'canceled') return back('failed');
      try {
        const result = await zarinpal('verify', {
          merchant_id: o.gatewayMerchant || merchant(await getSettings(d)),
          amount: o.paymentAmount ?? o.total * 10, authority: o.authority,
        });
        if (![100, 101].includes(result.data?.code)) return back('failed');
        await O.updateOne({ _id: o._id, paid: { $ne: true } }, {
          $set: { paid: true, refId: result.data.ref_id, paidAt: new Date() },
        });
        return back('success');
      } catch {
        return back('unknown');
      }
    }
    if (a === 'torob' && m === 'GET') {
      const s = await getSettings(d); const page = limitPage(q.page, 1, 100000), size = 100; const f = { active: true, price: { $gt: 0 }, 'listings.torob.status': 'live' };
      const [list, total] = await Promise.all([P.find(f).sort({ _id: 1 }).skip((page - 1) * size).limit(size).toArray(), P.countDocuments(f)]);
      return res.json(torobFeed(list, total, { ...s, siteUrl: origin(s) }, page, size));
    }
    if (a === 'sitemap') {
      const s = await getSettings(d); const list = await P.find({ active: true }, { projection: { _id: 1, updatedAt: 1 } }).toArray(); const o = origin(s);
      res.setHeader('Content-Type', 'application/xml');
      return res.send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${o}/</loc></url><url><loc>${o}/shop</loc></url>${list.map((p) => `<url><loc>${o}/product/${p._id}</loc>${p.updatedAt ? `<lastmod>${new Date(p.updatedAt).toISOString()}</lastmod>` : ''}</url>`).join('')}</urlset>`);
    }

    // ---------- مدیریت ----------
    if (a === 'admin') {
      if (b === 'stats') {
        const [products, orders, pending, paid, low] = await Promise.all([P.countDocuments(), O.countDocuments(), O.countDocuments({ status: 'pending' }), O.aggregate([{ $match: { status: { $ne: 'canceled' } } }, { $group: { _id: null, t: { $sum: '$total' } } }]).toArray(), P.find({ stock: { $lte: 3 } }, { projection: { title: 1, stock: 1 } }).limit(10).toArray()]);
        return res.json({ products, orders, pending, revenue: paid[0]?.t || 0, low });
      }
      if (b === 'upload' && m === 'POST') {
        const image = readImage(body.data);
        const result = await d.collection('images').insertOne({ ...image, createdAt: new Date() });
        return res.json({ id: String(result.insertedId) });
      }
      if (b === 'import-draft' && m === 'POST') {
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (!title || title.length > 200) bad(400, 'عنوان محصول معتبر نیست');
        const image = readImage(body.image);
        const imageHash = createHash('sha256').update(image.data).digest('hex');
        const imageId = oid(imageHash.slice(0, 24));
        const productId = oid(createHash('sha256').update(title).update('\0').update(imageHash).digest('hex').slice(0, 24));
        const now = new Date();
        const publish = body.publish === true;
        const product = cleanProduct({ title, active: false, stock: 0, images: [String(imageId)] });
        const created = await transaction(async (session) => {
          await d.collection('images').updateOne({ _id: imageId }, { $setOnInsert: { ...image, createdAt: now } }, { upsert: true, session });
          const { active, ...fields } = product;
          const update = publish
            ? { $setOnInsert: { ...fields, listings: {}, createdAt: now }, $set: { active: true, updatedAt: now } }
            : { $setOnInsert: { ...fields, active, listings: {}, createdAt: now, updatedAt: now } };
          const result = await P.updateOne({ _id: productId }, update, { upsert: true, session });
          return result.upsertedCount === 1;
        });
        return res.json({ id: String(productId), created });
      }
      if (b === 'products') {
        if (!c && m === 'GET') { const f = q.q ? { title: { $regex: esc(q.q), $options: 'i' } } : {}; return res.json(await P.find(f).sort({ createdAt: -1 }).limit(500).toArray()); }
        if (!c && m === 'POST') {
          const doc = { ...cleanProduct(body), listings: {}, createdAt: new Date(), updatedAt: new Date() }; const r = await P.insertOne(doc); doc._id = r.insertedId;
          if (doc.price && Array.isArray(body.platforms) && body.platforms.length) await pushTo(d, doc, body.platforms);
          return res.json(await P.findOne({ _id: r.insertedId }));
        }
        if (c && !e && m === 'GET') { const p = await P.findOne({ _id: oid(c) }); return p ? res.json(p) : bad(404, 'پیدا نشد'); }
        if (c && !e && m === 'PUT') {
          const update = { $set: { ...cleanProduct(body), updatedAt: new Date() } };
          if (body.torobEnabled === false) update.$unset = { 'listings.torob': '' };
          const p = await P.findOneAndUpdate({ _id: oid(c) }, update, { returnDocument: 'after' });
          if (!p) bad(404, 'پیدا نشد');
          if (p.price && Array.isArray(body.platforms) && body.platforms.length) await pushTo(d, p, body.platforms); return res.json(await P.findOne({ _id: oid(c) }));
        }
        if (c && !e && m === 'DELETE') { await P.deleteOne({ _id: oid(c) }); return res.json({ ok: 1 }); }
        if (c && e === 'publish' && m === 'POST') { const p = await P.findOne({ _id: oid(c) }); if (!p) bad(404, 'پیدا نشد'); return res.json({ listings: await pushTo(d, p, Array.isArray(body.platforms) ? body.platforms : []) }); }
      }
      if (b === 'export') { const s = await getSettings(d); res.setHeader('Content-Type', 'text/csv; charset=utf-8'); return res.send(csv(await P.find({ active: true }).toArray(), { ...s, siteUrl: origin(s) })); }
      if (b === 'categories') {
        const C = d.collection('categories');
        if (m === 'POST') { const name = (body.name || '').trim(); if (!name) bad(400, 'نام دسته لازم است'); await C.updateOne({ name }, { $set: { name } }, { upsert: true }); return res.json({ ok: 1 }); }
        if (m === 'DELETE') { await C.deleteOne({ name: decodeURIComponent(c) }); return res.json({ ok: 1 }); }
      }
      if (b === 'orders') {
        if (!c && m === 'GET') return res.json(await O.find().sort({ createdAt: -1 }).limit(300).toArray());
        if (c && m === 'PUT') {
          if (!STATUSES.includes(body.status)) bad(400, 'وضعیت نامعتبر است');
          await transaction(async (session) => {
            const o = await O.findOne({ _id: oid(c) }, { session });
            if (!o) bad(404, 'پیدا نشد');
            if (o.status === body.status) return;
            if (o.status === 'canceled') bad(409, 'سفارش لغوشده دوباره فعال نمی‌شود');
            if (body.status === 'canceled') {
              if (o.paid || o.authority) bad(409, 'پیش از لغو، وضعیت پرداخت را در زرین‌پال تعیین تکلیف کنید');
              for (const line of o.items) {
                await P.updateOne({ _id: oid(line.id) }, {
                  $inc: { stock: line.qty, sold: -line.qty }, $set: { updatedAt: new Date() },
                }, { session });
              }
            }
            await O.updateOne({ _id: o._id }, { $set: { status: body.status } }, { session });
          });
          return res.json({ ok: 1 });
        }
      }
      if (b === 'messages') {
        const M = d.collection('messages');
        if (!c && m === 'GET') return res.json(await M.find().sort({ createdAt: -1 }).limit(200).toArray());
        if (c && m === 'PUT') { await M.updateOne({ _id: oid(c) }, { $set: { read: !!body.read } }); return res.json({ ok: 1 }); }
        if (c && m === 'DELETE') { await M.deleteOne({ _id: oid(c) }); return res.json({ ok: 1 }); }
      }
      if (b === 'settings') {
        const previous = await getSettings(d);
        if (m === 'GET') {
          const { marketplaces, enamadHtml, ...safe } = previous;
          const { vendorId, categoryId, preparationDays } = marketplaces?.basalam || {};
          return res.json({ ...safe, marketplaces: { basalam: { vendorId, categoryId, preparationDays } } });
        }
        if (m === 'PUT') {
          const fields = ['siteUrl', 'phone', 'address', 'email', 'hours', 'about', 'instagram', 'telegram', 'whatsapp', 'enamadUrl', 'zarinpalMerchant'];
          const set = {};
          for (const field of fields) if (typeof body[field] === 'string') set[field] = body[field].trim().slice(0, 10000);
          for (const field of ['shippingFee', 'freeOver']) {
            if (body[field] === undefined) continue;
            if (!Number.isSafeInteger(body[field]) || body[field] < 0 || body[field] > 1e12) bad(400, 'هزینه ارسال معتبر نیست');
            set[field] = body[field];
          }
          if (set.enamadUrl && !enamadLink(set.enamadUrl)) bad(400, 'لینک تأیید باید از trustseal.enamad.ir باشد');
          if (set.siteUrl) origin({ siteUrl: set.siteUrl });
          for (const field of ['vendorId', 'categoryId', 'preparationDays']) {
            const value = body.marketplaces?.basalam?.[field];
            if (value !== undefined) set[`marketplaces.basalam.${field}`] = String(value).trim();
          }
          if (Object.keys(set).length) await d.collection('settings').updateOne({ _id: 'main' }, { $set: set }, { upsert: true });
          return res.json({ ok: 1 });
        }
      }
    }
    bad(404, 'مسیر پیدا نشد');
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.code).json({ error: err.message });
    console.error(err.name, err.code); return res.status(500).json({ error: 'خطای داخلی سرور' });
  }
}
