'use strict';

const el = id => document.getElementById(id);
const storageKey = 'nom-unsh.admin.session';
let token = sessionStorage.getItem(storageKey);
let section = 'books';
let statusFilter = 'pending';
let reviewBook = null;
let offset = 0;
let term = '';
let busy = false;

function node(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}

function message(text = '') {
  el('notice').textContent = text;
  el('notice').hidden = !text;
}

async function request(path, method = 'GET', body) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method, headers, cache: 'no-store', body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Object.assign(new Error('Request failed'), { status: response.status });
  return response.json();
}

function signedOut() {
  token = null;
  sessionStorage.removeItem(storageKey);
  el('gate').hidden = false;
  el('desk').hidden = el('logout').hidden = true;
  el('rows').replaceChildren();
  el('stats').replaceChildren();
  el('password').value = '';
  el('review-dialog').close(); reviewBook = null;
  section = 'books';
  term = '';
  offset = 0;
  el('query').value = '';
}

async function operate(task) {
  if (busy) return;
  busy = true;
  document.querySelector('main').setAttribute('aria-busy', 'true');
  message();
  try {
    await task();
  } catch (error) {
    if (error.status === 401 || error.status === 403) signedOut();
    const errors = {
      400: 'Оруулсан мэдээллээ шалгана уу.',
      401: 'Нэвтрэх мэдээллээ шалгаад дахин нэвтэрнэ үү.',
      403: 'Энэ бүртгэлд админ эрх олгогдоогүй байна.',
      404: 'Номын төлөв өөрчлөгдсөн байна. Жагсаалтыг шинэчилнэ үү.',
      409: 'Хүсэлт өөрчлөгдсөн байна. Жагсаалтыг шинэчлээд дахин хянана уу.',
      429: 'Олон удаа оролдсон байна. Түр хүлээгээд дахин оролдоно уу.',
    };
    const text = errors[error.status] || 'Сервертэй холбогдож чадсангүй. Дахин оролдоно уу.';
    message(text); el('review-error').textContent = text;
  } finally {
    busy = false;
    document.querySelector('main').removeAttribute('aria-busy');
  }
}

function renderStats(values) {
  const labels = { pending: 'Хянах хүсэлт', published: 'Нийтэд харагдах', rejected: 'Татгалзсан', hidden: 'Нуусан', accounts: 'Бүртгэлтэй хэрэглэгч', refundPending: 'Буцаах төлбөр' };
  el('stats').replaceChildren(...Object.entries(labels).map(([key, label]) => {
    const tile = document.createElement('div');
    tile.append(node('dt', label), node('dd', values[key].toLocaleString('mn-MN')));
    return tile;
  }));
}

function bookRow(book) {
  const row = document.createElement('tr');
  const title = book.title.mn || book.title.en || 'Нэргүй ном';
  const formats = { manuscript: 'Гар бичмэл', epub: 'EPUB', pdf: 'PDF' };
  row.append(node('td', title), node('td', book.author.mn || book.author.en || '—'), node('td', formats[book.source]));
  const status = node('span', book.hiddenByAdmin ? 'Нуусан' : ({ pending: 'Хүлээгдэж буй', approved: 'Зөвшөөрсөн', rejected: 'Татгалзсан' }[book.approvalStatus] || 'Хувийн'));
  status.className = 'status';
  const cell = document.createElement('td');
  cell.append(status);
  const action = node('button', book.hiddenByAdmin ? 'Хязгаарлалтыг авах' : 'Нуух');
  action.onclick = () => operate(async () => {
    await request('/management/books/' + encodeURIComponent(book._id) + '/visibility', 'PUT', { hidden: !book.hiddenByAdmin });
    await dashboard();
  });
  const controls = document.createElement('td');
  controls.className = 'actions';
  const review = node('button', 'Хянах / дэлгэрэнгүй');
  review.onclick = () => operate(() => openReview(book._id));
  controls.append(review);
  if (book.approvalStatus === 'approved') controls.append(action);
  row.append(cell, controls);
  return row;
}

