/* เข้าสู่ระบบ (Admin ด้วยเบอร์โทร / Super Admin), ขออนุญาตใช้งาน, แผงผู้ดูแล, นำเข้า HS */
const Admin = (() => {
  const el = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number(n || 0).toLocaleString('th-TH');
  let provinces = [];       // [{code,name}]
  let hooks = {};

  /* ======================= helpers ======================= */
  function user() { return Api.session()?.user || null; }
  function isSuper() { return user()?.role === 'superadmin'; }
  /** Super Admin และ Mini Super Admin: ขอบเขตทุกจังหวัด */
  function isNational() { return ['superadmin', 'minisuper'].includes(user()?.role); }
  const ROLE_LABEL = { superadmin: 'Super Admin', minisuper: 'Mini Super Admin', admin: 'Admin', sso: 'ตัวตนกลาง (SSO)' };
  const SYS_LABEL = { ARM: 'Agri-Risk', GGH: 'Green Gain Hub', SAM: 'Smart Agri', ABM: 'ABM (แยกแล้ว)' };   // 3.20.1: ABM แยกการเข้าสู่ระบบแล้ว คงชื่อไว้แสดงประวัติ
  function setMsg(node, text, type = '') {
    if (!node) return;
    node.textContent = text;
    node.className = node.className.replace(/\btext-(red|brand|amber|ink)-\S+/g, '').trim() + ' ' + ({ error: 'text-red-700', success: 'text-brand-700', warn: 'text-amber-700', working: 'text-ink-soft' }[type] || 'text-ink-soft');
  }
  function toast(text, type = 'success') {
    const t = el('toast'); t.textContent = text;
    t.className = t.className.replace(/\bbg-\S+/g, '') + (type === 'error' ? ' bg-red-700' : ' bg-brand-700');
    t.classList.remove('hidden'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), 3200);
  }
  function confirmBox(text, { requireText = '', yes = 'ยืนยัน' } = {}) {
    return new Promise(resolve => {
      const m = el('confirm-modal'), input = el('confirm-input');
      el('confirm-text').textContent = text; el('confirm-yes').textContent = yes;
      input.value = ''; input.classList.toggle('hidden', !requireText); input.placeholder = requireText ? `พิมพ์ "${requireText}" เพื่อยืนยัน` : '';
      m.classList.remove('hidden'); (requireText ? input : el('confirm-no')).focus();
      const done = v => { m.classList.add('hidden'); el('confirm-yes').onclick = el('confirm-no').onclick = null; resolve(v); };
      el('confirm-yes').onclick = () => { if (requireText && input.value.trim() !== requireText) { input.focus(); return; } done(true); };
      el('confirm-no').onclick = () => done(false);
    });
  }
  const provName = code => provinces.find(p => p.code === code)?.name || code;
  const statusPill = s => ({ approved: '<span class="status-pill bg-brand-50 text-brand-700">ใช้งาน</span>', disabled: '<span class="status-pill bg-red-50 text-red-700">ระงับ</span>', pending: '<span class="status-pill bg-amber-50 text-amber-700">รออนุมัติ</span>', rejected: '<span class="status-pill bg-paper text-ink-soft">ไม่อนุมัติ</span>' }[s] || esc(s));
  const dt = v => v ? new Date(String(v)).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '-';

  /* ======================= init ======================= */
  async function init(h = {}) {
    hooks = h;
    const fc = await Geo.provinces();
    provinces = fc.features.map(f => ({ code: f.properties.pro_code, name: f.properties.pro_th })).sort((a, b) => a.name.localeCompare(b.name, 'th'));
    const opts = '<option value="">เลือกจังหวัด</option>' + provinces.map(p => `<option value="${p.code}">${p.name}</option>`).join('');
    ['reg-province', 'acc-province', 'batches-province', 'compare-province'].forEach(id => { el(id).innerHTML = opts; });
    el('btn-compare').addEventListener('click', loadCompare);
    el('batches-province').addEventListener('change', loadBatches);

    el('btn-login').addEventListener('click', openLogin);
    document.querySelectorAll('[data-login-tab]').forEach(b => b.addEventListener('click', () => loginTab(b.dataset.loginTab)));
    el('btn-show-register').addEventListener('click', () => { setMsg(el('login-status'), ''); showPane('register'); });
    el('btn-hide-register').addEventListener('click', () => showPane('admin'));
    el('form-admin').addEventListener('submit', loginAdmin);
    el('form-super').addEventListener('submit', loginSuper);
    el('form-mini').addEventListener('submit', loginMini);
    el('form-mypass').addEventListener('submit', changeMyPassword);
    el('form-sso').addEventListener('submit', saveSsoMode);
    el('acc-role').addEventListener('change', syncCredFields);
    el('people-status').addEventListener('change', renderPeople);
    let peopleT; el('people-q').addEventListener('input', () => { clearTimeout(peopleT); peopleT = setTimeout(renderPeople, 200); });
    el('btn-people-full').addEventListener('click', () => loadPeople(true));
    el('form-register').addEventListener('submit', register);
    ['admin-phone', 'reg-phone', 'acc-phone'].forEach(id => el(id).addEventListener('input', e => { e.target.value = e.target.value.replace(/[^\d-]/g, ''); }));

    el('btn-user').addEventListener('click', e => { e.stopPropagation(); toggleDrop(el('user-dropdown'), el('btn-user')); });
    el('btn-logout').addEventListener('click', logout);
    el('btn-open-console').addEventListener('click', () => { el('user-dropdown').classList.add('hidden'); openConsole(); });
    document.addEventListener('click', () => { el('user-dropdown').classList.add('hidden'); el('btn-user').setAttribute('aria-expanded', 'false'); });

    document.querySelectorAll('[data-close-modal]').forEach(b => b.addEventListener('click', () => b.closest('.modal').classList.add('hidden')));
    document.querySelectorAll('.modal').forEach(m => m.addEventListener('mousedown', e => { if (e.target === m && m.id !== 'confirm-modal') m.classList.add('hidden'); }));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.modal:not(.hidden)').forEach(m => { if (m.id !== 'confirm-modal') m.classList.add('hidden'); }); });

    document.querySelectorAll('#console-tabs [data-tab]').forEach(b => b.addEventListener('click', () => consoleTab(b.dataset.tab)));
    el('btn-import-save').addEventListener('click', saveImport);
    // ขั้นตอนเหมือนเวอร์ชันก่อน: เลือกไฟล์ → กด "ตรวจสอบไฟล์" → ดูผลตรวจ → กด "บันทึกเข้าฐานข้อมูล" และยืนยัน (ระบบไม่นำเข้าเอง)
    el('import-file').addEventListener('change', () => {
      resetImport(); const f = el('import-file').files?.[0];
      el('btn-import-check').disabled = !f;
      if (f) setMsg(el('import-status'), `เลือกไฟล์ ${f.name} แล้ว กด "ตรวจสอบไฟล์" เพื่ออ่านและตรวจสอบข้อมูล`);
    });
    el('btn-import-check').addEventListener('click', readImportFile);
    ['import-from', 'import-to'].forEach(id => el(id).addEventListener('change', importOptionsChanged));
    document.querySelectorAll('input[name="import-mode"]').forEach(x => x.addEventListener('change', importOptionsChanged));
    el('btn-batch-on').addEventListener('click', () => toggleBatches(true));
    el('btn-batch-off').addEventListener('click', () => toggleBatches(false));
    el('logins-days').addEventListener('change', loadLogins);
    el('logins-result').addEventListener('change', renderLogins);
    document.querySelectorAll('[data-logview]').forEach(b => b.addEventListener('click', () => logView(b.dataset.logview)));
    el('audit-days').addEventListener('change', loadAudit);
    el('audit-group').addEventListener('change', renderAudit);
    let auditT; el('audit-q').addEventListener('input', () => { clearTimeout(auditT); auditT = setTimeout(renderAudit, 200); });
    el('form-apikey').addEventListener('submit', createApiKey);
    document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => copyText(el(b.dataset.copy).value, b)));
    el('requests-filter').addEventListener('change', loadRequests);
    el('form-account').addEventListener('submit', saveAccount);
    el('btn-acc-cancel').addEventListener('click', resetAccountForm);
    el('btn-clear-province').addEventListener('click', clearProvince);
    el('form-settings').addEventListener('submit', saveSettings);
    document.addEventListener('agri-risk:auth-changed', updateUI);
    updateUI();
    ssoAutoLogin();
  }
  /* v3.12 เข้าจากระบบอื่นในเครื่องเดียวกัน: มีตัวตนกลางอยู่แล้ว → เข้า Agri-Risk ให้อัตโนมัติ (เฉพาะผู้มีสิทธิ์ Admin) */
  async function ssoAutoLogin() {
    if (user() || !window.KPP_ID || !KPP_ID.current() || !Api.configured()) return;
    const flag = 'agri-risk-sso-tried', id = KPP_ID.current();
    try { if (sessionStorage.getItem(flag) === String(id.at)) return; sessionStorage.setItem(flag, String(id.at)); } catch { }
    try {
      const r = await Api.post('login_sso', { idToken: id.token, device: deviceLabel() }, false);
      Api.saveSession(r.token, r.user); toast(`เข้าสู่ระบบแล้ว: ${r.user.name} (จากตัวตนกลาง)`);
    } catch { /* ไม่มีสิทธิ์ Admin ใน Agri-Risk หรือเป็น Mini/Super — ใช้ทางเข้าปกติ */ }
  }
  function showPrevLogin(prev) {
    const box = el('sso-prev');
    if (!prev || !window.KPP_ID) { box.classList.add('hidden'); return; }
    box.innerHTML = KPP_ID.prevHtml(prev); box.classList.remove('hidden');
    KPP_ID.bindPrev(box, suspended => { if (suspended) { Api.clearSession(); updateUI(); setTimeout(() => el('console').classList.add('hidden'), 2500); } else box.classList.add('hidden'); });
  }
  function toggleDrop(menu, btn) { const open = menu.classList.toggle('hidden') === false; btn.setAttribute('aria-expanded', String(open)); }

  /* ======================= login ======================= */
  function openLogin() {
    el('login-modal').classList.remove('hidden'); setMsg(el('login-status'), '');
    loginTab('admin');
    if (!Api.configured()) setMsg(el('login-status'), 'ยังไม่ได้เชื่อมต่อฐานข้อมูล (ตั้งค่า API_URL ใน js/config.js)', 'warn');
  }
  function loginTab(tab) {
    document.querySelectorAll('[data-login-tab]').forEach(b => { const on = b.dataset.loginTab === tab; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', String(on)); });
    showPane(tab);
  }
  function showPane(p) {
    document.querySelectorAll('[data-login-pane]').forEach(f => f.classList.toggle('hidden', f.dataset.loginPane !== p));
    setTimeout(() => ({ admin: el('admin-phone'), mini: el('mini-user'), super: el('super-user'), register: el('reg-phone') }[p])?.focus(), 0);
  }
  async function loginAdmin(e) {
    e.preventDefault();
    const phone = Api.normalizePhone(el('admin-phone').value);
    if (!/^0\d{8,9}$/.test(phone)) return setMsg(el('login-status'), 'กรุณากรอกเบอร์โทรศัพท์ 10 หลัก เช่น 0812345678', 'error');
    setMsg(el('login-status'), 'กำลังตรวจสอบ…', 'working');
    try {
      const r = await Api.post('login_admin', { phone, device: deviceLabel() }, false);
      if (r.id && window.KPP_ID) KPP_ID.save(r.id);   // v3.12 ตัวตนกลาง: เปิด GGH / Smart Agri ได้โดยไม่ต้องเข้าใหม่
      Api.saveSession(r.token, r.user); el('form-admin').reset(); afterLogin();
      if (r.id) showPrevLogin(r.id.prevLogin);
      if (r.user.needCredentials) toast('Mini Super Admin: กรุณาให้ Super Admin ตั้งชื่อผู้ใช้และรหัสผ่าน ต่อไปจะเข้าด้วยเบอร์โทรไม่ได้', 'error');
    } catch (err) { setMsg(el('login-status'), err.message, 'error'); }
  }
  async function loginSuper(e) {
    e.preventDefault();
    setMsg(el('login-status'), 'กำลังตรวจสอบ…', 'working');
    try {
      const r = await Api.post('login_super', { username: el('super-user').value.trim(), password: el('super-pass').value, device: deviceLabel() }, false);
      Api.saveSession(r.token, r.user); el('form-super').reset(); afterLogin();
    } catch (err) { setMsg(el('login-status'), err.message, 'error'); }
  }
  async function loginMini(e) {
    e.preventDefault();
    setMsg(el('login-status'), 'กำลังตรวจสอบ…', 'working');
    try {
      const r = await Api.post('login_mini', { username: el('mini-user').value.trim(), password: el('mini-pass').value, device: deviceLabel() }, false);
      Api.saveSession(r.token, r.user); el('form-mini').reset(); afterLogin();
    } catch (err) { setMsg(el('login-status'), err.message, 'error'); }
  }
  async function changeMyPassword(e) {
    e.preventDefault();
    const pw = el('mypass-new').value;
    if (pw.length < 8) return setMsg(el('console-status'), 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัว (ตัวเลขหรือตัวอักษรก็ได้)', 'error');
    if (await run(() => Api.post('account_password', { current: el('mypass-current').value, password: pw }), 'เปลี่ยนรหัสผ่านแล้ว')) el('form-mypass').reset();
  }
  function afterLogin() {
    el('login-modal').classList.add('hidden');
    toast(`เข้าสู่ระบบแล้ว: ${user().name}`);
    openConsole();
  }
  async function register(e) {
    e.preventDefault();
    const body = { phone: Api.normalizePhone(el('reg-phone').value), fullName: el('reg-name').value, position: el('reg-position').value, affiliation: el('reg-affiliation').value, provinceCode: el('reg-province').value };
    if (!/^0\d{8,9}$/.test(body.phone)) return setMsg(el('login-status'), 'เบอร์โทรศัพท์ไม่ถูกต้อง', 'error');
    if (!body.provinceCode) return setMsg(el('login-status'), 'กรุณาเลือกจังหวัด', 'error');
    setMsg(el('login-status'), 'กำลังส่งคำขอ…', 'working');
    try {
      await Api.post('register', body, false);
      el('form-register').reset(); showPane('admin');
      setMsg(el('login-status'), 'ส่งคำขอแล้ว ระบบจะเปิดสิทธิ์เมื่อผู้ดูแลอนุมัติ จากนั้นเข้าสู่ระบบด้วยเบอร์โทรศัพท์นี้', 'success');
    } catch (err) { setMsg(el('login-status'), err.message, 'error'); }
  }
  function logout() { Api.clearSession(); if (window.KPP_ID) KPP_ID.logout(); el('sso-prev').classList.add('hidden'); el('console').classList.add('hidden'); updateUI(); document.dispatchEvent(new CustomEvent('agri-risk:auth-changed')); toast('ออกจากระบบแล้ว (ทุกระบบในเครื่องนี้)'); }

  function updateUI() {
    const u = user();
    el('btn-login').classList.toggle('hidden', !!u);
    el('user-menu').classList.toggle('hidden', !u);
    document.querySelectorAll('.national-only').forEach(n => n.classList.toggle('hidden', !isNational()));
    document.querySelectorAll('.super-only').forEach(n => n.classList.toggle('hidden', !isSuper()));
    document.querySelectorAll('.mini-only').forEach(n => n.classList.toggle('hidden', u?.role !== 'minisuper'));
    syncCredFields();
    if (!u) return;
    el('user-initial').textContent = { superadmin: 'S', minisuper: 'M', admin: 'A' }[u.role] || 'A';
    el('user-label').textContent = u.name;
    el('user-name').textContent = u.name;
    const scope = { superadmin: 'สิทธิ์เต็ม จัดการได้ทั้งระบบ รวมถึง Mini Super Admin', minisuper: 'จัดการได้ทุกจังหวัด (ยกเว้นการจัดการ Mini Super Admin)', admin: `จัดการได้เฉพาะจังหวัด${u.provName}` }[u.role];
    el('user-scope').textContent = `${ROLE_LABEL[u.role]} · ${scope}`;
    el('console-scope').textContent = `${ROLE_LABEL[u.role]} — ${scope}`;
    const s = el('acc-province'); s.disabled = !isNational(); if (!isNational()) s.value = u.prov;
    renderImportScope();
  }

  /* ======================= console ======================= */
  function openConsole(tab = 'import') {
    if (!user()) return openLogin();
    updateUI(); el('console').classList.remove('hidden'); consoleTab(tab); refreshBadge();
    if (isNational() && !el('batches-province').value && hooks.currentProvince?.()) el('batches-province').value = hooks.currentProvince();
  }
  function consoleTab(tab) {
    document.querySelectorAll('#console-tabs [data-tab]').forEach(b => b.classList.toggle('is-active', b.dataset.tab === tab));
    document.querySelectorAll('#console [data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== tab));
    setMsg(el('console-status'), '');
    if (tab === 'compare' && isNational() && !el('compare-province').value && hooks.currentProvince?.()) el('compare-province').value = hooks.currentProvince();
    ({ import: () => { if (isNational()) loadGsSync(); }, batches: loadBatches, requests: loadRequests, accounts: loadAccounts, people: () => loadPeople(false), logs: () => logView(logViewCur), settings: loadSettings }[tab])?.();
  }
  /* ======================= v3.19 ดึงข้อมูลจาก Google Sheet อัตโนมัติ (Super Admin / Mini Super Admin) ======================= */
  let gsBound = false, gsBusy = false;
  const gsDT = v => v ? `${Geo.thaiDate(String(v).slice(0, 10))} ${String(v).slice(11, 16)} น.` : '-';
  const gsYearBE = y => y ? Number(y) + 543 : '';
  function bindGsSync() {
    if (gsBound) return; gsBound = true;
    el('btn-gs-test').addEventListener('click', gsTest);
    el('btn-gs-save').addEventListener('click', async () => {
      const url = el('gs-url').value.trim(); if (!url) return setMsg(el('gs-test'), 'กรุณาใส่ลิงก์', 'warn');
      setMsg(el('gs-test'), 'กำลังตรวจลิงก์และบันทึก…', 'working');
      try { const r = await Api.post('gs_sync_save', { url }); renderGsSync(r.status); setMsg(el('gs-test'), 'บันทึกลิงก์แล้ว — ระบบจะตรวจทุกชีตในรอบถัดไป หรือกด “ตรวจสอบและดึงเดี๋ยวนี้”', 'success'); }
      catch (err) { setMsg(el('gs-test'), err.message, 'error'); }
    });
    el('gs-enabled').addEventListener('change', async e => {
      try { const r = await Api.post('gs_sync_save', { enabled: e.target.checked }); renderGsSync(r.status); toast(e.target.checked ? 'เปิดการดึงอัตโนมัติแล้ว' : 'ปิดการดึงอัตโนมัติแล้ว'); }
      catch (err) { e.target.checked = !e.target.checked; toast(err.message, 'error'); }
    });
    el('btn-gs-run').addEventListener('click', () => gsRun({}));
    el('btn-gs-full').addEventListener('click', () => gsRun({ force: true }));
    el('btn-gs-apply').addEventListener('click', async () => {
      const n = Number(el('btn-gs-apply').dataset.n || 0);
      if (!await confirmBox(`ปรับข้อมูล ${fmt(n)} จุดให้ตรงกับค่าใน Google Sheet ต้นทาง (เวลา ชนิดพืช ประเภทพื้นที่ หรือพิกัด)? ระบบคง hsID เดิมและบันทึกในประวัติการใช้งาน`, { yes: 'ปรับตามต้นทาง' })) return;
      gsRun({ apply: true });
    });
  }
  async function loadGsSync() {
    bindGsSync();
    try { const r = await Api.post('gs_sync_status', {}); renderGsSync(r.status); }
    catch (err) { el('gs-status').innerHTML = `<p class="text-red-700">โหลดสถานะไม่สำเร็จ: ${esc(err.message)}</p>`; }
  }
  async function gsTest() {
    const url = el('gs-url').value.trim(); if (!url) return setMsg(el('gs-test'), 'กรุณาใส่ลิงก์', 'warn');
    setMsg(el('gs-test'), 'กำลังทดสอบการเชื่อมต่อ…', 'working');
    try {
      const r = await Api.post('gs_sync_test', { url });
      el('gs-test').className = 'mt-2 text-sm';
      el('gs-test').innerHTML = `<p class="${r.valid ? 'text-brand-700' : 'text-amber-700'} font-semibold">${r.valid ? '✓ เชื่อมต่อได้' : '⚠ เชื่อมต่อได้ แต่ยังไม่มีชีตรายปีที่ใช้ได้'} — ${esc(r.title)}</p>
        <ul class="mt-1 list-disc pl-5 text-ink-soft">${r.sheets.map(x => `<li>${esc(x.name)} · ปี ${gsYearBE(x.year)} · ${fmt(x.rows)} แถว${x.problem ? ` <span class="text-red-700">(${esc(x.problem)})</span>` : x.rows ? '' : ' (ยังไม่มีข้อมูล)'}</li>`).join('')}</ul>`;
    } catch (err) { setMsg(el('gs-test'), err.message, 'error'); }
  }
  async function gsRun(opts) {
    if (gsBusy) return; gsBusy = true;
    ['btn-gs-run', 'btn-gs-full', 'btn-gs-apply'].forEach(id => { el(id).disabled = true; });
    setMsg(el('gs-run-status'), opts.apply ? 'กำลังปรับตามต้นทาง…' : opts.force ? 'กำลังอ่านทุกชีตและตรวจกับฐานข้อมูล (อาจใช้เวลา 1–3 นาที)…' : 'กำลังตรวจ Google Sheet…', 'working');
    try {
      const r = await Api.post('gs_sync_run', opts);
      renderGsSync(r.status);
      setMsg(el('gs-run-status'), r.run.message, r.run.status === 'error' ? 'error' : r.run.status === 'partial' || r.run.status === 'busy' ? 'warn' : 'success');
      if (r.run.added || r.run.applied) hooks.onDataChanged?.();
    } catch (err) { setMsg(el('gs-run-status'), err.message, 'error'); }
    finally { gsBusy = false; ['btn-gs-run', 'btn-gs-full', 'btn-gs-apply'].forEach(id => { el(id).disabled = false; }); }
  }
  function renderGsSync(s) {
    if (!s) return;
    if (document.activeElement !== el('gs-url')) el('gs-url').value = s.url || '';
    el('gs-enabled').checked = !!s.enabled;
    const last = s.last || {}, lt = s.latest;
    const tone = { ok: 'text-brand-700', nochange: 'text-brand-700', error: 'text-red-700', partial: 'text-amber-700', busy: 'text-amber-700' }[last.status] || 'text-ink-soft';
    const trig = s.triggers === null ? '<span class="text-amber-700">⚠ ยังไม่ได้อนุญาตตัวตั้งเวลา — Super Admin เปิด Apps Script แล้วรันฟังก์ชัน <code>installGsSyncTriggers</code> หนึ่งครั้ง (กด “อนุญาต”)</span>'
      : s.triggers >= s.hours.length ? `<span class="text-brand-700">✓ ตั้งเวลาอัตโนมัติ ${s.triggers} รอบ/วัน</span>`
      : `<span class="text-amber-700">⚠ ตัวตั้งเวลาไม่ครบ (${s.triggers}/${s.hours.length}) — รัน <code>installGsSyncTriggers</code> ใน Apps Script</span>`;
    const pend = s.pending && s.pending.total ? s.pending : null;
    el('gs-status').innerHTML = `
      <p class="text-base font-bold ${lt ? 'text-brand-900' : 'text-ink-soft'}">${lt && lt.maxDate ? `ข้อมูลล่าสุดถึงวันที่ ${Geo.thaiDate(lt.maxDate)} <span class="font-semibold text-ink-soft">· ชีต ${esc(lt.sheet)} (ปี ${gsYearBE(lt.year)})</span>` : 'ยังไม่เคยดึงข้อมูลจาก Google Sheet'}</p>
      <p>ตรวจล่าสุด: <b>${gsDT(s.checkedAt)}</b>${last.message ? ` — <span class="${tone}">${esc(last.message)}</span>` : ''}${s.lastImportAt ? ` · นำเข้าล่าสุด ${gsDT(s.lastImportAt)}` : ''}</p>
      <p class="text-xs">${s.enabled ? trig : '<span class="text-amber-700">ปิดการดึงอัตโนมัติอยู่ (ตรวจด้วยปุ่มได้)</span>'}${s.running ? ' · <span class="text-amber-700">กำลังนำเข้าต่อในรอบต่อเนื่อง</span>' : ''}</p>
      ${last.unresolved ? `<p class="text-xs text-ink-soft">จุดที่ยังไม่ทราบตำบล ${fmt(last.unresolved)} จุด (ชื่อตำบลไม่มีในทะเบียนขอบเขต — แสดงบนแผนที่ตามพิกัด)</p>` : ''}
      ${last.unknownProvinces && last.unknownProvinces.length ? `<p class="text-xs text-amber-700">ชื่อจังหวัดที่ไม่รู้จัก (ข้าม): ${last.unknownProvinces.map(esc).join(', ')}</p>` : ''}
      ${s.sheets && s.sheets.length ? `<div class="flex flex-wrap gap-1.5 pt-1">${s.sheets.map(x => `<span class="status-pill ${x.error ? 'bg-red-50 text-red-700' : x.rows ? 'bg-brand-50 text-brand-700' : 'bg-paper text-ink-soft'}" title="${esc(x.error || '')}">${esc(x.name)} · ${fmt(x.rows)} แถว${x.maxDate ? ' · ถึง ' + Geo.thaiDate(x.maxDate) : ''}</span>`).join('')}</div>` : ''}
      ${pend ? `<div class="mt-1 rounded-lg bg-amber-50 p-2 text-amber-900">ต้นทางแก้ไขค่าของจุดที่มีอยู่แล้ว <b>${fmt(pend.total)} จุด</b> (${Object.entries(pend.byProv).map(([p, n]) => `${esc(provName(p))} ${fmt(n)}`).join(' · ')}) — ระบบยังใช้ค่าเดิม กด “ปรับตามต้นทาง” หากต้องการใช้ค่าใหม่</div>` : ''}`;
    const ap = el('btn-gs-apply'); ap.classList.toggle('hidden', !pend); ap.dataset.n = pend ? pend.total : 0; ap.textContent = pend ? `ปรับตามต้นทาง (${fmt(pend.total)} จุด)` : 'ปรับตามต้นทาง';
    const H = s.history || [], ST = { ok: 'สำเร็จ', nochange: 'ไม่มีข้อมูลใหม่', error: 'ผิดพลาด', partial: 'ทำต่อ', busy: 'รอคิว' }, MD = { quick: 'ตรวจเร็ว', full: 'ทั้งชีต', apply: 'ปรับตามต้นทาง' };
    el('gs-history').innerHTML = H.length ? `<table class="w-full text-left text-xs"><thead><tr class="text-ink-mute"><th class="py-1 pr-2">เวลา</th><th class="pr-2">แบบ</th><th class="pr-2">ผล</th><th class="pr-2 text-right">ใหม่</th><th class="pr-2 text-right">ค่าเปลี่ยน</th><th>รายละเอียด / ผู้สั่ง</th></tr></thead><tbody>${H.map(h => `<tr class="border-t border-line"><td class="py-1 pr-2 whitespace-nowrap">${gsDT(h.at)}</td><td class="pr-2">${MD[h.mode] || esc(h.mode)}</td><td class="pr-2 ${h.status === 'error' ? 'text-red-700' : ''}">${ST[h.status] || esc(h.status)}</td><td class="pr-2 text-right tabular-nums">${fmt(h.added)}</td><td class="pr-2 text-right tabular-nums">${fmt(h.changed || h.applied)}</td><td>${esc(h.message)} <span class="text-ink-mute">· ${esc(h.by || '')}</span></td></tr>`).join('')}</tbody></table>` : '<p class="text-ink-soft">ยังไม่มีประวัติ</p>';
  }

  /* v3.11 บันทึกการใช้งาน: การเข้าสู่ระบบ (LoginAttempts) | การดำเนินการ (AuditLog) */
  let logViewCur = 'logins';
  function logView(v) {
    logViewCur = v;
    document.querySelectorAll('[data-logview]').forEach(b => { b.classList.toggle('is-active', b.dataset.logview === v); b.setAttribute('aria-selected', String(b.dataset.logview === v)); });
    document.querySelectorAll('[data-logpane]').forEach(p => p.classList.toggle('hidden', p.dataset.logpane !== v));
    (v === 'audit' ? loadAudit : loadLogins)();
  }
  async function refreshBadge() {
    try { const r = await Api.post('requests_list', { status: 'pending' }); const b = el('badge-requests'); b.textContent = r.requests.length; b.classList.toggle('hidden', !r.requests.length); } catch { }
  }
  async function run(fn, okText) {
    const loader = okText === undefined;   // โหลดรายการ: ไม่ทับข้อความผลการดำเนินการ
    if (!loader) setMsg(el('console-status'), 'กำลังดำเนินการ…', 'working');
    try { const r = await fn(); if (!loader) setMsg(el('console-status'), okText, 'success'); return r; }
    catch (err) { setMsg(el('console-status'), err.message, 'error'); if (!user()) el('console').classList.add('hidden'); return null; }
  }
  const empty = text => `<p class="rounded-xl bg-paper px-4 py-6 text-center text-sm text-ink-soft">${text}</p>`;

  /* ---------- requests ---------- */
  async function loadRequests() {
    const box = el('requests-list'); box.innerHTML = '<span class="spinner"></span>';
    const r = await run(() => Api.post('requests_list', { status: el('requests-filter').value }));
    if (!r) { box.innerHTML = ''; return; }
    box.innerHTML = r.requests.length ? r.requests.map(q => `<div class="list-row">
        <div class="min-w-[12rem] flex-1"><p class="font-semibold">${esc(q.fullName)} ${statusPill(q.status)}</p>
        <p class="text-ink-soft">${esc(q.phone)} · ${esc(q.position || '-')} · ${esc(q.affiliation || '-')}</p>
        <p class="text-xs text-ink-mute">จังหวัด${esc(q.provinceName)} · ยื่นเมื่อ ${dt(q.createdAt)}${q.decidedBy ? ` · พิจารณาโดย ${esc(q.decidedBy)}` : ''}</p></div>
        ${q.status === 'pending' ? `<div class="flex gap-2"><button class="btn-primary btn-sm" data-decide="approve" data-id="${esc(q.requestId)}">อนุมัติ</button><button class="btn-ghost btn-sm" data-decide="reject" data-id="${esc(q.requestId)}">ไม่อนุมัติ</button></div>` : ''}
      </div>`).join('') : empty('ไม่มีคำขอในสถานะนี้');
    box.querySelectorAll('[data-decide]').forEach(b => b.addEventListener('click', async () => {
      const approve = b.dataset.decide === 'approve';
      if (!await confirmBox(approve ? 'อนุมัติคำขอนี้? ผู้ขอจะเข้าสู่ระบบด้วยเบอร์โทรศัพท์ได้ทันที' : 'ไม่อนุมัติคำขอนี้?', { yes: approve ? 'อนุมัติ' : 'ไม่อนุมัติ' })) return;
      if (await run(() => Api.post('request_decide', { requestId: b.dataset.id, decision: b.dataset.decide }), approve ? 'อนุมัติแล้ว' : 'บันทึกผลไม่อนุมัติแล้ว')) { loadRequests(); refreshBadge(); }
    }));
  }

  /* ---------- accounts ---------- */
  let accounts = [];
  async function loadAccounts() {
    const box = el('accounts-list'); box.innerHTML = '<span class="spinner"></span>';
    const r = await run(() => Api.post('accounts_list'));
    if (!r) { box.innerHTML = ''; return; }
    accounts = r.accounts.sort((a, b) => (a.role === 'minisuper' ? 0 : 1) - (b.role === 'minisuper' ? 0 : 1) || String(a.provinceName).localeCompare(String(b.provinceName), 'th') || String(a.accountId).localeCompare(String(b.accountId)));
    box.innerHTML = accounts.length ? `<div class="overflow-x-auto"><table class="data-table"><thead><tr><th>ชื่อ</th><th>บทบาท</th><th>เบอร์โทร</th><th>จังหวัด</th><th>สถานะ</th><th>เข้าใช้ล่าสุด</th><th></th></tr></thead><tbody>${accounts.map(a => `<tr>
      <td><p class="font-semibold">${esc(a.fullName)}</p><p class="text-xs text-ink-soft">${esc(a.position || '')} ${esc(a.affiliation || '')}</p></td>
      <td>${a.role === 'minisuper' ? `<span class="status-pill bg-indigo-50 text-indigo-700">Mini Super Admin</span><p class="mt-1 text-xs ${a.hasPassword ? 'text-ink-soft' : 'text-amber-700'}">${a.hasPassword ? 'ชื่อผู้ใช้: ' + esc(a.username) : 'ยังไม่ตั้งชื่อผู้ใช้/รหัสผ่าน'}</p>` : '<span class="status-pill bg-paper text-ink-soft">Admin</span>'}</td>
      <td class="tabular-nums">${esc(a.phone)}</td><td>${esc(a.provinceName)}</td><td>${statusPill(a.status)}</td><td class="text-xs">${dt(a.lastLoginAt)}</td>
      <td class="whitespace-nowrap text-right">${a.accountId === user().sub ? '<span class="text-xs text-ink-mute">บัญชีของท่าน</span>' : (a.role === 'minisuper' && !isSuper()) ? '<span class="text-xs text-ink-mute">จัดการได้เฉพาะ Super Admin</span>' : `
        <button class="btn-ghost btn-sm" data-acc-edit="${esc(a.accountId)}">แก้ไข</button>
        <button class="btn-ghost btn-sm" data-acc-status="${esc(a.accountId)}" data-to="${a.status === 'approved' ? 'disabled' : 'approved'}">${a.status === 'approved' ? 'ระงับ' : 'เปิดใช้'}</button>
        <button class="btn-ghost btn-sm text-red-700" data-acc-del="${esc(a.accountId)}">ลบ</button>`}</td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มีผู้ดูแลในขอบเขตของท่าน');
    box.querySelectorAll('[data-acc-edit]').forEach(b => b.addEventListener('click', () => editAccount(b.dataset.accEdit)));
    box.querySelectorAll('[data-acc-status]').forEach(b => b.addEventListener('click', async () => {
      if (await run(() => Api.post('account_status', { accountId: b.dataset.accStatus, status: b.dataset.to }), 'บันทึกสถานะแล้ว')) loadAccounts();
    }));
    box.querySelectorAll('[data-acc-del]').forEach(b => b.addEventListener('click', async () => {
      const a = accounts.find(x => x.accountId === b.dataset.accDel);
      if (!await confirmBox(`ลบสิทธิ์ของ ${a.fullName} (${a.phone})?`, { yes: 'ลบสิทธิ์' })) return;
      if (await run(() => Api.post('account_delete', { accountId: a.accountId }), 'ลบสิทธิ์แล้ว')) loadAccounts();
    }));
  }
  function editAccount(id) {
    const a = accounts.find(x => x.accountId === id); if (!a) return;
    el('acc-id').value = a.accountId; el('acc-phone').value = a.phone; el('acc-name').value = a.fullName; el('acc-position').value = a.position || '';
    el('acc-affiliation').value = a.affiliation || ''; el('acc-province').value = a.provinceCode; el('acc-role').value = a.role === 'minisuper' ? 'minisuper' : 'admin';
    el('acc-username').value = a.username || ''; el('acc-password').value = ''; el('acc-password').placeholder = a.hasPassword ? 'เว้นว่าง = คงรหัสเดิม' : 'ตั้งรหัสผ่านเริ่มต้น'; syncCredFields();
    el('btn-acc-save').textContent = 'บันทึกการแก้ไข'; el('btn-acc-cancel').classList.remove('hidden'); el('acc-phone').focus();
  }
  function resetAccountForm() {
    el('form-account').reset(); el('acc-id').value = ''; el('btn-acc-save').textContent = 'เพิ่มผู้ดูแล'; el('btn-acc-cancel').classList.add('hidden'); el('acc-password').placeholder = ''; syncCredFields();
    if (!isNational()) el('acc-province').value = user().prov;
  }
  async function saveAccount(e) {
    e.preventDefault();
    const body = { accountId: el('acc-id').value, phone: Api.normalizePhone(el('acc-phone').value), fullName: el('acc-name').value, position: el('acc-position').value, affiliation: el('acc-affiliation').value, provinceCode: isNational() ? el('acc-province').value : user().prov, role: isSuper() ? el('acc-role').value : 'admin' };
    if (!/^0\d{8,9}$/.test(body.phone)) return setMsg(el('console-status'), 'เบอร์โทรศัพท์ไม่ถูกต้อง', 'error');
    if (!body.provinceCode) return setMsg(el('console-status'), 'กรุณาเลือกจังหวัด', 'error');
    if (body.role === 'minisuper') { body.username = el('acc-username').value.trim(); body.password = el('acc-password').value; }
    if (await run(() => Api.post('account_save', body), body.accountId ? 'บันทึกการแก้ไขแล้ว' : `เพิ่ม ${ROLE_LABEL[body.role]} แล้ว`)) { resetAccountForm(); loadAccounts(); }
  }

  /** v3.12 ช่องชื่อผู้ใช้/รหัสผ่าน แสดงเมื่อ Super Admin เลือกบทบาท Mini Super Admin */
  function syncCredFields() { el('acc-cred').classList.toggle('hidden', !(isSuper() && el('acc-role').value === 'minisuper')); }

  /* ---------- v3.12 ตัวตนกลาง (SSO) ---------- */
  let people = null;
  async function loadPeople(full) {
    if (full && !await confirmBox('แสดงเบอร์โทรเต็มของทุกคนในรายการ? การดูเบอร์เต็มจะถูกบันทึกในบันทึกการใช้งาน', { yes: 'แสดงเบอร์เต็ม' })) return;
    const box = el('people-list'); box.innerHTML = '<span class="spinner"></span>';
    const r = await run(() => Api.post('id_people_list', { full: !!full }));
    if (!r) { box.innerHTML = ''; return; }
    people = r; el('sso-mode').value = r.mode || 'optional'; renderPeople();
  }
  function renderPeople() {
    if (!people) return;
    const q = el('people-q').value.trim().toLowerCase(), st = el('people-status').value, all = people.people;
    const rows = all.filter(p => (!st || p.status === st) && (!q || `${p.fullName} ${p.phone} ${p.affiliation} ${p.districtName} ${p.provinceName}`.toLowerCase().includes(q)))
      .sort((a, b) => String(b.lastLoginAt || b.createdAt).localeCompare(String(a.lastLoginAt || a.createdAt)));
    const count = s => all.filter(p => p.systems.includes(s)).length;
    el('people-summary').innerHTML = [[fmt(all.length), 'ตัวตนทั้งหมด'], [fmt(count('GGH')), 'ใช้ Green Gain Hub'], [fmt(count('SAM')), 'ใช้ Smart Agri'], [fmt(all.filter(p => p.status === 'suspended').length), 'ถูกระงับ']]
      .map(([v, l]) => `<div class="rounded-lg bg-paper p-2.5"><div class="text-lg font-bold">${v}</div><div class="text-xs text-ink-soft">${l}</div></div>`).join('');
    el('people-list').innerHTML = rows.length ? `<div class="overflow-x-auto"><table class="data-table"><thead><tr><th>ชื่อ</th><th>เบอร์โทร</th><th>จังหวัด / อำเภอ</th><th>ระบบที่ใช้</th><th>สถานะ</th><th>เข้าใช้ล่าสุด</th><th></th></tr></thead><tbody>${rows.map(p => `<tr>
      <td><p class="font-semibold">${esc(p.fullName)}</p><p class="text-xs text-ink-soft">${esc([p.position, p.affiliation].filter(Boolean).join(' · ') || '-')}</p></td>
      <td class="tabular-nums">${esc(p.phone)}</td><td>${esc(p.provinceName || '-')}${p.districtName ? ` / ${esc(p.districtName)}` : ''}</td>
      <td class="text-xs">${p.systems.map(s => esc(SYS_LABEL[s] || s)).join(', ') || '-'}</td>
      <td>${p.status === 'active' ? '<span class="status-pill bg-brand-50 text-brand-700">ใช้งาน</span>' : `<span class="status-pill bg-red-50 text-red-700">ระงับ</span>${p.statusNote ? `<p class="mt-1 max-w-[14rem] text-xs text-ink-soft">${esc(p.statusNote)}</p>` : ''}`}</td>
      <td class="whitespace-nowrap text-xs">${dt(p.lastLoginAt)}${p.lastSystem ? `<br><span class="text-ink-mute">${esc(SYS_LABEL[p.lastSystem] || p.lastSystem)}</span>` : ''}</td>
      <td class="text-right"><button type="button" class="btn-ghost btn-sm whitespace-nowrap ${p.status === 'active' ? 'text-red-700' : ''}" data-person="${esc(p.personId)}" data-to="${p.status === 'active' ? 'suspended' : 'active'}">${p.status === 'active' ? 'ระงับทุกระบบ' : 'เปิดใช้'}</button></td></tr>`).join('')}</tbody></table></div>` : empty('ไม่พบรายการ');
    el('people-list').querySelectorAll('[data-person]').forEach(b => b.addEventListener('click', async () => {
      const p = people.people.find(x => x.personId === b.dataset.person), suspend = b.dataset.to === 'suspended';
      if (!await confirmBox(suspend ? `ระงับ ${p.fullName}? จะออกจาก Agri-Risk, Green Gain Hub และ Smart Agri ทันที` : `เปิดใช้ ${p.fullName} อีกครั้ง?`, { yes: suspend ? 'ระงับ' : 'เปิดใช้' })) return;
      if (await run(() => Api.post('id_person_status', { personId: p.personId, status: b.dataset.to }), suspend ? 'ระงับแล้ว' : 'เปิดใช้แล้ว')) loadPeople(false);
    }));
  }
  async function saveSsoMode(e) {
    e.preventDefault();
    const mode = el('sso-mode').value;
    const warn = { off: 'ปิดตัวตนกลางชั่วคราว? ทุกระบบกลับไปใช้ทางเข้าเดิม', required: 'บังคับใช้ตัวตนกลาง? ระบบที่เชื่อมแล้วจะปิดทางเข้าเดิม (ยกเว้น Mini/Super Admin)', optional: 'เปิดใช้ตัวตนกลางแบบมีทางเข้าเดิมสำรอง?' }[mode];
    if (!await confirmBox(warn, { yes: 'บันทึก' })) return;
    await run(() => Api.post('sso_mode_save', { mode }), 'บันทึกการตั้งค่าตัวตนกลางแล้ว');
  }

  /* ---------- batches ---------- */
  let lastBatches = [];
  async function loadBatches() {
    const box = el('batches-list'); box.innerHTML = '<span class="spinner"></span>';
    const bp = el('batches-province');
    if (isNational() && bp.options[0]?.value === '') bp.options[0].textContent = 'ทุกจังหวัด';
    el('btn-clear-province').textContent = isNational() ? (bp.value ? `ล้างข้อมูล HS จังหวัด${provName(bp.value)}` : 'ล้างข้อมูล HS ทั้งจังหวัด') : `ล้างข้อมูล HS ทั้งจังหวัด${user().provName}`;
    el('btn-clear-province').disabled = isNational() && !bp.value;
    const r = await run(() => Api.post('hs_batches', isNational() && bp.value ? { provinceCode: bp.value } : {}));
    if (!r) { box.innerHTML = ''; return; }
    lastBatches = r.batches;
    const nOn = r.batches.filter(b => b.active).length;
    box.innerHTML = r.batches.length ? `<p class="mb-2 text-xs text-ink-soft">ทั้งหมด ${r.batches.length} ชุด · เปิดใช้งาน ${nOn} ชุด · ปิด ${r.batches.length - nOn} ชุด — “จุดในฐานข้อมูล” คือจำนวนจุดที่อยู่ในชุดนั้นจริงตอนนี้ (จุดที่ถูกปรับปรุงด้วยไฟล์ใหม่แบบ upsert จะย้ายไปอยู่กับชุดใหม่)</p>
      <div class="overflow-x-auto"><table class="data-table"><thead><tr><th><input type="checkbox" id="batch-all" aria-label="เลือกทั้งหมด"/></th><th>สถานะ</th><th>ไฟล์</th><th>จังหวัด</th><th class="num">นำเข้า</th><th class="num">จุดในฐานข้อมูล</th><th>ช่วงวันที่</th><th>ผู้นำเข้า</th><th></th></tr></thead><tbody>${r.batches.map(b => `<tr class="${b.active ? '' : 'opacity-60'}">
      <td><input type="checkbox" data-batch-pick="${esc(b.batchId)}" aria-label="เลือกชุดข้อมูล"/></td>
      <td><button type="button" class="status-pill ${b.active ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600'}" data-batch-toggle="${esc(b.batchId)}" data-on="${b.active ? 1 : 0}" title="คลิกเพื่อ${b.active ? 'ปิด' : 'เปิด'}การใช้งาน">${b.active ? 'เปิดใช้งาน' : 'ปิดอยู่'}</button></td>
      <td><p class="font-semibold">${esc(b.fileName || b.batchId)}</p><p class="text-xs text-ink-mute">${dt(b.importedAt)} · ${SRC_LABEL[String(b.source || 'AGENCY').toUpperCase()] || 'ต้นสังกัด'}${b.note ? ` · ${esc(b.note)}` : ''}</p></td><td>${esc(provName(String(b.provinceCode)))}</td>
      <td class="num">${fmt(b.accepted)}</td><td class="num"><b>${fmt(b.rows)}</b></td><td class="text-xs">${Geo.thaiDate(b.firstDate)} – ${Geo.thaiDate(b.lastDate)}</td><td class="text-xs">${esc(b.importedBy)}</td>
      <td class="text-right"><button class="btn-ghost btn-sm whitespace-nowrap text-red-700" data-batch-del="${esc(b.batchId)}" data-n="${b.rows}">ลบชุดนี้</button></td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มีชุดข้อมูลที่นำเข้า');
    const picks = () => [...box.querySelectorAll('[data-batch-pick]:checked')].map(x => x.dataset.batchPick);
    const sync = () => { const n = picks().length; el('btn-batch-on').disabled = !n; el('btn-batch-off').disabled = !n; el('btn-batch-on').textContent = n ? `เปิดใช้งานที่เลือก (${n})` : 'เปิดใช้งานที่เลือก'; el('btn-batch-off').textContent = n ? `ปิดใช้งานที่เลือก (${n})` : 'ปิดใช้งานที่เลือก'; };
    box.querySelector('#batch-all')?.addEventListener('change', e => { box.querySelectorAll('[data-batch-pick]').forEach(x => { x.checked = e.target.checked; }); sync(); });
    box.querySelectorAll('[data-batch-pick]').forEach(x => x.addEventListener('change', sync));
    sync();
    box.querySelectorAll('[data-batch-toggle]').forEach(b => b.addEventListener('click', () => setBatchesActive([b.dataset.batchToggle], b.dataset.on !== '1')));
    box.querySelectorAll('[data-batch-del]').forEach(b => b.addEventListener('click', async () => {
      if (!await confirmBox(`ลบชุดข้อมูลนี้ (${fmt(b.dataset.n)} จุด) ออกจากฐานข้อมูล? การลบไม่สามารถย้อนกลับได้ (หากต้องการเพียงไม่ใช้ข้อมูลชุดนี้ ให้ “ปิดใช้งาน” แทน)`, { yes: 'ลบชุดข้อมูล' })) return;
      const res = await run(() => Api.post('hs_delete_batch', { batchId: b.dataset.batchDel }), 'ลบชุดข้อมูลแล้ว');
      if (res) { loadBatches(); hooks.onDataChanged?.(); }
    }));
  }
  function toggleBatches(active) {
    const ids = [...el('batches-list').querySelectorAll('[data-batch-pick]:checked')].map(x => x.dataset.batchPick);
    if (ids.length) setBatchesActive(ids, active);
  }
  async function setBatchesActive(ids, active) {
    // v3.9.1: แจ้งผลกระทบก่อนปิดชุดข้อมูล — จังหวัด ช่วงวันที่ และจำนวนจุดที่จะหายจากแผนที่/การประเมิน
    const sel = lastBatches.filter(b => ids.includes(String(b.batchId)));
    const nRows = sel.reduce((a, b) => a + (Number(b.rows) || 0), 0);
    const impact = sel.length ? ` (${[...new Set(sel.map(b => provName(String(b.provinceCode))))].join(', ')} · ${fmt(nRows)} จุด · ${Geo.thaiDate(sel.map(b => b.firstDate).filter(Boolean).sort()[0] || '')} – ${Geo.thaiDate(sel.map(b => b.lastDate).filter(Boolean).sort().pop() || '')})` : '';
    if (!await confirmBox(`${active ? 'เปิด' : 'ปิด'}การใช้งาน ${ids.length} ชุดข้อมูล${impact}? ${active ? 'จุดความร้อนของชุดนี้จะกลับมาแสดงผลและใช้ประเมินความเสี่ยง' : 'จุดความร้อนของชุดนี้จะไม่ถูกแสดงผล ไม่นับในตารางเปรียบเทียบ และไม่ใช้ประเมินความเสี่ยง — ช่วงวันที่ข้างต้นอาจกลายเป็น “ไม่มีข้อมูล” (ข้อมูลยังเก็บไว้ เปิดกลับได้ทุกเมื่อ)'}`, { yes: active ? 'เปิดใช้งาน' : 'ปิดใช้งาน' })) return;
    const r = await run(() => Api.post('hs_batch_active', { batchIds: ids, active }), `${active ? 'เปิด' : 'ปิด'}การใช้งาน ${ids.length} ชุดข้อมูลแล้ว`);
    if (r) { loadBatches(); hooks.onDataChanged?.(); Api.post('risk_warm', {}).catch(() => { }); }
  }
  async function clearProvince() {
    const code = isNational() ? el('batches-province').value : user().prov;
    if (!code) return setMsg(el('console-status'), 'Super Admin: เลือกจังหวัดจากรายการก่อนล้างข้อมูล', 'warn');
    const name = provName(code);
    if (!await confirmBox(`ลบจุดความร้อนทั้งหมดของจังหวัด${name} และประวัติชุดข้อมูล การลบไม่สามารถย้อนกลับได้`, { requireText: name, yes: 'ล้างข้อมูล' })) return;
    const r = await run(() => Api.post('hs_clear', { provinceCode: code }), '');
    if (r) { setMsg(el('console-status'), `ลบแล้ว ${fmt(r.removed)} จุด`, 'success'); loadBatches(); hooks.onDataChanged?.(); }
  }

  /* ---------- audit / settings ---------- */
  const AUDIT_LABEL = { login: 'เข้าสู่ระบบ', register: 'ยื่นคำขอ', request_approve: 'อนุมัติคำขอ', request_reject: 'ไม่อนุมัติคำขอ', account_create: 'เพิ่มผู้ดูแล', account_update: 'แก้ไขผู้ดูแล', account_disabled: 'ระงับสิทธิ์', account_approved: 'เปิดสิทธิ์', account_delete: 'ลบสิทธิ์', hs_import: 'นำเข้า HS', hs_delete_batch: 'ลบชุดข้อมูล', hs_clear: 'ล้างข้อมูล HS', hs_batch_on: 'เปิดใช้งานชุดข้อมูล', hs_batch_off: 'ปิดใช้งานชุดข้อมูล', settings_save: 'ตั้งค่าระบบ', setup: 'ติดตั้งระบบ',
    team_create: 'เพิ่มรายชื่อทีม', team_update: 'แก้ไขรายชื่อทีม', team_delete: 'ลบรายชื่อทีม', api_key_create: 'ออก API key', api_key_revoke: 'ยกเลิก API key',
    id_register: 'ลงทะเบียนตัวตนกลาง', id_not_me: 'เจ้าของแจ้ง "ไม่ใช่ฉัน"', id_suspend: 'ระงับตัวตนกลาง', id_activate: 'เปิดใช้ตัวตนกลาง', id_people_view_full: 'ดูเบอร์เต็ม (ตัวตนกลาง)', account_password: 'เปลี่ยนรหัสผ่าน Mini', hs_sync: 'ดึงจาก Google Sheet', hs_sync_error: 'ดึงจาก Google Sheet ไม่สำเร็จ', hs_sync_setup: 'ตั้งค่าดึง Google Sheet' };
  const auditGroup = a => /^hs_/.test(a) ? 'hs' : /^(account_|request_|register|id_)/.test(a) ? 'account' : /^(settings|api_key|setup)/.test(a) ? 'settings' : /^team_/.test(a) ? 'team' : 'other';
  let audit = null;
  async function loadAudit() {
    const box = el('audit-list'); box.innerHTML = '<span class="spinner"></span>';
    const r = await run(() => Api.post('audit_list', { limit: 2000, days: Number(el('audit-days').value), excludeLogin: true }));
    if (!r) { box.innerHTML = ''; return; }
    audit = r; renderAudit();
  }
  function renderAudit() {
    if (!audit) return;
    const g = el('audit-group').value, q = el('audit-q').value.trim().toLowerCase();
    const rows = audit.logs.filter(l => (!g || auditGroup(l.action) === g) && (!q || `${l.actor} ${l.detail} ${AUDIT_LABEL[l.action] || l.action}`.toLowerCase().includes(q)));
    el('audit-summary').textContent = `${fmt(rows.length)} รายการ${rows.length !== audit.logs.length ? ` จาก ${fmt(audit.logs.length)}` : ''} ${audit.days ? `ใน ${audit.days} วัน` : 'ทั้งหมด'}${audit.total > audit.logs.length ? ` (แสดงล่าสุด ${fmt(audit.logs.length)} จาก ${fmt(audit.total)})` : ''}`;
    el('audit-list').innerHTML = rows.length ? `<div class="overflow-x-auto"><table class="data-table"><thead><tr><th>เวลา</th><th>ผู้ดำเนินการ</th><th>รายการ</th><th>จังหวัด</th><th>รายละเอียด</th></tr></thead><tbody>${rows.map(l => `<tr><td class="whitespace-nowrap text-xs">${dt(l.time)}</td><td>${esc(l.actor)}</td><td>${esc(AUDIT_LABEL[l.action] || l.action)}</td><td>${esc(l.provinceCode ? provName(String(l.provinceCode).padStart(2, '0')) : '-')}</td><td class="text-xs text-ink-soft">${esc(l.detail)}</td></tr>`).join('')}</tbody></table></div>` : empty('ไม่มีรายการในช่วงนี้');
  }

  /* ---------- v3.11 การเชื่อมต่อระบบอื่น (API) + API key ---------- */
  async function copyText(text, btn) {
    try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    if (btn) { const o = btn.textContent; btn.textContent = 'คัดลอกแล้ว'; setTimeout(() => { btn.textContent = o; }, 1500); }
  }
  function renderApiInfo() {
    const base = `${CONFIG.API_URL}?action=api`, code = hooks.currentProvince?.() || '62';
    el('api-base').value = base;
    const ex = [['ข้อมูลระบบ / เวอร์ชัน', '&fn=meta'], ['จังหวัดที่มีข้อมูล (CSV)', '&fn=provinces&format=csv'], ['ระดับความเสี่ยงรายตำบล (CSV)', `&fn=risk&province=${code}&level=subdistrict&format=csv`],
      ['ตารางเปรียบเทียบ HS รายอำเภอ (CSV)', `&fn=compare&province=${code}&format=csv`], ['จุดความร้อนเฉพาะที่นำเข้าใหม่', `&fn=hotspots&province=${code}&land=ALL&since=${new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)}`]];
    el('api-examples').innerHTML = `<span class="field-label">ตัวอย่างลิงก์ (จังหวัด${esc(provName(code))})</span>` + ex.map(([l, q], i) => `<div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:flex-nowrap"><span class="w-full shrink-0 text-ink-soft sm:w-48">${l}</span><input id="api-ex-${i}" class="field-sm min-w-0 flex-1 font-mono text-[11px]" readonly value="${esc(base + q)}"/><button type="button" class="btn-ghost btn-sm shrink-0 whitespace-nowrap" data-copy-ex="api-ex-${i}">คัดลอก</button></div>`).join('');
    el('api-examples').querySelectorAll('[data-copy-ex]').forEach(b => b.addEventListener('click', () => copyText(el(b.dataset.copyEx).value, b)));
  }
  async function loadApiKeys() {
    const box = el('apikey-list'); box.innerHTML = '<span class="spinner"></span>';
    const r = await run(() => Api.post('apikey_list', {}));
    if (!r) { box.innerHTML = ''; return; }
    box.innerHTML = r.keys.length ? `<div class="overflow-x-auto"><table class="data-table"><thead><tr><th>หน่วยงาน / ระบบ</th><th>key</th><th>ออกเมื่อ</th><th>ออกโดย</th><th>ใช้ล่าสุด</th><th></th></tr></thead><tbody>${r.keys.map(k => `<tr>
        <td class="font-semibold">${esc(k.name)}</td><td class="font-mono text-xs">${esc(k.masked)}</td><td class="whitespace-nowrap text-xs">${k.created ? dt(k.created) : '-'}</td><td class="text-xs">${esc(k.createdBy)}</td>
        <td class="whitespace-nowrap text-xs">${k.lastUsed ? dt(k.lastUsed) : '<span class="text-ink-mute">ยังไม่เคยใช้</span>'}</td>
        <td class="text-right"><button type="button" class="btn-ghost btn-sm whitespace-nowrap text-red-700" data-revoke="${esc(k.id)}" data-name="${esc(k.name)}">ยกเลิก</button></td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มี API key');
    box.querySelectorAll('[data-revoke]').forEach(b => b.addEventListener('click', async () => {
      if (!await confirmBox(`ยกเลิก API key ของ "${b.dataset.name}"? ระบบที่ใช้ key นี้จะดึงคะแนนละเอียดไม่ได้ทันที (ข้อมูลที่ไม่ต้องใช้ key ยังดึงได้ตามปกติ) และย้อนกลับไม่ได้`, { yes: 'ยกเลิก key' })) return;
      if (await run(() => Api.post('apikey_revoke', { id: b.dataset.revoke }), `ยกเลิก key ของ ${b.dataset.name} แล้ว`)) { el('apikey-new').classList.add('hidden'); loadApiKeys(); }
    }));
  }
  async function createApiKey(e) {
    e.preventDefault();
    const name = el('apikey-name').value.trim(); if (!name) return;
    if (!await confirmBox(`ออก API key ใหม่ให้ "${name}"? ผู้ที่มี key จะดูคะแนนละเอียด องค์ประกอบ และเหตุผลของระดับความเสี่ยงได้`, { yes: 'ออก key' })) return;
    const r = await run(() => Api.post('apikey_create', { name }), `ออก key ให้ ${name} แล้ว — คัดลอกเก็บไว้ทันที ระบบจะไม่แสดง key เต็มอีก`);
    if (!r) return;
    const box = el('apikey-new'), code = hooks.currentProvince?.() || '62';
    box.innerHTML = `<div class="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
        <p class="font-semibold text-amber-900">API key ของ ${esc(r.name)} — แสดงครั้งเดียว กรุณาคัดลอกเก็บไว้</p>
        <div class="flex gap-2"><input id="apikey-full" class="field w-full font-mono text-xs" readonly value="${esc(r.key)}"/><button type="button" class="btn-primary btn-sm shrink-0 whitespace-nowrap" data-copy-new="apikey-full">คัดลอก key</button></div>
        <div class="flex gap-2"><input id="apikey-url" class="field w-full font-mono text-[11px]" readonly value="${esc(`${CONFIG.API_URL}?action=api&fn=risk&province=${code}&level=subdistrict&key=${r.key}`)}"/><button type="button" class="btn-ghost btn-sm shrink-0 whitespace-nowrap" data-copy-new="apikey-url">คัดลอกตัวอย่างลิงก์</button></div>
        <p class="text-xs text-amber-900">ส่ง key ให้หน่วยงานผ่านช่องทางที่ปลอดภัย ไม่เผยแพร่สาธารณะ · ใส่ต่อท้ายลิงก์ด้วย <code>&amp;key=</code></p></div>`;
    box.classList.remove('hidden');
    box.querySelectorAll('[data-copy-new]').forEach(b => b.addEventListener('click', () => copyText(el(b.dataset.copyNew).value, b)));
    el('apikey-name').value = ''; loadApiKeys();
  }
  async function loadSettings() {
    renderApiInfo(); el('apikey-new').classList.add('hidden'); loadApiKeys();
    try {
      const r = await Api.get('settings');
      el('set-guide').value = r.settings.guideUrl || '';
      document.querySelectorAll('input[name="set-source"]').forEach(x => { x.checked = x.value === (r.settings.hsSource || 'AGENCY'); });
      document.querySelectorAll('input[name="set-model"]').forEach(x => { x.checked = x.value === (r.settings.riskModel || 'ABRIALL'); });
    } catch (err) { setMsg(el('console-status'), err.message, 'error'); }
  }
  async function saveSettings(e) {
    e.preventDefault();
    const hsSource = document.querySelector('input[name="set-source"]:checked')?.value || 'AGENCY';
    if (await run(() => Api.post('settings_save', { guideUrl: el('set-guide').value.trim(), hsSource, riskModel: document.querySelector('input[name="set-model"]:checked')?.value || 'ABRIALL' }), 'บันทึกการตั้งค่าแล้ว — แผนที่และระดับความเสี่ยงใช้ค่าใหม่แล้ว')) hooks.onSettingsChanged?.();
  }

  /* ======================= เปรียบเทียบแหล่งข้อมูล (ต้นสังกัด vs NASA FIRMS) ======================= */
  const SRC_LABEL = { AGENCY: 'ต้นสังกัด', FIRMS: 'NASA FIRMS' };
  async function loadCompare() {
    const box = el('compare-result'), code = isNational() ? el('compare-province').value : user()?.prov;
    if (!code) return setMsg(el('console-status'), 'เลือกจังหวัดก่อน', 'warn');
    box.innerHTML = '<p class="text-sm text-ink-soft">กำลังโหลดข้อมูลทั้งสองแหล่ง…</p>';
    try {
      const [r, bundle] = await Promise.all([Api.post('hs_compare', { provinceCode: code }), Geo.provinceBundle(code)]);
      const ix = Object.fromEntries(r.cols.map((c, i) => [c, i]));
      const pts = { AGENCY: [], FIRMS: [] };
      r.rows.forEach(x => pts[x[ix.source]]?.push({ date: x[ix.date], d: x[ix.dCode], lat: x[ix.lat], lng: x[ix.lng], sat: x[ix.satellite] }));
      // จุดตรงกัน: วันเดียวกัน ห่างไม่เกิน 1 กม.
      const km = (a, b) => { const p = Math.PI / 180, dl = (b.lat - a.lat) * p, dn = (b.lng - a.lng) * p; return 2 * 6371 * Math.asin(Math.sqrt(Math.sin(dl / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(dn / 2) ** 2)); };
      const byDate = {}; pts.FIRMS.forEach(f => { (byDate[f.date] = byDate[f.date] || []).push(f); });
      const agDates = new Set(pts.AGENCY.map(a => a.date));
      const overlap = [...agDates].filter(d => byDate[d]).sort();
      const inRange = p => overlap.length && p.date >= overlap[0] && p.date <= overlap[overlap.length - 1];
      let matched = 0; const agIn = pts.AGENCY.filter(inRange), fiIn = pts.FIRMS.filter(inRange);
      agIn.forEach(a => { if ((byDate[a.date] || []).some(f => km(a, f) <= 1)) matched++; });
      const month = d => d.slice(0, 7), dname = c => bundle.district.features.find(f => f.properties.amp_code === c)?.properties.amp_th || c || 'ไม่ระบุ';
      const tally = (list, keyFn) => list.reduce((o, p) => { const k = keyFn(p); o[k] = (o[k] || 0) + 1; return o; }, {});
      const mA = tally(pts.AGENCY, p => month(p.date)), mF = tally(pts.FIRMS, p => month(p.date));
      const dA = tally(agIn, p => p.d), dF = tally(fiIn, p => p.d);
      const months = [...new Set([...Object.keys(mA), ...Object.keys(mF)])].sort();
      const dists = [...new Set([...Object.keys(dA), ...Object.keys(dF)])].sort((a, b) => (dF[b] || 0) + (dA[b] || 0) - (dF[a] || 0) - (dA[a] || 0));
      const ym = k => `${CONFIG.MONTH_SHORT[+k.slice(5)]} ${+k.slice(0, 4) + 543}`;
      const range = l => { const d = l.map(p => p.date).sort(); return d.length ? `${Geo.thaiDate(d[0])} – ${Geo.thaiDate(d[d.length - 1])}` : '-'; };
      const kpi = (v, l) => `<div class="rounded-lg bg-paper p-2.5"><div class="text-lg font-bold">${v}</div><div class="text-xs text-ink-soft">${l}</div></div>`;
      box.innerHTML = `
        <p class="text-sm">แหล่งข้อมูลหลักปัจจุบัน: <b>${SRC_LABEL[r.active]}</b>${isNational() ? ' (เปลี่ยนได้ที่แท็บ “ตั้งค่าระบบ”)' : ''}</p>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          ${kpi(fmt(pts.AGENCY.length), `ต้นสังกัด · ${range(pts.AGENCY)}`)}${kpi(fmt(pts.FIRMS.length), `NASA FIRMS · ${range(pts.FIRMS)}`)}
          ${kpi(agIn.length ? `${Math.round(matched * 100 / agIn.length)}%` : '-', 'จุดต้นสังกัดที่ FIRMS พบตรงกัน (ช่วงที่มีทั้งสองแหล่ง)')}${kpi(fmt(Math.max(0, fiIn.length - matched)), 'จุด FIRMS ที่ไม่มีในข้อมูลต้นสังกัด (โดยประมาณ)')}
        </div>
        ${overlap.length ? `<p class="text-xs text-ink-soft">ช่วงที่มีข้อมูลทั้งสองแหล่ง: ${Geo.thaiDate(overlap[0])} – ${Geo.thaiDate(overlap[overlap.length - 1])} · FIRMS รวมดาวเทียม 2 ดวงจึงมักพบจุดมากกว่าข้อมูลที่มาจากดวงเดียว</p>` : '<p class="text-xs text-amber-700">ยังไม่มีช่วงเวลาที่มีข้อมูลทั้งสองแหล่ง</p>'}
        <div class="grid gap-4 lg:grid-cols-2">
          <div class="overflow-x-auto rounded-xl border border-line"><table class="data-table"><thead><tr><th>เดือน</th><th class="num">ต้นสังกัด</th><th class="num">NASA FIRMS</th></tr></thead><tbody>${months.map(k => `<tr><td>${ym(k)}</td><td class="num">${mA[k] ? fmt(mA[k]) : '<span class="text-ink-mute">ไม่มีข้อมูล</span>'}</td><td class="num">${mF[k] ? fmt(mF[k]) : '<span class="text-ink-mute">ไม่มีข้อมูล</span>'}</td></tr>`).join('')}</tbody></table></div>
          <div class="overflow-x-auto rounded-xl border border-line"><table class="data-table"><thead><tr><th>อำเภอ (ช่วงที่มีทั้งสองแหล่ง)</th><th class="num">ต้นสังกัด</th><th class="num">NASA FIRMS</th></tr></thead><tbody>${dists.map(c => `<tr><td>${esc(dname(c))}</td><td class="num">${fmt(dA[c] || 0)}</td><td class="num">${fmt(dF[c] || 0)}</td></tr>`).join('') || '<tr><td colspan="3" class="text-ink-mute">-</td></tr>'}</tbody></table></div>
        </div>`;
    } catch (err) { box.innerHTML = ''; setMsg(el('console-status'), err.message, 'error'); }
  }

  /* ======================= Excel import (ต้นแบบ: hsID/Date/Province/LandType/PlantType) ======================= */
  const ALLOWED = new Set(CONFIG.PLANT_TYPES);
  const LANDS = CONFIG.LAND_TYPES;
  const provinceAlias = s => Geo.clean(s).replace(/^กรุงเทพฯ?$/, 'กรุงเทพมหานคร').replace(/^กทม\.?$/, 'กรุงเทพมหานคร');
  const compact = v => String(v ?? '').replace(/\s+/g, '').trim();
  const landOf = v => { const s = String(v ?? '').trim(); if (!s) return CONFIG.DEFAULT_LAND; const hit = LANDS.find(l => compact(l) === compact(s)); return hit || 'ชุมชนและอื่น ๆ'; };

  function findDetailTable(wb) {
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null, raw: true });
      for (let i = 0; i < Math.min(rows.length, 30); i++) {
        const headers = (rows[i] || []).map(v => String(v ?? '').trim());
        const hasDate = headers.includes('Date') || headers.includes('YYYY-MM-DD');
        if (['hsID', 'Province', 'LandType', 'PlantType'].every(k => headers.includes(k)) && hasDate) return { sheet: name, headers, rows: rows.slice(i + 1) };
      }
    }
    return null;
  }
  /** ชีตสรุป hsPlant (เฉพาะพื้นที่เกษตร) ของจังหวัด: จำนวนจุดรายชนิดพืช */
  function readHsPlantReference(wb, provinceName) {
    const sheetName = wb.SheetNames.find(n => /^hsplant\d*$/i.test(String(n).trim()));
    if (!sheetName) return null;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null, raw: true });
    const hi = rows.findIndex(r => compact(r?.[0]) === 'จังหวัด' && r.some(v => compact(v) === 'นาข้าว'));
    if (hi < 0) return null;
    const headers = rows[hi].map(compact);
    const row = rows.slice(hi + 1).find(r => provinceAlias(r?.[0]) === provinceAlias(provinceName));
    if (!row) return null;
    const byPlant = {};
    headers.forEach((h, i) => { if (i === 0 || !h || /รวม|total/i.test(h)) return; const p = Geo.normalizeCrop(h); if (ALLOWED.has(p)) byPlant[p] = (byPlant[p] || 0) + (Number(row[i]) || 0); });
    return { sheet: sheetName, byPlant, total: Object.values(byPlant).reduce((a, b) => a + b, 0) };
  }
  /** ชีตสรุป Land (จำนวนจุดรายจังหวัด × ประเภทพื้นที่รับผิดชอบ) ของจังหวัด */
  function readLandReference(wb, provinceName) {
    const sheetName = wb.SheetNames.find(n => /^land\d*$/i.test(String(n).trim()));
    if (!sheetName) return null;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null, raw: true });
    const hi = rows.findIndex(r => (r || []).some(v => compact(v) === compact(CONFIG.DEFAULT_LAND)) && (r || []).some(v => LANDS.slice(1).some(l => compact(l) === compact(v))));
    if (hi < 0) return null;
    const headers = rows[hi].map(v => String(v ?? '').trim());
    const row = rows.slice(hi + 1).find(r => provinceAlias(r?.[0]) === provinceAlias(provinceName));
    if (!row) return null;
    const byLand = {};
    headers.forEach((h, i) => { if (i === 0 || !h || /รวม|total/i.test(h)) return; byLand[landOf(h)] = (byLand[landOf(h)] || 0) + (Number(row[i]) || 0); });
    return { sheet: sheetName, byLand, total: Object.values(byLand).reduce((a, b) => a + b, 0) };
  }
  function parseExcelDate(v) {
    if (v instanceof Date && !Number.isNaN(v.getTime())) return { y: v.getFullYear(), m: v.getMonth() + 1, d: v.getDate() };
    if (typeof v === 'number' && window.XLSX?.SSF) { const p = XLSX.SSF.parse_date_code(v); if (p) return { y: p.y, m: p.m, d: p.d }; }
    const s = String(v ?? '').trim(); let m;
    if ((m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/))) return { y: +m[1] > 2400 ? +m[1] - 543 : +m[1], m: +m[2], d: +m[3] };
    if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/))) return { y: +m[3] > 2400 ? +m[3] - 543 : +m[3], m: +m[2], d: +m[1] };
    return null;
  }
  function extractCoordinates(get, bundle) {
    const maps = String(get('Maps') ?? '');
    let m = maps.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i) || maps.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (m) return [Number(m[2]), Number(m[1])];
    const lat = Number(get('Latitude') ?? get('LATITUDE') ?? get('Lat') ?? get('lat')), lng = Number(get('Longitude') ?? get('LONGITUDE') ?? get('Lon') ?? get('Long') ?? get('lng'));
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat > 4 && lat < 22 && lng > 96 && lng < 107) return [lng, lat];
    const east = Number(get('X')), north = Number(get('Y'));
    if (Number.isFinite(east) && Number.isFinite(north) && east > 1000 && window.proj4) {
      const zoneCol = Number(get('Zone') ?? get('ZONE'));
      const zones = Number.isFinite(zoneCol) && zoneCol >= 46 && zoneCol <= 48 ? [zoneCol] : [47, 48];
      for (const z of zones) {
        try { const c = proj4(`+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs`, 'EPSG:4326', [east, north]); if (zones.length === 1 || Geo.insideProvince(bundle, c[0], c[1])) return c; } catch { }
      }
      try { return proj4('+proj=utm +zone=47 +datum=WGS84 +units=m +no_defs', 'EPSG:4326', [east, north]); } catch { }
    }
    return null;
  }

  /* ---------- นำเข้า: ผูกกับจังหวัดตามสิทธิ์ ---------- */
  let imp = null;   // { fileName, detail, idx, wb, found:[{code,name,rows,ag}], unknown:{}, selected:Set, results:{}, opts }
  let procTimer = null;
  const provinceCodeByName = name => { const n = provinceAlias(name); return n ? (provinces.find(p => provinceAlias(p.name) === n)?.code || '') : ''; };
  const importOpts = () => {
    let from = el('import-from').value || '', to = el('import-to').value || '';
    if (from && to && from > to) [from, to] = [to, from];
    return { from, to, mode: document.querySelector('input[name="import-mode"]:checked')?.value === 'upsert' ? 'upsert' : 'skip' };
  };
  const rangeText = o => o.from || o.to ? `เฉพาะวันที่ ${o.from ? Geo.thaiDate(o.from) : 'แรกสุด'} – ${o.to ? Geo.thaiDate(o.to) : 'ล่าสุด'}` : 'ทุกวันที่ในไฟล์';
  function importOptionsChanged() {
    if (!imp) return;
    imp.results = {}; el('btn-import-save').disabled = true; el('import-preview').innerHTML = '';
    setMsg(el('import-status'), 'เปลี่ยนตัวเลือกการนำเข้าแล้ว กด "ตรวจสอบไฟล์" อีกครั้ง', 'warn');
  }

  function renderImportScope() {
    const box = el('import-scope'), u = user(); if (!u || !box) return;
    box.innerHTML = isNational()
      ? '<b>Super Admin / Mini Super Admin</b> — กด “ตรวจสอบไฟล์” แล้วระบบแยกจังหวัดจากคอลัมน์ Province ให้ เลือกนำเข้าได้ 1 จังหวัด หลายจังหวัด หรือทุกจังหวัด จากนั้นกด “บันทึกเข้าฐานข้อมูล”'
      : `<b>จังหวัด${esc(u.provName)}</b> — ระบบผูกการนำเข้ากับจังหวัดตามสิทธิ์ของท่านโดยอัตโนมัติ และนำเข้าเฉพาะแถวที่ Province = ${esc(u.provName)} แถวของจังหวัดอื่นจะถูกข้าม`;
  }
  function resetImport() {
    imp = null; el('btn-import-save').disabled = true; el('btn-import-save').textContent = 'บันทึกเข้าฐานข้อมูล';
    el('import-preview').innerHTML = ''; el('import-provinces').innerHTML = ''; el('import-provinces').classList.add('hidden');
    setMsg(el('import-status'), '');
  }

  async function readImportFile() {
    resetImport();
    const file = el('import-file').files?.[0], status = el('import-status');
    if (!file) return setMsg(status, 'กรุณาเลือกไฟล์ข้อมูล', 'error');
    el('btn-import-check').disabled = true;
    if (!window.XLSX) return setMsg(status, 'โหลดไลบรารีอ่าน Excel ไม่สำเร็จ กรุณารีเฟรชหน้า', 'error');
    setMsg(status, 'กำลังอ่านไฟล์และแยกข้อมูลรายจังหวัด…', 'working');
    try {
      // cellDates: false — อ่านวันที่เป็นเลขลำดับวันของ Excel แล้วแปลงด้วย SSF (ไม่ขึ้นกับเขตเวลา: กันวันที่เลื่อนไป 1 วันจากค่า LMT +06:42 ของเขตเวลาไทยในปี 1899)
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
      const detail = findDetailTable(wb);
      if (!detail) throw new Error('ไม่พบตารางที่มีคอลัมน์ hsID, Date (หรือ YYYY-MM-DD), Province, LandType และ PlantType');
      const idx = Object.fromEntries(detail.headers.map((h, i) => [h, i]));
      // แหล่งข้อมูล: คอลัมน์ Source = FIRMS → NASA FIRMS (เฉพาะผู้ดูแลระดับประเทศ) ไม่เช่นนั้นเป็นข้อมูลต้นสังกัด
      const srcCol = idx.Source, firstSrc = srcCol === undefined ? '' : String(detail.rows.find(r => r && r[srcCol])?.[srcCol] || '').trim().toUpperCase();
      const source = firstSrc === 'FIRMS' ? 'FIRMS' : 'AGENCY';
      if (source === 'FIRMS' && !isNational()) throw new Error('ไฟล์นี้เป็นข้อมูล NASA FIRMS (Source = FIRMS) ซึ่งนำเข้าได้เฉพาะ Super Admin / Mini Super Admin');
      const counts = {}, unknown = {};
      detail.rows.forEach(row => {
        if (!row || row.every(v => v === null || v === '')) return;
        const name = row[idx.Province], code = provinceCodeByName(name);
        if (!code) { const k = String(name ?? '').trim() || '(ว่าง)'; unknown[k] = (unknown[k] || 0) + 1; return; }
        const c = counts[code] || (counts[code] = { code, name: provName(code), rows: 0, ag: 0 });
        c.rows++; if (landOf(row[idx.LandType]) === CONFIG.DEFAULT_LAND) c.ag++;
      });
      const found = Object.values(counts).sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name, 'th'));
      imp = { fileName: file.name, wb, detail, idx, found, unknown, selected: new Set(), results: {}, source };
      if (!found.length) throw new Error('ไม่พบชื่อจังหวัดที่ระบบรู้จักในคอลัมน์ Province');
      if (!isNational()) {
        const mine = counts[user().prov];
        if (!mine) throw new Error(`ไม่พบข้อมูลจังหวัด${user().provName}ในไฟล์นี้ (ไฟล์มีข้อมูล: ${found.slice(0, 8).map(f => f.name).join(', ')}${found.length > 8 ? ' …' : ''})`);
        imp.selected.add(user().prov);
        const others = found.filter(f => f.code !== user().prov).reduce((a, f) => a + f.rows, 0);
        if (others) imp.otherNote = `ข้ามแถวของจังหวัดอื่น ${fmt(others)} แถว (${found.filter(f => f.code !== user().prov).length} จังหวัด) ตามสิทธิ์ของท่าน`;
      } else {
        found.forEach(f => { if (f.rows) imp.selected.add(f.code); });
        renderProvincePicker();
      }
      await processSelected();
    } catch (err) { console.error(err); imp = null; setMsg(status, `อ่านไฟล์ไม่สำเร็จ: ${err.message}`, 'error'); }
    finally { el('btn-import-check').disabled = !el('import-file').files?.[0]; }
  }

  function renderProvincePicker() {
    const box = el('import-provinces'); box.classList.remove('hidden');
    const unk = Object.entries(imp.unknown);
    box.innerHTML = `<div class="rounded-xl border border-line p-3">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm font-semibold">พบข้อมูล ${imp.found.length} จังหวัดในไฟล์ <span class="font-normal text-ink-soft">(จุดทั้งหมด · ในวงเล็บ = พื้นที่เกษตร)</span></p>
        <div class="flex gap-1.5"><button type="button" class="btn-ghost btn-sm" data-pick="all">เลือกทุกจังหวัด</button><button type="button" class="btn-ghost btn-sm" data-pick="none">ล้างการเลือก</button></div>
      </div>
      <div class="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto sm:grid-cols-3">${imp.found.map(f => `<label class="chip"><input type="checkbox" value="${f.code}" ${imp.selected.has(f.code) ? 'checked' : ''}/> <span class="truncate">${esc(f.name)}</span><span class="ml-auto tabular-nums text-ink-soft">${fmt(f.rows)} (${fmt(f.ag)})</span></label>`).join('')}</div>
      ${unk.length ? `<p class="mt-2 text-xs text-amber-700">ชื่อจังหวัดที่ไม่รู้จัก (ข้าม): ${unk.map(([k, v]) => `${esc(k)} ${fmt(v)} แถว`).join(', ')}</p>` : ''}
    </div>`;
    box.querySelectorAll('input[type=checkbox]').forEach(cb => cb.addEventListener('change', () => { cb.checked ? imp.selected.add(cb.value) : imp.selected.delete(cb.value); queueProcess(); }));
    box.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
      imp.selected = new Set(b.dataset.pick === 'all' ? imp.found.map(f => f.code) : []);
      box.querySelectorAll('input[type=checkbox]').forEach(cb => { cb.checked = imp.selected.has(cb.value); });
      queueProcess();
    }));
  }
  function queueProcess() { clearTimeout(procTimer); el('btn-import-save').disabled = true; procTimer = setTimeout(processSelected, 450); }

  async function processSelected() {
    if (!imp) return;
    const status = el('import-status'), codes = [...imp.selected];
    el('btn-import-save').disabled = true;
    imp.opts = importOpts();
    if (!codes.length) { el('import-preview').innerHTML = ''; el('btn-import-save').textContent = 'บันทึกเข้าฐานข้อมูล'; return setMsg(status, 'เลือกอย่างน้อย 1 จังหวัด', 'warn'); }
    let i = 0;
    for (const code of codes) {
      i++;
      if (imp.results[code]) continue;
      setMsg(status, `กำลังตรวจสอบจังหวัด${provName(code)} (${i}/${codes.length})…`, 'working');
      await new Promise(r => setTimeout(r, 0));   // ให้หน้าจอแสดงสถานะก่อนประมวลผลจังหวัดถัดไป
      try { imp.results[code] = await processProvince(code); }
      catch (err) { imp.results[code] = { code, name: provName(code), records: [], error: err.message }; }
    }
    if (!imp) return;
    renderImportPreview(codes.filter(c => imp.selected.has(c)));
  }

  async function processProvince(code) {
    const { detail, idx, wb, opts } = imp;
    const provinceName = provName(code), bundle = await Geo.provinceBundle(code);
    const seen = new Map();
    const qa = { input: 0, accepted: 0, outOfRange: 0, wrongPlant: 0, wrongDate: 0, duplicates: 0, noCoordinates: 0, outside: 0 };
    const records = [], byPlant = {}, byPlantAgri = {}, byMonth = {}, byDistrict = {}, byLand = {}, fileByLand = {};
    for (const row of detail.rows) {
      if (!row || row.every(v => v === null || v === '')) continue;
      const get = k => (idx[k] === undefined ? undefined : row[idx[k]]);
      if (provinceCodeByName(get('Province')) !== code) continue;
      qa.input++;
      const land = landOf(get('LandType'));
      fileByLand[land] = (fileByLand[land] || 0) + 1;
      const d = parseExcelDate(get('Date') ?? get('YYYY-MM-DD'));
      if (!d || d.y < 2000 || d.y > 2100) { qa.wrongDate++; continue; }
      const date = `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
      if ((opts.from && date < opts.from) || (opts.to && date > opts.to)) { qa.outOfRange++; continue; }
      const plantRaw = String(get('PlantType') ?? '').trim(), plant = plantRaw ? Geo.normalizeCrop(plantRaw) : 'อื่น ๆ';
      if (!ALLOWED.has(plant)) { qa.wrongPlant++; continue; }
      const c = extractCoordinates(get, bundle);
      if (!c) { qa.noCoordinates++; continue; }
      // hsID ซ้ำ: พิกัดเดียวกัน = แถวซ้ำ (ตัดออก) · พิกัดต่างกัน = คนละจุดที่ได้รหัสชนกัน (พบในไฟล์รวม 67–69) → เติมลำดับ -2, -3 ให้ไม่ทับกัน
      let id = String(get('hsID') ?? '').trim();
      if (id) {
        const pk = `${c[0].toFixed(5)},${c[1].toFixed(5)}`, prev = seen.get(id);
        if (prev) { if (prev.includes(pk)) { qa.duplicates++; continue; } prev.push(pk); id = `${id}-${prev.length}`; qa.idSuffixed = (qa.idSuffixed || 0) + 1; }
        else seen.set(id, [pk]);
      }
      if (!Geo.insideProvince(bundle, c[0], c[1])) qa.outside++;
      const dName = String(get('Amphoe') ?? '').trim(), sName = String(get('Tambon') ?? '').trim();
      const codes = Geo.resolveCodes(bundle, c[0], c[1], dName, sName);
      const time = Geo.normalizeTime(get('Time'));
      records.push({ id: id || `${date}_${time}_${c[1].toFixed(5)}_${c[0].toFixed(5)}`, date, time, dCode: codes.dCode, sCode: codes.sCode, dName, sName, village: String(get('BaanN') ?? '').trim(), plant, land, lat: +c[1].toFixed(6), lng: +c[0].toFixed(6), sat: String(get('Satellite') ?? '').trim() });
      byPlant[plant] = (byPlant[plant] || 0) + 1;
      byLand[land] = (byLand[land] || 0) + 1;
      if (land === CONFIG.DEFAULT_LAND) byPlantAgri[plant] = (byPlantAgri[plant] || 0) + 1;
      const ym = `${d.y}-${String(d.m).padStart(2, '0')}`; byMonth[ym] = (byMonth[ym] || 0) + 1;
      const dn = bundle.district.features.find(f => f.properties.amp_code === codes.dCode)?.properties.amp_th || dName || 'ไม่ระบุ';
      byDistrict[dn] = (byDistrict[dn] || 0) + 1;
    }
    qa.accepted = records.length;
    // ตรวจยอดกับชีตสรุปในไฟล์ (ทำได้เมื่อนำเข้าทั้งไฟล์ ไม่ได้จำกัดช่วงวันที่)
    const whole = !opts.from && !opts.to;
    const ref = readHsPlantReference(wb, provinceName), landRef = readLandReference(wb, provinceName);
    const agriN = byLand[CONFIG.DEFAULT_LAND] || 0;
    const refMatch = ref && whole ? agriN === ref.total && Object.keys(ref.byPlant).every(p => (byPlantAgri[p] || 0) === ref.byPlant[p]) : null;
    const landMatch = landRef && whole ? records.length === landRef.total && Object.keys(landRef.byLand).every(l => (byLand[l] || 0) === landRef.byLand[l]) : null;
    const dates = records.map(r => r.date).sort();
    let error = '';
    if (!records.length) error = whole ? 'ไม่มีจุดที่ผ่านเกณฑ์ (ชนิดพืช/วันที่/พิกัด)' : `ไม่มีจุดใน${rangeText(opts)}`;
    else if (refMatch === false) error = `ยอดพื้นที่เกษตร ${fmt(agriN)} จุด ไม่ตรงกับชีต ${ref.sheet} (${fmt(ref.total)} จุด)`;
    else if (landMatch === false) error = `ยอด ${fmt(records.length)} จุด ไม่ตรงกับชีต ${landRef.sheet} (${fmt(landRef.total)} จุด) — ตรวจสอบรายละเอียดรายประเภทพื้นที่`;
    // v3.10 ตรวจกับฐานข้อมูล: แยกจุดใหม่ / มีแล้ว / มีแล้วแต่ค่าต่างจากเดิม (กติกาเดียวกับ hsMatcher_ ใน backend/Code.gs)
    let db = null;
    if (records.length && !error) {
      try { db = matchExisting(records, await Api.post('hs_check', { provinceCode: code }), imp.source); }
      catch (err) { db = { error: err.message }; }
    }
    return { code, name: provinceName, records, qa, byPlant, byMonth, byDistrict, byLand, fileByLand, ref, refMatch, landRef, landMatch, whole, first: dates[0], last: dates[dates.length - 1], error, db };
  }

  /* ---------- v3.10 นำเข้าเฉพาะข้อมูลใหม่: เทียบไฟล์กับข้อมูลที่มีอยู่ในฐานข้อมูล ----------
   * จุดเดียวกัน = hsID ตรงกันและพิกัดใกล้กัน · หรือแหล่งข้อมูล วันที่ เวลาเดียวกันและพิกัดห่างไม่เกิน nearDeg (≈ 55 ม.) · หรือ hsID ตรงกันแต่พิกัดต่างกัน (ค่าเปลี่ยน) */
  const DIFF_LABEL = { date: 'วันที่', time: 'เวลา', coord: 'พิกัด', dCode: 'อำเภอ', sCode: 'ตำบล', village: 'หมู่บ้าน', plant: 'ชนิดพืช', land: 'ประเภทพื้นที่', sat: 'ดาวเทียม', source: 'แหล่งข้อมูล' };
  const cleanText = v => String(v ?? '').replace(/[<>]/g, '').replace(/^[=+\-@]+/, '').trim().slice(0, 200);   // เหมือน clean_() ของ backend
  function matchExisting(records, chk, source) {
    const ix = Object.fromEntries(chk.cols.map((c, i) => [c, i])), NEAR = Number(chk.nearDeg) || 0.0005;
    const byId = new Map(), byKey = new Map();
    const add = e => { if (e.id && !byId.has(e.id)) byId.set(e.id, e); const k = `${e.src}|${e.date}`; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(e); };
    chk.rows.forEach(x => add({ x, id: String(x[ix.id]), src: x[ix.source], date: x[ix.date], time: x[ix.time] || '', lat: +x[ix.lat], lng: +x[ix.lng] }));
    const near = (e, r) => Math.abs(e.lat - r.lat) <= NEAR && Math.abs(e.lng - r.lng) <= NEAR;
    const find = r => {
      const e = byId.get(r.id); if (e && near(e, r)) return e;
      for (const c of byKey.get(`${source}|${r.date}`) || []) if ((!r.time || !c.time || c.time === r.time) && near(c, r)) return c;
      return e || null;
    };
    const fresh = [], changed = [], diffCount = {}, byMonth = {}, byLand = {};
    let same = 0, inactive = 0, dupInFile = 0; const dupIds = new Set();
    for (const r of records) {
      const e = find(r);
      if (!e) { fresh.push(r); add({ isNew: true, id: r.id, src: source, date: r.date, time: r.time || '', lat: r.lat, lng: r.lng }); byMonth[r.date.slice(0, 7)] = (byMonth[r.date.slice(0, 7)] || 0) + 1; byLand[r.land] = (byLand[r.land] || 0) + 1; continue; }
      if (e.isNew || e.used) { dupInFile++; dupIds.add(r.id); continue; }   // ซ้ำกับจุดอื่นในไฟล์เดียวกัน (วันที่ เวลา พิกัดเดียวกัน)
      e.used = true;
      const x = e.x;
      if (!x[ix.active]) inactive++;
      const d = [];
      if (r.date !== x[ix.date]) d.push('date');
      if ((r.time || '') !== (x[ix.time] || '')) d.push('time');
      if (Math.abs(r.lat - x[ix.lat]) > 2e-6 || Math.abs(r.lng - x[ix.lng]) > 2e-6) d.push('coord');
      if (String(r.dCode || '') !== String(x[ix.dCode] || '')) d.push('dCode');
      if (String(r.sCode || '') !== String(x[ix.sCode] || '')) d.push('sCode');
      if (cleanText(r.village) !== String(x[ix.village] || '')) d.push('village');
      if (r.plant !== x[ix.plant]) d.push('plant');
      if (r.land !== x[ix.land]) d.push('land');
      if (r.sat && x[ix.satellite] && cleanText(r.sat) !== x[ix.satellite]) d.push('sat');
      if (source !== x[ix.source]) d.push('source');
      if (d.length) { changed.push({ ...r, id: String(x[ix.id]) }); d.forEach(k => { diffCount[k] = (diffCount[k] || 0) + 1; }); }
      else same++;
    }
    const fd = fresh.map(r => r.date).sort();
    return { fresh, changed, same, inactive, dupInFile, dupIds, diffCount, byMonth, byLand, existing: chk.rows.length, checkedAt: chk.checkedAt, first: fd[0], last: fd[fd.length - 1] };
  }
  /** จุดที่จะส่งบันทึก และโหมดที่ส่ง (skip = นำเข้าเฉพาะจุดใหม่ · upsert = ปรับปรุงจุดเดิมด้วย) */
  function importPlan(r, o) {
    if (o.mode === 'upsert') return { send: r.db && !r.db.error ? r.records.filter(x => !r.db.dupIds.has(x.id)) : r.records, mode: 'upsert' };
    if (!r.db || r.db.error) return { send: r.records, mode: 'skip' };   // ตรวจกับฐานข้อมูลไม่สำเร็จ: ส่งทั้งหมดให้ backend ตัดจุดซ้ำ (แบบเดิม)
    const upd = imp.updateChanged ? r.db.changed : [];
    return { send: r.db.fresh.concat(upd), mode: upd.length ? 'upsert' : 'skip' };
  }

  const landList = o => LANDS.concat(Object.keys(o).filter(k => !LANDS.includes(k))).filter(l => o[l]).map(l => `${esc(l)} ${fmt(o[l])}`).join(' · ') || '-';
  function provinceDetail(r) {
    const chk = (m, sheet, total) => m === null ? '' : `<p class="${m ? 'text-brand-700' : 'text-red-700'} font-semibold">ตรวจยอดกับชีต ${esc(sheet)}: ${m ? 'ตรงกัน' : 'ไม่ตรงกัน'} (อ้างอิง ${fmt(total)} จุด)</p>`;
    return `${dbDetail(r)}<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        ${[[fmt(r.qa.accepted), 'จุดที่ผ่านเกณฑ์'], [fmt(r.qa.duplicates), 'hsID ซ้ำ (ตัดออก)'], [fmt(r.qa.noCoordinates), 'ไม่มีพิกัด'], [fmt(r.qa.outside), 'อยู่นอกขอบเขตจังหวัด (ยังนำเข้า)']].map(([v, l]) => `<div class="rounded-lg bg-paper p-2.5"><div class="text-lg font-bold">${v}</div><div class="text-xs text-ink-soft">${l}</div></div>`).join('')}
      </div>
      <p>ช่วงวันที่ ${Geo.thaiDate(r.first)} – ${Geo.thaiDate(r.last)} · แถวของจังหวัดนี้ในไฟล์ ${fmt(r.qa.input)} แถว${r.qa.outOfRange ? ` (นอกช่วงวันที่ที่เลือก ${fmt(r.qa.outOfRange)})` : ''}${r.qa.wrongPlant ? ` · ชนิดพืชไม่อยู่ในเกณฑ์ ${fmt(r.qa.wrongPlant)}` : ''}${r.qa.wrongDate ? ` · วันที่ไม่ถูกต้อง ${fmt(r.qa.wrongDate)}` : ''}</p>
      <p><b>ประเภทพื้นที่ (ทั้งไฟล์):</b> ${landList(r.byLand)}</p>
      <p><b>ชนิดพืช:</b> ${Object.entries(r.byPlant).map(([k, v]) => `${k} ${fmt(v)}`).join(' · ')}</p>
      <p><b>รายเดือน:</b> ${Object.entries(r.byMonth).sort().map(([k, v]) => `${CONFIG.MONTH_SHORT[+k.slice(5)]} ${+k.slice(0, 4) + 543} ${fmt(v)}`).join(' · ')}</p>
      <p><b>รายอำเภอ:</b> ${Object.entries(r.byDistrict).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} ${fmt(v)}`).join(' · ')}</p>
      ${chk(r.landMatch, r.landRef?.sheet, r.landRef?.total)}${chk(r.refMatch, r.ref?.sheet, r.ref?.total)}
      ${!r.whole && (r.ref || r.landRef) ? `<p class="text-ink-soft">จำกัดช่วงวันที่ จึงไม่เทียบยอดกับชีตสรุปของไฟล์ (ชีตสรุปนับทั้งไฟล์) — ระบบจะตรวจยอดกับฐานข้อมูลหลังบันทึก</p>` : ''}
      ${!r.ref && !r.landRef ? '<p class="text-ink-soft">ไม่พบชีตสรุป (Land / hsPlant) สำหรับตรวจยอด — ระบบจะตรวจยอดกับฐานข้อมูลหลังบันทึก</p>' : ''}`;
  }
  const kpiBox = (v, l, cls = '') => `<div class="rounded-lg bg-paper p-2.5"><div class="text-lg font-bold ${cls}">${v}</div><div class="text-xs text-ink-soft">${l}</div></div>`;
  const diffText = dc => Object.entries(dc).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${DIFF_LABEL[k] || k} ${fmt(v)}`).join(' · ');
  function dbDetail(r) {
    const db = r.db; if (!db) return '';
    if (db.error) return `<p class="font-semibold text-amber-700">ตรวจกับฐานข้อมูลไม่สำเร็จ (${esc(db.error)}) — ถ้าบันทึก ระบบจะส่งทุกจุดและตัดจุดที่มีอยู่แล้วที่เซิร์ฟเวอร์ (ไม่บันทึกซ้ำ)</p>`;
    const upsertAll = imp.opts?.mode === 'upsert';
    return `<div class="space-y-2 rounded-lg border border-brand-100 bg-brand-50/40 p-3">
        <p class="font-semibold text-brand-800">เทียบกับฐานข้อมูล (มีอยู่ ${fmt(db.existing)} จุด · ตรวจเมื่อ ${esc(String(db.checkedAt || '').slice(11, 16))} น.)</p>
        <div class="grid grid-cols-3 gap-2">${kpiBox(fmt(db.fresh.length), upsertAll ? 'ข้อมูลใหม่' : 'ข้อมูลใหม่ (จะนำเข้า)', 'text-brand-700')}${kpiBox(fmt(db.same), 'มีในฐานข้อมูลแล้ว ค่าเหมือนเดิม')}${kpiBox(fmt(db.changed.length), 'มีแล้ว แต่ค่าต่างจากเดิม', db.changed.length ? 'text-amber-700' : '')}</div>
        ${db.fresh.length ? `<p><b>ข้อมูลใหม่:</b> ${Geo.thaiDate(db.first)} – ${Geo.thaiDate(db.last)} · ${Object.entries(db.byMonth).sort().map(([k, v]) => `${CONFIG.MONTH_SHORT[+k.slice(5)]} ${+k.slice(0, 4) + 543} ${fmt(v)}`).join(' · ')}</p><p><b>ประเภทพื้นที่ (ข้อมูลใหม่):</b> ${landList(db.byLand)}</p>` : '<p class="text-brand-700">ไม่มีข้อมูลใหม่ — ฐานข้อมูลมีทุกจุดในไฟล์แล้ว</p>'}
        ${db.changed.length ? `<p class="text-amber-800"><b>ค่าที่ต่างจากเดิม:</b> ${diffText(db.diffCount)}${upsertAll ? '' : ' — ถ้าต้องการใช้ค่าจากไฟล์นี้ ให้เลือก “ปรับปรุงจุดที่ค่าเปลี่ยน” ด้านบน'}</p>` : ''}
        ${db.dupInFile ? `<p class="text-ink-soft">จุดซ้ำในไฟล์ (วันที่ เวลา พิกัดเดียวกันแต่ hsID ต่างกัน) ${fmt(db.dupInFile)} จุด — นับครั้งเดียว</p>` : ''}
        ${db.inactive ? `<p class="text-amber-700">จุดที่มีอยู่แล้ว ${fmt(db.inactive)} จุดอยู่ในชุดข้อมูลที่ปิดใช้งาน จึงยังไม่แสดงบนแผนที่ — เปิดใช้งานได้ที่แท็บ “ชุดข้อมูล”</p>` : ''}
      </div>`;
  }

  function renderImportPreview(codes) {
    const results = codes.map(c => imp.results[c]).filter(Boolean);
    const valid = results.filter(r => !r.error), blocked = results.filter(r => r.error);
    const total = valid.reduce((a, r) => a + r.records.length, 0);
    const box = el('import-preview'), o = imp.opts, upsertAll = o.mode === 'upsert';
    const sumDb = k => valid.reduce((a, r) => a + (r.db && !r.db.error ? (Array.isArray(r.db[k]) ? r.db[k].length : r.db[k]) : 0), 0);
    const nFresh = sumDb('fresh'), nSame = sumDb('same'), nChanged = sumDb('changed'), dbFail = valid.filter(r => r.db?.error).length;
    const plans = valid.map(r => ({ r, ...importPlan(r, o) })), nSend = plans.reduce((a, p) => a + p.send.length, 0);
    const nUpd = upsertAll ? 0 : plans.reduce((a, p) => a + (p.mode === 'upsert' ? p.r.db.changed.length : 0), 0);
    imp.plans = plans;
    const head = `<p class="text-sm text-ink-soft">ตัวเลือก: ${rangeText(o)} · วิธีนำเข้า: ${upsertAll ? '<b>ปรับปรุงด้วยไฟล์นี้ทั้งหมด (upsert)</b>' : '<b>นำเข้าเฉพาะข้อมูลใหม่</b> (ตรวจกับฐานข้อมูลแล้ว)'}</p>
      ${!upsertAll && nChanged ? `<label class="chip w-fit border-amber-300 bg-amber-50"><input type="checkbox" id="import-update-changed" ${imp.updateChanged ? 'checked' : ''}/> ปรับปรุงจุดที่ค่าเปลี่ยน ${fmt(nChanged)} จุดด้วยค่าจากไฟล์นี้ (ย้ายเข้าชุดข้อมูลนี้)</label>` : ''}`;
    if (results.length === 1) {
      const r = results[0];
      box.innerHTML = head + `<div class="space-y-3 rounded-xl border border-line p-4 text-sm"><p class="font-bold text-brand-800">จังหวัด${esc(r.name)}</p>${r.records.length ? provinceDetail(r) : ''}${r.error ? `<p class="font-semibold text-red-700">${esc(r.error)}</p>` : ''}${imp.otherNote ? `<p class="text-ink-soft">${esc(imp.otherNote)}</p>` : ''}</div>`;
    } else {
      const tot = {}; valid.forEach(r => Object.entries(r.byLand).forEach(([k, v]) => { tot[k] = (tot[k] || 0) + v; }));
      const stat = (m, ok) => m === null ? '<span class="text-ink-mute">–</span>' : m ? '<span class="text-brand-700">ตรงกัน</span>' : '<span class="text-red-700">ไม่ตรงกัน</span>';
      const dbCell = (r, k) => !r.db ? '-' : r.db.error ? '<span class="text-amber-700">ตรวจไม่ได้</span>' : fmt(Array.isArray(r.db[k]) ? r.db[k].length : r.db[k]);
      const pill = r => r.error ? `<span class="text-red-700">${esc(r.error)}</span>` : (!upsertAll && r.db && !r.db.error && !importPlan(r, o).send.length) ? '<span class="status-pill bg-paper text-ink-soft">เป็นปัจจุบันแล้ว</span>' : '<span class="status-pill bg-brand-50 text-brand-700">พร้อมนำเข้า</span>';
      box.innerHTML = head + `<div class="overflow-x-auto rounded-xl border border-line"><table class="data-table"><thead><tr><th>จังหวัด</th><th class="num">ผ่านเกณฑ์</th><th class="num">ข้อมูลใหม่</th><th class="num">มีแล้ว</th><th class="num">ค่าเปลี่ยน</th><th class="num">พื้นที่เกษตร</th><th class="num">ซ้ำ</th><th class="num">ไม่มีพิกัด</th><th>ช่วงวันที่</th><th>ตรวจยอด Land / hsPlant</th><th>สถานะ</th></tr></thead><tbody>${results.map(r => `<tr>
          <td class="font-semibold">${esc(r.name)}</td><td class="num">${fmt(r.records.length)}</td><td class="num font-semibold text-brand-700">${dbCell(r, 'fresh')}</td><td class="num">${dbCell(r, 'same')}</td><td class="num">${dbCell(r, 'changed')}</td><td class="num">${fmt(r.byLand?.[CONFIG.DEFAULT_LAND] || 0)}</td><td class="num">${fmt(r.qa?.duplicates)}</td><td class="num">${fmt(r.qa?.noCoordinates)}</td>
          <td class="whitespace-nowrap text-xs">${r.first ? `${Geo.thaiDate(r.first)} – ${Geo.thaiDate(r.last)}` : '-'}</td>
          <td class="text-xs">${r.qa ? `${stat(r.landMatch)} / ${stat(r.refMatch)}` : '-'}</td>
          <td class="text-xs">${pill(r)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><th>รวม ${valid.length} จังหวัดที่พร้อม</th><th class="num">${fmt(total)}</th><th class="num">${fmt(nFresh)}</th><th class="num">${fmt(nSame)}</th><th class="num">${fmt(nChanged)}</th><th class="num">${fmt(tot[CONFIG.DEFAULT_LAND] || 0)}</th><th colspan="5"></th></tr></tfoot></table></div>
        <p class="text-sm"><b>รวมรายประเภทพื้นที่:</b> ${landList(tot)}</p>
        ${results.filter(r => r.records.length).map(r => `<details class="rounded-xl border border-line text-sm"><summary class="cursor-pointer px-4 py-2.5 font-semibold">รายละเอียดจังหวัด${esc(r.name)}</summary><div class="space-y-3 px-4 pb-4">${provinceDetail(r)}</div></details>`).join('')}`;
    }
    const upd = el('import-update-changed');
    if (upd) upd.addEventListener('change', () => { imp.updateChanged = upd.checked; renderImportPreview(codes); });
    const btn = el('btn-import-save'), where = valid.length > 1 ? `${valid.length} จังหวัด` : valid.length ? `จังหวัด${valid[0].name}` : '';
    btn.disabled = !nSend;
    btn.textContent = !valid.length ? 'บันทึกเข้าฐานข้อมูล' : upsertAll ? `บันทึก${valid.length > 1 ? ' ' : ''}${where} (${fmt(nSend)} จุด)` : !nSend ? 'ไม่มีข้อมูลใหม่ให้นำเข้า'
      : nSend === nUpd ? `ปรับปรุงจุดที่ค่าเปลี่ยน ${fmt(nUpd)} จุด`
      : `นำเข้าเฉพาะข้อมูลใหม่${valid.length > 1 ? ` ${plans.filter(p => p.send.length).length} จังหวัด` : ''} ${fmt(nSend - nUpd)} จุด${nUpd ? ` + ปรับปรุง ${fmt(nUpd)} จุด` : ''}`;
    const blockedText = blocked.length ? ` · ข้าม ${blocked.length} จังหวัดที่ไม่ผ่าน (${blocked.map(b => b.name).join(', ')})` : '';
    if (!valid.length) setMsg(el('import-status'), 'ไม่มีจังหวัดที่ผ่านการตรวจสอบ จึงยังบันทึกไม่ได้', 'error');
    else if (upsertAll) setMsg(el('import-status'), `แหล่งข้อมูล: ${SRC_LABEL[imp.source]} · ตรวจสอบผ่าน ${fmt(total)} จุด (ใหม่ ${fmt(nFresh)} · มีแล้ว ${fmt(nSame + nChanged)}) — กด "บันทึกเข้าฐานข้อมูล" เพื่อนำเข้า จุดที่มีอยู่แล้วจะถูกปรับปรุงด้วยไฟล์นี้${blockedText}`, blocked.length ? 'warn' : 'success');
    else if (!nSend) setMsg(el('import-status'), `แหล่งข้อมูล: ${SRC_LABEL[imp.source]} · ตรวจสอบผ่าน ${fmt(total)} จุด — ฐานข้อมูลเป็นปัจจุบันแล้ว: ทุกจุดในไฟล์มีอยู่แล้ว ไม่ต้องนำเข้า${nChanged ? ` (มี ${fmt(nChanged)} จุดที่ค่าต่างจากเดิม เลือก “ปรับปรุงจุดที่ค่าเปลี่ยน” หากต้องการใช้ค่าจากไฟล์นี้)` : ''}${blockedText}`, blocked.length ? 'warn' : 'success');
    else setMsg(el('import-status'), `แหล่งข้อมูล: ${SRC_LABEL[imp.source]} · ตรวจสอบผ่าน ${fmt(total)} จุด · เทียบกับฐานข้อมูล: ข้อมูลใหม่ ${fmt(nFresh)} · มีแล้ว ${fmt(nSame)}${nChanged ? ` · ค่าเปลี่ยน ${fmt(nChanged)}` : ''}${dbFail ? ` · ตรวจไม่ได้ ${dbFail} จังหวัด (จะส่งทั้งหมดและตัดจุดซ้ำที่เซิร์ฟเวอร์)` : ''} — กดปุ่มด้านล่างเพื่อนำเข้าเฉพาะข้อมูลใหม่${blockedText}`, blocked.length || dbFail ? 'warn' : 'success');
  }

  async function saveImport() {
    if (!imp) return;
    const valid = [...imp.selected].map(c => imp.results[c]).filter(r => r && !r.error);
    if (!valid.length) return;
    const o = imp.opts || importOpts(), upsertAll = o.mode === 'upsert';
    const plans = valid.map(r => ({ r, ...importPlan(r, o) })), n = plans.reduce((a, p) => a + p.send.length, 0);
    if (!n) return;
    const nUpd = upsertAll ? 0 : plans.reduce((a, p) => a + (p.mode === 'upsert' ? p.r.db.changed.length : 0), 0);
    const nSame = plans.reduce((a, p) => a + (p.r.db && !p.r.db.error ? p.r.db.same + (p.mode === 'upsert' || upsertAll ? 0 : p.r.db.changed.length) : 0), 0);
    const where = valid.length > 1 ? `จาก ${plans.filter(p => p.send.length).length} จังหวัด` : `จังหวัด${valid[0].name}`;
    const question = upsertAll
      ? `นำเข้าข้อมูลจุดความร้อน ${fmt(n)} จุด (${SRC_LABEL[imp.source]} · ${rangeText(o)}) ${where} เข้าฐานข้อมูล? จุดที่มีอยู่แล้วจะถูกปรับปรุงด้วยข้อมูลไฟล์นี้`
      : `${n > nUpd ? `นำเข้าเฉพาะข้อมูลใหม่ ${fmt(n - nUpd)} จุด${nUpd ? ' และ' : ''}` : ''}${nUpd ? `ปรับปรุงจุดที่ค่าเปลี่ยน ${fmt(nUpd)} จุด` : ''} (${SRC_LABEL[imp.source]} · ${rangeText(o)}) ${where} เข้าฐานข้อมูล?${nSame ? ` จุดที่มีอยู่แล้ว ${fmt(nSame)} จุดจะไม่บันทึกซ้ำ` : ''}`;
    if (!await confirmBox(question, { yes: 'นำเข้าข้อมูล' })) return;
    const btn = el('btn-import-save'), bar = el('import-progress'), fill = bar.firstElementChild, status = el('import-status');
    btn.disabled = true; bar.classList.remove('hidden'); fill.style.width = '0%';
    const grand = n, size = 2000, stamp = Date.now();
    let sent = 0; const done = [];
    try {
      for (const { r, send, mode } of plans) {
        if (!send.length) { done.push({ name: r.name, accepted: 0, updated: 0, duplicates: r.db?.same || 0, reconcile: null, ok: null, expect: 0, nothing: true }); continue; }
        const batchId = `${imp.source === 'FIRMS' ? 'F' : 'B'}-${r.code}-${stamp}`; let accepted = 0, updated = 0, duplicates = 0, reconcile = null;
        for (let i = 0; i < send.length; i += size) {
          const chunk = send.slice(i, i + size);
          setMsg(status, `กำลังบันทึกจังหวัด${r.name} ${fmt(Math.min(i + size, send.length))}/${fmt(send.length)} จุด (${done.length + 1}/${valid.length} จังหวัด)…`, 'working');
          const res = await Api.post('hs_import', { provinceCode: r.code, batchId, fileName: imp.fileName, rows: chunk, final: i + size >= send.length, source: imp.source, mode,
            note: [upsertAll ? 'upsert' : mode === 'upsert' ? 'ใหม่+ปรับปรุงค่าเปลี่ยน' : 'เฉพาะข้อมูลใหม่', o.from || o.to ? [o.from ? `ตั้งแต่ ${o.from}` : '', o.to ? `ถึง ${o.to}` : ''].filter(Boolean).join(' ') : ''].filter(Boolean).join(' ') });
          accepted += res.accepted; updated += res.updated || 0; duplicates += res.duplicates; sent += chunk.length;
          if (res.reconcile) reconcile = res.reconcile;
          fill.style.width = `${Math.round(sent * 100 / grand)}%`;
        }
        // ตรวจยอดหลังนำเข้า: จำนวนจุดของชุดนี้ในฐานข้อมูล เทียบกับจุดที่ส่งบันทึก (รายประเภทพื้นที่)
        const sentLand = {}; send.forEach(x => { sentLand[x.land] = (sentLand[x.land] || 0) + 1; });
        const expect = send.length;
        const ok = reconcile ? reconcile.total === expect && Object.keys(sentLand).every(l => (reconcile.byLand[l] || 0) === sentLand[l]) : null;
        done.push({ name: r.name, accepted, updated, duplicates: duplicates + (upsertAll || !r.db || r.db.error ? 0 : r.db.same + (mode === 'upsert' ? 0 : r.db.changed.length)), reconcile, ok, expect });
      }
      const acc = done.reduce((a, d) => a + d.accepted, 0), upd = done.reduce((a, d) => a + d.updated, 0), dup = done.reduce((a, d) => a + d.duplicates, 0);
      const bad = done.filter(d => d.ok === false);
      setMsg(status, `นำเข้าสำเร็จ: เพิ่มใหม่ ${fmt(acc)} จุด${upd ? ` · ปรับปรุงจุดเดิม ${fmt(upd)} จุด` : ''}${dup ? ` · มีอยู่แล้ว ${fmt(dup)} จุด (ไม่บันทึกซ้ำ)` : ''} จาก ${done.length} จังหวัด · ตรวจยอดกับฐานข้อมูล: ${bad.length ? `ไม่ตรง ${bad.length} จังหวัด (${bad.map(d => `${d.name} ฐานข้อมูล ${fmt(d.reconcile.total)} / ไฟล์ ${fmt(d.expect)}`).join(', ')})` : 'ตรงกันทุกจังหวัด'}`, bad.length ? 'warn' : 'success');
      el('import-preview').innerHTML = `<div class="overflow-x-auto rounded-xl border border-line"><table class="data-table"><thead><tr><th>จังหวัด</th><th class="num">เพิ่มใหม่</th><th class="num">ปรับปรุง</th><th class="num">ข้าม (มีแล้ว)</th><th class="num">ในฐานข้อมูล (ชุดนี้)</th><th>ประเภทพื้นที่ในฐานข้อมูล</th><th>ตรวจยอด</th></tr></thead><tbody>${done.map(d => `<tr><td class="font-semibold">${esc(d.name)}</td><td class="num">${fmt(d.accepted)}</td><td class="num">${fmt(d.updated)}</td><td class="num">${fmt(d.duplicates)}</td><td class="num">${fmt(d.reconcile?.total)}</td><td class="text-xs">${d.reconcile ? landList(d.reconcile.byLand) : '-'}</td><td class="text-xs">${d.nothing ? '<span class="text-ink-soft">ไม่มีข้อมูลใหม่</span>' : d.ok === null ? '-' : d.ok ? '<span class="text-brand-700">ตรงกัน</span>' : '<span class="text-red-700">ไม่ตรงกัน</span>'}</td></tr>`).join('')}</tbody></table></div>`;
      toast(`นำเข้า HS ${done.length} จังหวัด รวม ${fmt(acc + upd)} จุด`);
      imp = null; el('import-file').value = ''; btn.textContent = 'บันทึกเข้าฐานข้อมูล';
      setMsg(el('console-status'), 'กำลังคำนวณระดับความเสี่ยงล่วงหน้าจากข้อมูลใหม่…', 'working');
      Api.post('risk_warm', {}).then(w => setMsg(el('console-status'), `คำนวณระดับความเสี่ยงล่วงหน้าแล้ว (ปีงบ ${w.season} จากปีงบฐาน ${(w.history || []).join(', ') || '-'})`, 'success')).catch(() => setMsg(el('console-status'), ''))
        .finally(() => hooks.onDataChanged?.(done.length === 1 ? valid[0].code : ''));
    } catch (err) {
      setMsg(status, `บันทึกไม่สำเร็จ: ${err.message}${done.length ? ` (บันทึกแล้ว: ${done.map(d => d.name).join(', ')})` : ''} — กดบันทึกใหม่ได้ ระบบไม่บันทึกจุดซ้ำ`, 'error'); btn.disabled = false;
    } finally { setTimeout(() => bar.classList.add('hidden'), 1200); }
  }

  /* ---------- รายงานการพยายามเข้าใช้ ---------- */
  let logins = null;
  function deviceLabel() {
    const ua = navigator.userAgent;
    const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'อื่น ๆ';
    const br = /Edg\//.test(ua) ? 'Edge' : /Line\//.test(ua) ? 'LINE' : /FBAN|FBAV/.test(ua) ? 'Facebook' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    return `${br} / ${os}`;
  }
  async function loadLogins() {
    el('logins-list').innerHTML = '<span class="spinner"></span>';
    el('logins-scope').textContent = isNational() ? 'บันทึกทุกครั้งที่มีการกดเข้าสู่ระบบ รวมหมายเลขที่ไม่มีในระบบ (ไม่บันทึกรหัสผ่าน)' : `การเข้าใช้ของผู้ดูแลจังหวัด${user().provName} (ไม่บันทึกรหัสผ่าน)`;
    const r = await run(() => Api.post('login_report', { days: Number(el('logins-days').value) }));
    if (!r) { el('logins-list').innerHTML = ''; return; }
    logins = r; renderLogins();
  }
  function renderLogins() {
    if (!logins) return;
    const L = { success: ['สำเร็จ', 'bg-brand-50 text-brand-700'], not_found: ['ไม่มีหมายเลขในระบบ', 'bg-red-50 text-red-700'], pending: ['รออนุมัติ', 'bg-amber-50 text-amber-700'], disabled: ['บัญชีถูกระงับ', 'bg-red-50 text-red-700'], wrong_credentials: ['รหัสผ่านไม่ถูกต้อง', 'bg-red-50 text-red-700'], invalid: ['รูปแบบไม่ถูกต้อง', 'bg-paper text-ink-soft'] };
    const sum = logins.summary || {}, total = Object.values(sum).reduce((a, b) => a + b, 0);
    el('logins-summary').innerHTML = [[fmt(total), `ครั้งใน ${logins.days} วัน`], [fmt(sum.success), 'เข้าใช้สำเร็จ'], [fmt(sum.not_found), 'หมายเลขไม่มีในระบบ'], [fmt((sum.pending || 0) + (sum.disabled || 0) + (sum.wrong_credentials || 0) + (sum.invalid || 0)), 'ไม่สำเร็จด้วยเหตุอื่น']]
      .map(([v, l]) => `<div class="rounded-lg bg-paper p-2.5"><div class="text-lg font-bold">${v}</div><div class="text-xs text-ink-soft">${l}</div></div>`).join('');
    const unk = el('logins-unknown');
    if (isNational()) {
      unk.classList.remove('hidden');
      unk.innerHTML = `<h4 class="mb-2 text-sm font-bold">หมายเลขที่ไม่มีในระบบแต่พยายามเข้าใช้ (${fmt(logins.unknown.length)} หมายเลข)</h4>` + (logins.unknown.length ? `<div class="overflow-x-auto"><table class="data-table"><thead><tr><th>เบอร์โทรศัพท์</th><th class="num">จำนวนครั้ง</th><th>ครั้งแรก</th><th>ล่าสุด</th><th></th></tr></thead><tbody>${logins.unknown.map(u => `<tr><td class="tabular-nums font-semibold">${esc(u.phone)}</td><td class="num">${fmt(u.attempts)}</td><td class="text-xs">${dt(u.firstAt)}</td><td class="text-xs">${dt(u.lastAt)}</td><td class="text-right"><button type="button" class="btn-ghost btn-sm" data-add-phone="${esc(u.phone)}">เพิ่มเป็นผู้ดูแล</button></td></tr>`).join('')}</tbody></table></div>` : empty('ไม่มีหมายเลขที่ไม่รู้จักในช่วงนี้'));
      unk.querySelectorAll('[data-add-phone]').forEach(b => b.addEventListener('click', () => { consoleTab('accounts'); resetAccountForm(); el('acc-phone').value = b.dataset.addPhone; el('acc-name').focus(); }));
    } else unk.classList.add('hidden');
    const filter = el('logins-result').value;
    const rows = logins.attempts.filter(a => !filter || a.result === filter);
    el('logins-list').innerHTML = rows.length ? `<h4 class="mb-2 text-sm font-bold">รายการล่าสุด</h4><div class="overflow-x-auto"><table class="data-table"><thead><tr><th>เวลา</th><th>บทบาท</th><th>หมายเลข/ชื่อผู้ใช้</th><th>ผล</th><th>ชื่อ</th><th>จังหวัด</th><th>อุปกรณ์</th></tr></thead><tbody>${rows.map(a => `<tr>
        <td class="whitespace-nowrap text-xs">${dt(a.time)}</td><td class="text-xs">${ROLE_LABEL[a.role] || a.role}</td><td class="tabular-nums">${esc(a.identifier)}</td>
        <td><span class="status-pill ${(L[a.result] || ['', 'bg-paper'])[1]}">${esc((L[a.result] || [a.resultLabel])[0])}</span></td><td>${esc(a.fullName || '-')}</td><td>${esc(a.provinceName || '-')}</td><td class="text-xs text-ink-soft">${esc(a.device || '-')}</td></tr>`).join('')}</tbody></table></div>` : empty('ไม่มีรายการในช่วงนี้');
  }

  return { init, openLogin, openConsole, toast, user };
})();
