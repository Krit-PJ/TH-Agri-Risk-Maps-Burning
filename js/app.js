/* ตัวควบคุมหลักของระบบ */
const App = (() => {
  const el = id => document.getElementById(id);
  const fmt = n => Number(n || 0).toLocaleString('th-TH');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** ข้อความอธิบายตัวเลขหลังชื่อจังหวัด (v3.13) */
  const hsTitle = p => p.fyCount !== null && p.fyCount !== undefined ? `จุดความร้อนพื้นที่เกษตร ปีงบประมาณ ${p.fiscalYear} (1 ต.ค. ${p.fiscalYear - 1} – 30 ก.ย. ${p.fiscalYear}) ถึง ${Geo.thaiDate(p.last)} · สะสมทุกปี ${Number(p.count).toLocaleString('th-TH')} จุด` : 'จุดความร้อนพื้นที่เกษตรสะสมทุกปีที่มีข้อมูล';
  let available = [];            // จังหวัดที่มีข้อมูล HS [{code,name,count,first,last}]
  let provFC = null;             // ขอบเขตจังหวัดทั้งประเทศ
  let current = null;            // { code, name, last, ... }
  let appliedRange = null;
  let loadToken = 0;

  /* ============================ boot ============================ */
  async function init() {
    MapModule.init();
    try { Dashboard.init(); } catch (err) { console.warn('[Dashboard]', err); }
    renderLinks();
    renderRiskCriteria();
    el('footer-year').textContent = new Date().getFullYear() + 543;
    initPanels();
    initSidebarToggle();
    populateLands();
    bindProvinceControls();
    bindPrint();
    await Admin.init({
      currentProvince: () => current?.code || '',
      onDataChanged: code => refreshAfterDataChange(code),
      onSettingsChanged: () => { loadSettings(); MapModule.clearRiskCache(); refreshAfterDataChange(''); }
    });
    // เข้าสู่ระบบ/ออกจากระบบ: โหลดระดับความเสี่ยงใหม่ (ผู้ดูแลเห็นรายละเอียดคะแนนและแนวโน้ม)
    document.addEventListener('agri-risk:auth-changed', () => {
      renderMultiPicker();
      if (current?.multi && !isNationalUser()) { Admin.toast('การแสดงหลายจังหวัดใช้ได้เฉพาะ Super Admin / Mini Super Admin', 'error'); go(''); return; }
      if (current) applyCurrent();
    });
    initCounter();
    await loadSettings();
    provFC = await Geo.provinces();
    await loadAvailable();
    window.addEventListener('hashchange', routeFromHash);
    routeFromHash();
  }

  function renderLinks() {
    const icon = '<svg class="h-3.5 w-3.5 opacity-70" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>';
    const team = '<svg class="h-3.5 w-3.5 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
    const attrs = l => l.internal ? '' : ' target="_blank" rel="noopener noreferrer"';
    el('ext-links').innerHTML = CONFIG.LINKS.map(l => `<a class="hdr-link" href="${l.url}"${attrs(l)} title="${l.title}">${l.internal ? team : ''}${l.label}${l.internal ? '' : icon}</a>`).join('');
    el('links-dropdown').innerHTML = CONFIG.LINKS.map(l => `<a class="dropdown-item" href="${l.url}"${attrs(l)}><span class="font-semibold">${l.label}</span><span class="block text-xs text-ink-soft">${l.title}</span></a>`).join('');
    el('btn-links-menu').addEventListener('click', e => { e.stopPropagation(); const open = el('links-dropdown').classList.toggle('hidden') === false; el('btn-links-menu').setAttribute('aria-expanded', String(open)); });
    document.addEventListener('click', () => el('links-dropdown').classList.add('hidden'));
  }
  function renderRiskCriteria() {
    el('risk-criteria').innerHTML = CONFIG.RISK_LEVELS.slice().reverse().map(l => `<li class="flex items-center gap-2"><span class="risk-dot" style="background:${l.color}"></span><strong class="w-16 shrink-0">${l.label}</strong><span class="text-ink-soft">${l.desc}</span></li>`).join('');
  }
  async function loadSettings() {
    if (!Api.configured()) return;
    try {
      const r = await Api.get('settings'); const a = el('risk-guide-link');
      a.href = r.settings.guideUrl || CONFIG.GUIDE_PDF; a.classList.remove('hidden');
      MapModule.setDataStart(r.settings.dataFirst || ''); MapModule.setDataMonths(r.settings.dataMonths || []);
    } catch { }
  }

  /* ============================ visitor counter ============================ */
  async function initCounter() {
    if (!Api.configured()) return;
    let action = 'counter';
    try { if (!sessionStorage.getItem('agri-risk-visited')) { action = 'hit'; sessionStorage.setItem('agri-risk-visited', '1'); } } catch { action = 'hit'; }
    try {
      const r = await Api.get(action);
      el('counter-total').textContent = fmt(r.counter.total);
      el('counter-today').textContent = fmt(r.counter.today);
    } catch (err) { console.warn('[Counter]', err.message); }
  }

  /* ============================ national ============================ */
  async function loadAvailable() {
    available = [];
    if (Api.configured()) {
      // v3.13: ตัวเลขในรายการ = HS พื้นที่เกษตรของปีงบประมาณปัจจุบัน (fyCount · Backend ขึ้นปีงบใหม่เองทุก 1 ต.ค.) · ไม่มี fyCount = ยอดสะสมเดิม
      // เรียงตามรหัสจังหวัด รหัสซ้ำเรียงตามชื่อ (ตัวอักษรไทย)
      try { available = (await Api.get('provinces')).provinces.map(p => Object.assign(p, { hs: p.fyCount ?? p.count })).sort((a, b) => String(a.code).localeCompare(String(b.code)) || String(a.name).localeCompare(String(b.name), 'th')); }
      catch (err) { console.warn(err); Admin.toast('เชื่อมต่อฐานข้อมูลไม่สำเร็จ: ' + err.message, 'error'); }
    }
    renderProvinceList(); renderMultiPicker();
    const latest = available.map(p => p.last).sort().pop();
    el('last-updated').textContent = `ข้อมูลล่าสุด: ${latest ? Geo.thaiDate(latest) : '-'}`;
  }
  function renderProvinceList() {
    const q = Geo.clean(el('province-search').value);
    const list = available.filter(p => !q || Geo.clean(p.name).includes(q));
    el('province-list').innerHTML = list.length ? list.map(p => `<li><button type="button" class="prov-item" data-code="${p.code}">
        <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-sm font-semibold text-slate-600">${p.code}</span>
        <span class="min-w-0"><span class="block truncate font-semibold">${p.name}</span><span class="block text-xs text-ink-soft">ล่าสุด ${Geo.thaiDate(p.last)}</span></span>
        <span class="prov-count" title="${esc(hsTitle(p))}">${fmt(p.hs)}</span></button></li>`).join('')
      : `<li class="px-3 py-8 text-center text-sm leading-relaxed text-ink-soft">${!Api.configured() ? 'ยังไม่ได้เชื่อมต่อฐานข้อมูล<br>ผู้ดูแลระบบตั้งค่า API_URL ใน js/config.js' : available.length ? 'ไม่พบจังหวัดที่ค้นหา' : 'ยังไม่มีจังหวัดที่นำเข้าข้อมูล HS<br>ผู้ดูแลจังหวัดเข้าสู่ระบบเพื่อนำเข้าข้อมูล'}</li>`;
    el('province-list-foot').textContent = `มีข้อมูล HS ${available.length} จาก 77 จังหวัด`;
    const fy = available.find(p => p.fyCount !== null && p.fyCount !== undefined)?.fiscalYear;
    el('province-list-note').textContent = fy ? `ตัวเลข = จุดความร้อนพื้นที่เกษตร ปีงบประมาณ ${fy} (ต.ค. ${String(fy - 1).slice(-2)} – ก.ย. ${String(fy).slice(-2)}) ถึงข้อมูลล่าสุด · ขึ้นปีงบใหม่อัตโนมัติทุก 1 ต.ค.` : (available.length ? 'ตัวเลข = จุดความร้อนพื้นที่เกษตรสะสมทุกปีที่มีข้อมูล' : '');
    el('province-list').querySelectorAll('[data-code]').forEach(b => {
      b.addEventListener('click', () => go(b.dataset.code));
      b.addEventListener('mouseenter', () => MapModule.highlightProvince(b.dataset.code, true));
      b.addEventListener('mouseleave', () => MapModule.highlightProvince(b.dataset.code, false));
    });
  }
  function showNationalView() {
    loadToken++;
    current = null; appliedRange = null;
    document.body.dataset.mode = 'national';
    el('national-panel').classList.remove('hidden'); el('province-panel').classList.add('hidden');
    el('right-panel').classList.add('hidden'); el('period-bar').classList.add('hidden');
    el('btn-print').classList.add('hidden'); el('map-legend').classList.add('hidden'); el('crop-bar').classList.add('hidden');
    el('mobile-toggle-left').textContent = 'รายการจังหวัด'; el('mobile-toggle-right').classList.add('hidden');
    el('header-province').textContent = '';
    const bc = backCtl?.getContainer(); if (bc) bc.innerHTML = '';   // v3.14 ซ่อนปุ่มกลับบนแผนที่ในโหมดประเทศ
    el('map-hint').classList.remove('hidden');
    el('map-hint').textContent = available.length ? 'เลือกจังหวัดที่มีข้อมูลจุดความร้อน เพื่อเปิดแผนที่ความเสี่ยงและรายงาน' : 'ยังไม่มีจังหวัดที่มีข้อมูลจุดความร้อน';
    document.title = 'Agri-Risk Map Burning | ระบบเฝ้าระวังความเสี่ยงการเผาในพื้นที่เกษตร';
    setTimeout(() => { MapModule.invalidate(); MapModule.showNational(provFC, available, { onSelect: go, onHover: (code, on) => el('province-list').querySelector(`[data-code="${code}"]`)?.classList.toggle('is-hover', on) }); }, 30);
  }

  /* ============================ v3.17 แสดงหลายจังหวัด (Super Admin / Mini Super Admin) ============================ */
  const isNationalUser = () => ['superadmin', 'minisuper'].includes(Api.session()?.user?.role);
  const multiSel = new Set();
  let returnMulti = null, pendingDistrict = '';
  function renderMultiPicker() {
    const box = el('multi-list'); if (!box) return;
    box.innerHTML = available.map(p => `<label class="flex min-w-0 cursor-pointer items-center gap-1.5"><input type="checkbox" value="${p.code}"${multiSel.has(p.code) ? ' checked' : ''}/><span class="truncate">${esc(p.name)}</span></label>`).join('');
    box.querySelectorAll('input').forEach(i => i.addEventListener('change', () => { if (i.checked) multiSel.add(i.value); else multiSel.delete(i.value); syncMultiBtn(); }));
    syncMultiBtn();
  }
  function syncMultiBtn() {
    const b = el('btn-multi-open'); if (!b) return;
    const n = multiSel.size; b.disabled = !n;
    b.textContent = !n ? 'แสดงแผนที่' : n === available.length && n > 1 ? `แสดงทุกจังหวัด (${n})` : `แสดงแผนที่ ${n} จังหวัด`;
  }
  function bindMultiPicker() {
    el('btn-multi-all')?.addEventListener('click', () => { available.forEach(p => multiSel.add(p.code)); renderMultiPicker(); });
    el('btn-multi-clear')?.addEventListener('click', () => { multiSel.clear(); renderMultiPicker(); });
    el('btn-multi-open')?.addEventListener('click', () => {
      const codes = [...multiSel].sort();
      if (codes.length === 1) go(codes[0]);
      else if (codes.length > 1) { closePanels(); location.hash = `pp=${codes.length === available.length ? 'all' : codes.join(',')}`; }
    });
  }
  const multiLabel = (infos, all) => all ? `ทุกจังหวัดที่มีข้อมูล (${infos.length} จังหวัด)` : infos.length <= 4 ? infos.map(p => p.name).join(' · ') : `${infos.length} จังหวัด (${infos.slice(0, 3).map(p => p.name).join(' · ')} …)`;
  function mergeBundles(bundles) {
    return {
      province: { type: 'FeatureCollection', features: bundles.map(b => b.province) },
      district: { type: 'FeatureCollection', features: bundles.flatMap(b => b.district.features) },
      subdistrict: { type: 'FeatureCollection', features: bundles.flatMap(b => b.subdistrict.features) }
    };
  }
  /** จุดความร้อนรายจังหวัด → รวมเป็นชุดเดียว (ผูกรหัสอำเภอ/ตำบลกับขอบเขตของจังหวัดนั้น แล้วระบุ __pCode) */
  function mergeHotspots(parts) {
    return { type: 'FeatureCollection', features: parts.flatMap(({ c, bundle, hs }) => Geo.buildHotspots(hs, bundle).features.map(f => { f.properties.__pCode = c; return f; })) };
  }
  const hsCache = new Map();   // v3.17 จุดความร้อนรายจังหวัด (จังหวัด|ประเภทพื้นที่) — กลับมาภาพรวมหลายจังหวัดได้เร็ว · ล้างเมื่อข้อมูลเปลี่ยน
  async function fetchMultiParts(codes, bundles, token) {
    let done = 0;
    const label = () => `กำลังโหลดข้อมูล ${codes.length} จังหวัด… (${done}/${codes.length})`;
    setLoading(true, label());
    return Promise.all(codes.map(async (c, i) => {
      const key = `${c}|${currentLand()}`;
      if (!hsCache.has(key)) hsCache.set(key, Api.get('hotspots', { province: c, land: currentLand() }).catch(err => { hsCache.delete(key); throw err; }));
      const [bundle, hs] = await Promise.all([bundles?.[i] || Geo.provinceBundle(c), hsCache.get(key)]);
      done++; if (token === loadToken) setLoading(true, label());
      return { c, bundle, hs };
    }));
  }
  async function openMulti(codes, all) {
    const token = ++loadToken;
    const infos = codes.map(c => available.find(p => p.code === c));
    try {
      const parts = await fetchMultiParts(codes, null, token);
      if (token !== loadToken) return;
      const bundle = mergeBundles(parts.map(p => p.bundle)), hotspots = mergeHotspots(parts);
      current = { code: '', multi: codes, all, hash: location.hash.slice(1), name: multiLabel(infos, all), names: infos.map(p => p.name), last: infos.map(p => p.last).sort().pop(), bundle, bundles: parts.map(p => p.bundle) };
      MapModule.setMulti(bundle, hotspots, codes);
      showAnalysisUI();
      populateDistricts(bundle); populateCrops(hotspots);
      setupPeriod(hotspots);
      MapModule.invalidate();
      applyCurrent();
    } catch (err) {
      console.error(err); Admin.toast('โหลดข้อมูลหลายจังหวัดไม่สำเร็จ: ' + err.message, 'error');
      if (token === loadToken) location.hash = '';
    } finally { if (token === loadToken) setLoading(false); }
  }
  /** ส่วนแสดงผลร่วม: จังหวัดเดียว / หลายจังหวัด */
  function showAnalysisUI() {
    const multi = !!current.multi;
    document.body.dataset.mode = 'province';
    el('national-panel').classList.add('hidden'); el('province-panel').classList.remove('hidden');
    el('right-panel').classList.remove('hidden'); el('period-bar').classList.remove('hidden');
    el('btn-print').classList.remove('hidden'); el('map-hint').classList.add('hidden');
    el('mobile-toggle-left').textContent = 'ชั้นข้อมูล'; el('mobile-toggle-right').classList.remove('hidden');
    el('header-province').textContent = multi ? ` — ${current.name}` : ` — จังหวัด${current.name}`;
    el('province-title-label').textContent = multi ? 'พื้นที่' : 'จังหวัด';
    el('province-title').textContent = current.name;
    el('btn-back-label').textContent = current.fromMulti ? 'กลับภาพรวมหลายจังหวัด' : 'เปลี่ยนจังหวัด';
    el('area-filters').classList.toggle('hidden', multi); el('multi-hint').classList.toggle('hidden', !multi);
    document.title = `${multi ? current.name : 'จังหวัด' + current.name} | Agri-Risk Map Burning`;
  }

  /* ============================ routing ============================ */
  function go(code) { closePanels(); location.hash = code ? `p=${code}` : ''; }
  function routeFromHash() {
    const mm = location.hash.match(/pp=(all|[\d,]+)/);
    if (mm) {
      if (!isNationalUser()) { Admin.toast('การแสดงหลายจังหวัดใช้ได้เฉพาะ Super Admin / Mini Super Admin — กรุณาเข้าสู่ระบบ', 'error'); showNationalView(); return; }
      const all = mm[1] === 'all', codes = all ? available.map(p => p.code) : [...new Set(mm[1].split(','))].filter(c => available.some(p => p.code === c)).sort();
      if (codes.length > 1) { codes.forEach(c => multiSel.add(c)); renderMultiPicker(); openMulti(codes, all); return; }
      if (codes.length === 1) { location.hash = `p=${codes[0]}`; return; }
      showNationalView(); return;
    }
    const code = (location.hash.match(/p=(\d{2})/) || [])[1];
    if (code && available.some(p => p.code === code)) openProvince(code);
    else { if (code && Api.configured()) Admin.toast('จังหวัดนี้ยังไม่มีข้อมูลจุดความร้อน', 'error'); showNationalView(); }
  }

  /* ============================ province ============================ */
  async function openProvince(code) {
    const token = ++loadToken;
    const info = available.find(p => p.code === code);
    setLoading(true, `กำลังโหลดข้อมูลจังหวัด${info.name}…`);
    try {
      const [bundle, hs] = await Promise.all([Geo.provinceBundle(code), Api.get('hotspots', { province: code, land: currentLand() })]);
      if (token !== loadToken) return;
      const hotspots = Geo.buildHotspots(hs, bundle);
      const fromMulti = returnMulti && isNationalUser() ? returnMulti : null, pick = pendingDistrict;
      returnMulti = null; pendingDistrict = '';
      current = { ...info, bundle, fromMulti };
      MapModule.setProvince(bundle, hotspots, code);
      showAnalysisUI();
      populateDistricts(bundle); populateCrops(hotspots);
      if (pick && el('filter-district').querySelector(`option[value="${pick}"]`)) { el('filter-district').value = pick; populateSubdistricts(); }
      setupPeriod(hotspots);
      MapModule.invalidate();
      applyCurrent();
    } catch (err) {
      console.error(err); Admin.toast('โหลดข้อมูลจังหวัดไม่สำเร็จ: ' + err.message, 'error');
      if (token === loadToken) { location.hash = ''; }
    } finally { if (token === loadToken) setLoading(false); }
  }
  /* v3.21 ประเภทพื้นที่เลือกได้ 1 ประเภทหรือมากกว่า — ค่าเริ่มต้น = พื้นที่เกษตร (เหมือนเดิม)
   * ค่าที่ส่ง Backend: ประเภทเดียว = ชื่อเดิม · หลายประเภท = เรียงตาม CONFIG.LAND_TYPES คั่นด้วย , · ครบทุกประเภท = ALL */
  let landSel = new Set([CONFIG.DEFAULT_LAND]), landTimer = null;
  function currentLand() {
    const a = CONFIG.LAND_TYPES.filter(l => landSel.has(l));
    return !a.length ? CONFIG.DEFAULT_LAND : a.length === CONFIG.LAND_TYPES.length ? 'ALL' : a.join(',');
  }
  /** เปลี่ยนประเภทพื้นที่: โหลดจุดความร้อนของประเภทที่เลือกใหม่ (คงช่วงเวลา/อำเภอที่เลือกไว้) แล้วประเมินใหม่ */
  async function changeLand() {
    if (!current) return;
    const token = ++loadToken, code = current.code;
    if (current.multi) {   // v3.17 หลายจังหวัด: โหลดจุดของประเภทพื้นที่ใหม่ทุกจังหวัด (ใช้ขอบเขตเดิม)
      try {
        const parts = await fetchMultiParts(current.multi, current.bundles, token);
        if (token !== loadToken) return;
        const hotspots = mergeHotspots(parts);
        MapModule.setMulti(current.bundle, hotspots, current.multi);
        const crop = el('filter-crop').value; populateCrops(hotspots);
        if (crop && el('filter-crop').querySelector(`option[value="${crop}"]`)) el('filter-crop').value = crop;
        await applyCurrent();
      } catch (err) { Admin.toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error'); }
      finally { if (token === loadToken) setLoading(false); }
      return;
    }
    setLoading(true, `กำลังโหลดจุดความร้อน (${landShort(currentLand())})…`);
    try {
      const hs = await Api.get('hotspots', { province: code, land: currentLand() });
      if (token !== loadToken) return;
      const hotspots = Geo.buildHotspots(hs, current.bundle);
      MapModule.setProvince(current.bundle, hotspots, code);
      const crop = el('filter-crop').value; populateCrops(hotspots);
      if (crop && el('filter-crop').querySelector(`option[value="${crop}"]`)) el('filter-crop').value = crop;
      await applyCurrent();
    } catch (err) { Admin.toast('โหลดข้อมูลไม่สำเร็จ: ' + err.message, 'error'); }
    finally { if (token === loadToken) setLoading(false); }
  }
  /** ข้อความประเภทพื้นที่ (สถานะ/รายงาน): ทุกประเภท · ชื่อเดียว · หลายชื่อคั่นด้วย , */
  const landLabel = l => l === 'ALL' ? 'ทุกประเภทพื้นที่' : String(l).split(',').join(', ');
  /** ข้อความสั้นบนปุ่ม */
  const landShort = l => { if (l === 'ALL') return 'ทุกประเภทพื้นที่'; const a = String(l).split(','); return a.length <= 2 ? a.join(' + ') : `${a.length} ประเภทพื้นที่`; };
  function populateLands() {
    const box = el('land-options'); if (!box || box.childElementCount) return;
    box.innerHTML = CONFIG.LAND_TYPES.map((l, i) => `<label class="land-opt"><input type="checkbox" value="${l}" id="land-${i}"${landSel.has(l) ? ' checked' : ''}><span>${l}${l === CONFIG.DEFAULT_LAND ? ' <em>(ค่าเริ่มต้น)</em>' : ''}</span></label>`).join('');
    renderLandButton();
  }
  function renderLandButton() {
    const v = currentLand(), t = el('land-btn-text');
    if (t) { t.textContent = landShort(v); el('land-btn').title = `ประเภทพื้นที่: ${landLabel(v)}`; }
    el('land-btn')?.classList.toggle('is-custom', v !== CONFIG.DEFAULT_LAND);
    el('land-options')?.querySelectorAll('input').forEach(c => { c.checked = landSel.has(c.value); });
  }
  /** ตั้งค่าประเภทพื้นที่ (Set/Array) แล้วโหลดใหม่ถ้าค่าเปลี่ยน — หน่วง 0.6 วินาทีให้ติ๊กหลายช่องติดกันได้โดยโหลดครั้งเดียว */
  function setLands(list, { now = false } = {}) {
    const before = currentLand();
    landSel = new Set(list.length ? list : [CONFIG.DEFAULT_LAND]);
    renderLandButton();
    if (currentLand() === before || !current) return;
    clearTimeout(landTimer);
    if (now) changeLand(); else landTimer = setTimeout(changeLand, 600);
  }
  function toggleLandPanel(open) {
    const p = el('land-panel'), b = el('land-btn'); if (!p) return;
    const on = open ?? p.classList.contains('hidden');
    p.classList.toggle('hidden', !on); b.setAttribute('aria-expanded', String(on));
  }
  function bindLandPicker() {
    populateLands();
    el('land-btn').addEventListener('click', () => toggleLandPanel());
    el('land-options').addEventListener('change', e => {
      const c = e.target; if (c.type !== 'checkbox') return;
      const next = new Set(landSel); c.checked ? next.add(c.value) : next.delete(c.value);
      if (!next.size) {   // ต้องเลือกอย่างน้อย 1 ประเภท
        c.checked = true; const h = el('land-hint'); h.classList.add('is-warn'); setTimeout(() => h.classList.remove('is-warn'), 1600); return;
      }
      setLands([...next]);
    });
    el('land-panel').addEventListener('click', e => {
      const q = e.target.closest('[data-land-quick]'); if (!q) return;
      setLands(q.dataset.landQuick === 'all' ? CONFIG.LAND_TYPES.slice() : [CONFIG.DEFAULT_LAND]);
    });
    document.addEventListener('click', e => { if (!e.target.closest('#land-picker')) toggleLandPanel(false); });
    el('land-picker').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); toggleLandPanel(false); el('land-btn').focus(); } });
  }
  function setLoading(on, text) { el('map-loading').classList.toggle('hidden', !on); el('map-loading').classList.toggle('grid', on); if (text) el('map-loading-text').textContent = text; }

  function populateDistricts(bundle) {
    const sel = el('filter-district');
    const list = bundle.district.features.map(f => f.properties).sort((a, b) => a.amp_th.localeCompare(b.amp_th, 'th'));
    sel.innerHTML = '<option value="">ทุกอำเภอ</option>' + list.map(p => `<option value="${p.amp_code}">${p.amp_th}</option>`).join('');
    populateSubdistricts();
  }
  function populateSubdistricts() {
    const d = el('filter-district').value, sel = el('filter-subdistrict');
    const list = d ? current.bundle.subdistrict.features.map(f => f.properties).filter(p => p.amp_code === d).sort((a, b) => a.tam_th.localeCompare(b.tam_th, 'th')) : [];
    sel.innerHTML = d ? '<option value="">ทุกตำบล</option>' + list.map(p => `<option value="${p.tam_code}">${p.tam_th}</option>`).join('') : '<option value="">เลือกอำเภอก่อน</option>';
    sel.disabled = !d;
  }
  function populateCrops(fc) {
    const present = new Set(fc.features.map(f => f.properties.__crop));
    el('filter-crop').innerHTML = '<option value="">ทุกชนิดพืช</option>' + CONFIG.PLANT_TYPES.filter(p => present.has(p)).map(p => `<option value="${p}">${p}</option>`).join('');
  }

  /* ---------- period (v3.14): ค่าเริ่มต้น = ปีงบประมาณปัจจุบัน (ต.ค.–ก.ย. ของวันนี้ ตรงกับตัวเลขในรายการจังหวัด) ขึ้นปีงบใหม่เองทุก 1 ต.ค.
   * เลือกปีงบ หรือกำหนดเดือน/ปีเอง → มีผลทันที (ไม่ต้องกดปุ่ม) และช่องปีงบกับช่องเดือน/ปีปรับตามกัน ---------- */
  function setupPeriod(fc) {
    const now = new Date(), today = { year: now.getFullYear() + 543, month: now.getMonth() + 1 }, todayYM = Geo.ymIndex(today.year, today.month);
    const yms = fc.features.map(f => f.properties.__ym);
    const maxYM = yms.length ? Math.max(...yms) : todayYM;
    const minYM = yms.length ? Math.min(...yms) : maxYM;
    const latest = Geo.ymFromIndex(maxYM), first = Geo.ymFromIndex(minYM);
    const curFy = Math.max(Geo.seasonOf(today.year, today.month), Geo.seasonOf(latest.year, latest.month)), firstFy = Geo.seasonOf(first.year, first.month);
    const lastYM = Math.max(maxYM, Math.min(todayYM, Geo.ymIndex(curFy, 9)));   // เดือนสุดท้ายที่เลือกได้ = เดือนปัจจุบัน (หรือเดือนล่าสุดของข้อมูล)
    const years = []; for (let y = Math.min(first.year, Geo.seasonOf(first.year, first.month) - 1); y <= Geo.ymFromIndex(lastYM).year; y++) years.push(y);
    const mOpts = CONFIG.MONTH_SHORT.slice(1).map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
    const yOpts = years.slice().reverse().map(y => `<option value="${y}">${y}</option>`).join('');   // v3.9.1: ปีล่าสุดอยู่บนสุด
    ['range-start-month', 'range-end-month'].forEach(id => { el(id).innerHTML = mOpts; });
    ['range-start-year', 'range-end-year'].forEach(id => { el(id).innerHTML = yOpts; });
    const ongoing = Geo.ymIndex(curFy, 9) > lastYM;
    if (el('range-fy')) {
      const fys = []; for (let y = curFy; y >= firstFy; y--) fys.push(y);
      el('range-fy').innerHTML = fys.map(y => `<option value="${y}">${y} (ต.ค. ${String(y - 1).slice(2)} – ก.ย. ${String(y).slice(2)})${y === curFy && ongoing ? ' · ถึงปัจจุบัน' : ''}</option>`).join('') + '<option value="">กำหนดเอง</option>';
      el('range-fy').value = String(curFy);
    }
    current.fyLatest = { season: curFy, lastYM };
    fyRange(curFy);
    appliedRange = readRange();
    current.defaultRange = { ...appliedRange };
  }
  /** ช่วงของปีงบประมาณ fy: ต.ค. (fy−1) – ก.ย. fy · ปีงบที่ยังไม่จบตัดที่เดือนปัจจุบัน */
  function fyRange(fy) {
    const lastYM = current?.fyLatest?.lastYM;
    if (lastYM && Geo.ymIndex(fy, 9) > lastYM) { const e = Geo.ymFromIndex(lastYM); setRangeUI(fy - 1, 10, e.year, e.month); }
    else setRangeUI(fy - 1, 10, fy, 9);
  }
  /** ใช้ช่วงที่เลือกทันที (หน่วงเล็กน้อย เผื่อผู้ใช้เปลี่ยนหลายช่องติดกัน) */
  let periodTimer = null;
  function applyPeriodSoon() {
    clearTimeout(periodTimer);
    el('timeline-status').textContent = `กำลังแสดง HS สะสม ${Geo.periodText(readRange())}…`;
    periodTimer = setTimeout(() => { appliedRange = readRange(); const r = appliedRange; setRangeUI(r.startYear, r.startMonth, r.endYear, r.endMonth); syncFySelect(); applyCurrent(); }, 250);
  }
  function syncFySelect() {
    if (!el('range-fy')) return;
    // ช่วง ต.ค. (fy−1) – ก.ย. fy (หรือถึงเดือนปัจจุบันของปีงบที่ยังไม่จบ) = ปีงบ fy · อื่น ๆ = กำหนดเอง
    const r = readRange(), fyN = r.startYear + 1, endYM = Geo.ymIndex(r.endYear, r.endMonth);
    const isFy = r.startMonth === 10 && (endYM === Geo.ymIndex(fyN, 9) || (endYM === current?.fyLatest?.lastYM && endYM < Geo.ymIndex(fyN, 9) && endYM >= Geo.ymIndex(fyN - 1, 10)));
    const fy = isFy ? String(fyN) : '';
    el('range-fy').value = [...el('range-fy').options].some(o => o.value === fy) ? fy : '';
  }
  function setRangeUI(sy, sm, ey, em) { el('range-start-year').value = sy; el('range-start-month').value = sm; el('range-end-year').value = ey; el('range-end-month').value = em; }
  function readRange() {
    let s = Geo.ymIndex(el('range-start-year').value, el('range-start-month').value), e = Geo.ymIndex(el('range-end-year').value, el('range-end-month').value);
    if (s > e) [s, e] = [e, s];
    const a = Geo.ymFromIndex(s), b = Geo.ymFromIndex(e);
    return { startYear: a.year, startMonth: a.month, endYear: b.year, endMonth: b.month, startYM: s, endYM: e };
  }

  function filterState() {
    return { district: el('filter-district').value, subdistrict: el('filter-subdistrict').value, crop: el('filter-crop').value, land: currentLand(), ...appliedRange };
  }
  let applySeq = 0;
  async function applyCurrent() {
    if (!current) return;
    const seq = ++applySeq, crop = el('filter-crop').value;
    el('timeline-status').textContent = `HS สะสม ${Geo.periodText(appliedRange)} · กำลังประเมินระดับความเสี่ยง…`;
    const pending = MapModule.applyFilter(filterState());
    renderScope();
    const info = await pending;
    if (seq !== applySeq || info.stale) return;
    current.seasons = info.seasons; current.risk = info.risk;
    Dashboard.refresh(); renderScope();
    renderCropBar();
    const riskText = info.error ? ` · ประเมินระดับความเสี่ยงไม่สำเร็จ: ${info.error}` : info.basis ? ` · ระดับความเสี่ยง: ${info.basis}` : '';
    el('timeline-status').textContent = `HS สะสม ${Geo.periodText(appliedRange)} · ${landLabel(currentLand())}${crop ? ` · ชนิดพืช: ${crop}` : ''}${riskText}`;
    // v3.22 คำอธิบายเกณฑ์ในแถบซ้ายตามสูตรที่ใช้จริง (ค่าเริ่มต้น ABRI-ALL)
    const full = MapModule.riskBasisText(false); if (full && el('risk-method-note')) el('risk-method-note').textContent = full;
  }
  function scopeText() {
    if (current.multi) return current.all ? `ทุกจังหวัดที่มีข้อมูล (${current.multi.length} จังหวัด)` : current.names.length <= 6 ? current.names.join(' · ') : `${current.multi.length} จังหวัด (${current.names.slice(0, 3).join(' · ')} …)`;
    const d = el('filter-district'), t = el('filter-subdistrict');
    if (t.value) return `ตำบล${t.selectedOptions[0].text} อำเภอ${d.selectedOptions[0].text} จังหวัด${current.name}`;
    if (d.value) return `อำเภอ${d.selectedOptions[0].text} จังหวัด${current.name}`;
    return `ทั้งจังหวัด${current.name}`;
  }

  function bindProvinceControls() {
    el('province-search').addEventListener('input', renderProvinceList);
    el('btn-back-national').addEventListener('click', () => { if (current?.fromMulti) { closePanels(); location.hash = current.fromMulti; } else go(''); });
    bindMultiPicker();
    el('filter-district').addEventListener('change', () => { populateSubdistricts(); applyCurrent(); });
    el('filter-subdistrict').addEventListener('change', applyCurrent);
    el('filter-crop').addEventListener('change', applyCurrent);
    bindLandPicker();
    el('btn-reset-filter').addEventListener('click', () => {
      el('filter-district').value = ''; populateSubdistricts(); el('filter-crop').value = '';
      if (current?.defaultRange) { const r = current.defaultRange; setRangeUI(r.startYear, r.startMonth, r.endYear, r.endMonth); appliedRange = { ...r }; syncFySelect(); }
      if (currentLand() !== CONFIG.DEFAULT_LAND) { toggleLandPanel(false); setLands([CONFIG.DEFAULT_LAND], { now: true }); } else applyCurrent();
    });
    // v3.14: เลือกปีงบ → ช่องเดือน/ปีเปลี่ยนตาม และแสดงข้อมูลทันที · เปลี่ยนเดือน/ปีเอง → ช่องปีงบปรับตาม (หรือ "กำหนดเอง") และแสดงข้อมูลทันที
    el('range-fy')?.addEventListener('change', () => {
      const fy = Number(el('range-fy').value); if (!fy || !current?.fyLatest) return;
      fyRange(fy); applyPeriodSoon();
    });
    ['range-start-month', 'range-start-year', 'range-end-month', 'range-end-year'].forEach(id => el(id).addEventListener('change', () => { syncFySelect(); applyPeriodSoon(); }));
    // v3.14 คลิกพื้นที่บนแผนที่ หรือแถวในตารางเปรียบเทียบ: อำเภอ → เลือกอำเภอ (ดูรายตำบล) · ตำบล → เลือก/ยกเลิกตำบล
    document.addEventListener('agri-risk:area-click', e => {
      const { level, code } = e.detail;
      if (current?.multi) {   // v3.17 หลายจังหวัด: คลิกอำเภอ/แถวจังหวัด → เปิดจังหวัดนั้น (เลือกอำเภอที่คลิก) · ปุ่มกลับพากลับมาภาพรวมหลายจังหวัด
        const prov = level === 'province' ? code : String(code).slice(0, 2);
        if (!available.some(p => p.code === prov)) return;
        returnMulti = current.hash; pendingDistrict = level === 'district' ? code : '';
        go(prov); return;
      }
      if (level === 'district') {
        if (el('filter-district').value === code) return;
        el('filter-district').value = code; populateSubdistricts(); applyCurrent();
      } else if (level === 'subdistrict') {
        const t = el('filter-subdistrict'); if (![...t.options].some(o => o.value === code)) return;
        t.value = t.value === code ? '' : code; applyCurrent();
      }
    });
    // v3.14 กลับขึ้นหนึ่งระดับ: ตำบล → อำเภอ → ภาพรวมจังหวัด (ปุ่มบนแผนที่ ปุ่มในแถบพื้นที่ที่เลือก หรือ Esc)
    document.addEventListener('click', e => { if (e.target.closest('[data-scope-up]')) scopeUp(); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !current || document.querySelector('.modal:not(.hidden)') || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
      if (el('filter-district').value || el('filter-subdistrict').value) scopeUp();
    });
  }
  function scopeUp() {
    if (el('filter-subdistrict').value) el('filter-subdistrict').value = '';
    else if (el('filter-district').value) { el('filter-district').value = ''; populateSubdistricts(); }
    else { if (current?.fromMulti) { closePanels(); location.hash = current.fromMulti; } return; }
    applyCurrent();
  }
  /** v3.14 ปุ่มกลับบนแผนที่ (แสดงเมื่อเลือกอำเภอ/ตำบล): ตำบล → ภาพรวมอำเภอ · อำเภอ → ภาพรวมจังหวัด (กด Esc ได้เช่นกัน) */
  let backCtl = null;
  function renderScope() {
    if (!current) return;
    const d = el('filter-district'), t = el('filter-subdistrict');
    const dName = d.value ? d.selectedOptions[0].text : '';
    const upLabel = current.multi ? '' : t.value ? `ภาพรวมอำเภอ${dName}` : d.value ? `ภาพรวมจังหวัด${current.name}` : current.fromMulti ? 'ภาพรวมหลายจังหวัด' : '';
    const map = MapModule.map();
    if (map && !backCtl) {
      backCtl = L.control({ position: 'topleft' });
      backCtl.onAdd = () => { const div = L.DomUtil.create('div', 'map-back'); L.DomEvent.disableClickPropagation(div); return div; };
      backCtl.addTo(map);
    }
    const box = backCtl?.getContainer();
    if (box) box.innerHTML = upLabel ? `<button type="button" class="map-back-btn" data-scope-up title="กลับ (Esc)">← ${esc(upLabel)}</button>` : '';
  }


  async function refreshAfterDataChange(code) {
    MapModule.clearRiskCache(); hsCache.clear();
    await loadAvailable();
    if (current?.multi) { if (!code || current.multi.includes(code)) routeFromHash(); }
    else if (current && (!code || code === current.code)) {
      if (available.some(p => p.code === current.code)) openProvince(current.code); else go('');
    } else if (!current) showNationalView();
  }

  /* ============================ print ============================ */
  function printCtx() { return { province: current, multi: !!current.multi, scopeText: scopeText(), periodText: Geo.periodText(appliedRange), seasons: current.seasons || [], risk: current.risk || null, land: landLabel(currentLand()), basis: MapModule.riskBasisText(false) }; }
  function bindPrint() {
    el('btn-print').addEventListener('click', async () => {
      if (!current) return;
      const b = el('btn-print'); b.disabled = true;
      try { await Report.print(printCtx()); } finally { b.disabled = false; }
    });
    window.addEventListener('beforeprint', () => { if (current && document.body.dataset.printing !== '1') Report.build(printCtx()); });
  }

  /* ============================ panels (desktop/mobile) ============================ */
  function initPanels() {
    const left = el('left-panel'), right = el('right-panel'), overlay = el('mobile-overlay');
    const toggle = panel => { const open = !panel.classList.contains('mobile-open'); closePanels(); if (open) { panel.classList.add('mobile-open'); overlay.classList.remove('hidden'); } };
    el('mobile-toggle-left').addEventListener('click', () => toggle(left));
    el('mobile-toggle-right').addEventListener('click', () => toggle(right));
    overlay.addEventListener('click', closePanels);
    window.addEventListener('resize', () => { if (window.innerWidth >= 768) closePanels(); clearTimeout(initPanels._t); initPanels._t = setTimeout(() => { MapModule.invalidate(); fitCropBar(); }, 150); });
  }
  /* ---------- แถบซ้าย: ย่อ/ขยาย (Desktop) ---------- */
  const SIDEBAR_KEY = 'agri-risk-left-collapsed';
  function initSidebarToggle() {
    let collapsed = false;
    try { collapsed = localStorage.getItem(SIDEBAR_KEY) === '1'; } catch { }
    setSidebar(collapsed, false);
    el('btn-sidebar').addEventListener('click', () => setSidebar(!document.body.classList.contains('left-collapsed'), true));
    el('left-panel').addEventListener('transitionend', e => { if (e.target === el('left-panel')) { MapModule.invalidate(); fitCropBar(); } });
  }
  function setSidebar(collapsed, save) {
    document.body.classList.toggle('left-collapsed', collapsed);
    const label = collapsed ? 'ขยายแถบด้านซ้าย' : 'ย่อแถบด้านซ้าย';
    el('btn-sidebar').setAttribute('aria-expanded', String(!collapsed));
    el('btn-sidebar').title = label; el('btn-sidebar-label').textContent = label;
    if (save) { try { localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0'); } catch { } }
    setTimeout(MapModule.invalidate, 280);
  }

  /* ---------- แถบ icon ชนิดพืชบนแผนที่ (เชื่อมกับตัวกรองชนิดพืช) ---------- */
  function cropCounts() {
    const st = MapModule.getState(), counts = {};
    (MapModule.getData().hotspot?.features || []).forEach(f => {
      const p = f.properties;
      if (!MapModule.inRange(p) || (st.district && p.__dCode !== st.district) || (st.subdistrict && p.__sCode !== st.subdistrict)) return;
      counts[p.__crop] = (counts[p.__crop] || 0) + 1;
    });
    return counts;
  }
  function renderCropBar() {
    const bar = el('crop-bar');
    if (!current) { bar.classList.add('hidden'); return; }
    const counts = cropCounts(), selected = el('filter-crop').value;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const chip = (value, label, icon, n) => {
      const on = value === selected, off = !on && value && !n;
      return `<button type="button" class="crop-chip${on ? ' is-on' : ''}" data-crop="${value}" aria-pressed="${on}" ${off ? 'disabled' : ''} title="${value || 'ทุกชนิดพืช'}: ${fmt(n)} จุดในช่วงที่เลือก${value && on ? ' (กดอีกครั้งเพื่อยกเลิก)' : ''}">
        ${icon}<span class="crop-chip-label">${label}</span><span class="crop-chip-n">${fmt(n)}</span></button>`;
    };
    bar.innerHTML = chip('', 'ทุกชนิด', '<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>', total)
      + CONFIG.PLANT_TYPES.map(c => chip(c, CONFIG.CROP_ICONS[c].short, Geo.cropIcon(c), counts[c] || 0)).join('');
    bar.classList.remove('hidden');
    fitCropBar();
    bar.querySelectorAll('[data-crop]').forEach(b => b.addEventListener('click', () => setCrop(b.dataset.crop === selected ? '' : b.dataset.crop)));
  }
  function fitCropBar() {
    const bar = el('crop-bar'); if (bar.classList.contains('hidden')) return;
    bar.classList.remove('is-compact');
    if (bar.scrollWidth > bar.clientWidth + 1) bar.classList.add('is-compact');
  }
  function setCrop(crop) {
    const sel = el('filter-crop');
    if (crop && !sel.querySelector(`option[value="${crop}"]`)) sel.insertAdjacentHTML('beforeend', `<option value="${crop}">${crop}</option>`);
    sel.value = crop;
    applyCurrent();
  }

  function closePanels() { el('left-panel').classList.remove('mobile-open'); el('right-panel').classList.remove('mobile-open'); el('mobile-overlay').classList.add('hidden'); }

  return { init };
})();

document.addEventListener('DOMContentLoaded', () => App.init().catch(err => {
  console.error('[App] fatal:', err);
  const box = document.createElement('div');
  box.className = 'fixed inset-x-4 bottom-4 z-[4000] rounded-lg bg-red-800 p-3 text-sm text-white';
  box.textContent = 'โหลดระบบไม่สำเร็จ: ' + err.message;
  document.body.appendChild(box);
}));