function accountRow(account) {
  const row = document.createElement('tr');
  row.append(node('td', account.email), node('td', account.role === 'admin' ? 'Админ' : 'Уншигч'),
    node('td', new Date(account.createdAt).toLocaleDateString('mn-MN')));
  return row;
}

const money = amount => amount.toLocaleString('mn-MN') + '₮';
const when = ms => ms ? new Date(ms).toLocaleString('mn-MN') : '—';
function refundRow(item) {
  const row = document.createElement('tr');
  const payment = node('td', item.receiptNo);
  payment.append(document.createElement('br'), node('small', [item.provider, item.bank, item.providerTxn].filter(Boolean).join(' · ')));
  row.append(payment, node('td', item.title ? item.title.mn || item.title.en : '—'), node('td', item.email || 'Зочин'),
    node('td', money(item.amount)), node('td', when(item.paidAt)));
  const controls = document.createElement('td');
  controls.className = 'actions';
  if (item.refundedAt) {
    controls.append(node('span', 'Буцаасан ' + when(item.refundedAt) + (item.refundedBy ? ' (гараар)' : '')));
  } else {
    controls.append(node('small', item.refundError || ''));
    const done = node('button', 'Гараар буцаасан');
    done.onclick = () => {
      if (!confirm(item.receiptNo + ' · ' + money(item.amount) + '\nМөнгийг QPay эсвэл банкаар буцаасан гэдгээ баталж байна уу?')) return;
      operate(async () => {
        await request('/management/refunds/' + encodeURIComponent(item.id), 'PUT', { refunded: true });
        await dashboard();
        message('Буцаасан гэж тэмдэглэлээ.');
      });
    };
    controls.append(done);
  }
  row.append(controls);
  return row;
}

async function listing(nextSection = section, nextOffset = offset, nextTerm = term) {
  const params = new URLSearchParams({ q: nextTerm, offset: String(nextOffset) });
  if (nextSection === 'books') params.set('status', statusFilter);
  const data = await request('/management/' + nextSection + '?' + params);
  section = nextSection;
  offset = nextOffset;
  term = nextTerm;
  const books = section === 'books';
  const head = document.createElement('tr');
  const titles = books ? ['Номын нэр', 'Зохиогч', 'Формат', 'Төлөв', 'Үйлдэл']
    : section === 'refunds' ? ['Баримт / гүйлгээ', 'Ном', 'Хэрэглэгч', 'Дүн', 'Төлсөн', 'Буцаалт']
    : ['Имэйл хаяг', 'Эрх', 'Бүртгүүлсэн'];
  head.append(...titles.map(title => node('th', title)));
  el('columns').replaceChildren(head);
  el('rows').replaceChildren(...data.items.map(books ? bookRow : section === 'refunds' ? refundRow : accountRow));
  el('empty').hidden = data.items.length !== 0;
  el('range').textContent = data.items.length ? (offset + 1) + '–' + (offset + data.items.length) : '';
  el('prev').disabled = offset === 0;
  el('next').disabled = !data.more;
  for (const tab of ['books', 'accounts', 'refunds']) el(tab).setAttribute('aria-pressed', String(tab === section));
  el('query').placeholder = books ? 'Номын нэр, зохиогчоор хайх' : section === 'refunds' ? 'Баримт, гүйлгээний дугаараар хайх' : 'Имэйл хаягаар хайх';
  el('query').value = term;
  el('status-filter').hidden = el('status-label').hidden = !books;
}

async function dashboard() {
  const stats = await request('/management/overview');
  await listing();
  renderStats(stats);
  el('gate').hidden = true;
  el('desk').hidden = el('logout').hidden = false;
}

el('login').onsubmit = event => {
  event.preventDefault();
  operate(async () => {
    const login = await request('/auth/login', 'POST', { identity: el('email').value.trim(), password: el('password').value });
    token = login.token;
    try {
      await dashboard();
    } catch (error) {
      await request('/auth/logout', 'POST').catch(() => {});
      signedOut();
      throw error;
    }
    el('password').value = '';
    sessionStorage.setItem(storageKey, token);
  });
};
el('logout').onclick = () => operate(async () => {
  try { await request('/auth/logout', 'POST'); } finally { signedOut(); }
});
el('refresh').onclick = () => operate(dashboard);
for (const tab of ['books', 'accounts', 'refunds']) el(tab).onclick = () => operate(() => listing(tab, 0, ''));
el('search').onsubmit = event => {
  event.preventDefault();
  operate(() => listing(section, 0, el('query').value.trim()));
};
el('prev').onclick = () => operate(() => listing(section, Math.max(0, offset - 20)));
el('next').onclick = () => operate(() => listing(section, offset + 20));
if (token) operate(dashboard);

el('status-filter').onchange = () => { statusFilter = el('status-filter').value; operate(() => listing('books', 0)); };
async function openReview(id) {
  reviewBook = await request('/management/books/' + encodeURIComponent(id));
  el('review-title').textContent = reviewBook.title.mn || reviewBook.title.en;
  el('review-meta').textContent = (reviewBook.author.mn || reviewBook.author.en) + ' · ' + reviewBook.source.toUpperCase() + ' · ' + (reviewBook.ownerEmail || 'Хуучин каталог');
  const labels = { author: 'Өөрийн бүтээл', permission: 'Эрх эзэмшигчийн зөвшөөрөл', 'public-domain': 'Нийтийн өмч / нээлттэй лиценз' };
  el('review-rights').textContent = reviewBook.rights ? labels[reviewBook.rights.basis] + '\n' + reviewBook.rights.note
    : 'Хуучин бүртгэл: эрхийн мэдүүлэг байхгүй. Эрхийг тусад нь нягталж, нотолгоог шийдвэрийн тайлбарт бичнэ үү.';
  el('review-text').textContent = reviewBook.text?.mn || reviewBook.text?.en || 'Бичвэр байхгүй. Файлыг нээж шалгана уу.';
  el('review-file').hidden = !reviewBook.hasFile;
  el('file-link').hidden = true; el('file-link').removeAttribute('href');
  const actions = { submitted: 'Хүсэлт илгээсэн', withdrawn: 'Буцаасан', approved: 'Зөвшөөрсөн', rejected: 'Татгалзсан', hidden: 'Нуусан', restored: 'Сэргээсэн' };
  el('review-history').replaceChildren(...reviewBook.history.map(item => node('li', new Date(item.at).toLocaleString('mn-MN') + ' · ' + (actions[item.action] || item.action) + (item.note ? ' — ' + item.note : ''))));
  el('decision-form').hidden = reviewBook.approvalStatus !== 'pending';
  el('review-note').value = ''; el('rights-verified').checked = false; el('review-error').textContent = '';
  if (!el('review-dialog').open) el('review-dialog').showModal();
}
el('review-close').onclick = () => { if (!busy) el('review-dialog').close(); };
el('review-file').onclick = () => operate(async () => {
  const file = await request('/management/books/' + encodeURIComponent(reviewBook.id) + '/file-ticket', 'POST', {});
  el('file-link').href = file.path; el('file-link').hidden = false; el('file-link').focus();
});
el('decision-form').onsubmit = event => {
  event.preventDefault();
  const decision = event.submitter?.value;
  if (!['approve', 'reject'].includes(decision) || !reviewBook) return;
  if (decision === 'approve' && !el('rights-verified').checked) {
    el('review-error').textContent = 'Агуулга, түгээх эрхийг нягталснаа батална уу.'; return;
  }
  operate(async () => {
    await request('/management/books/' + encodeURIComponent(reviewBook.id) + '/decision', 'PUT', {
      decision, requestId: reviewBook.requestId, note: el('review-note').value.trim(), rightsVerified: el('rights-verified').checked,
    });
    el('review-dialog').close(); reviewBook = null; await dashboard();
    message(decision === 'approve' ? 'Зөвшөөрөгдлөө. Ном нийтийн хайлтад харагдана.' : 'Шалтгааныг зохиогчид харууллаа.');
  });
};
