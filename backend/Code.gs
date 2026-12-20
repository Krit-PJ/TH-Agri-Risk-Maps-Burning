/**
 * TH Agri-Risk Map Burning — Backend (Google Apps Script Web App)
 * ----------------------------------------------------------------
 * ฐานข้อมูล : Google Sheet "TH Agri-Risk Map Burning V3 - Database"
 * บทบาท    : public (ผู้ใช้ทั่วไป) | admin (ระดับจังหวัด) | minisuper (ทั้งระบบ ยกเว้นจัดการสิทธิ์ Mini Super Admin) | superadmin (สิทธิ์เต็ม)
 *
 * วิธีติดตั้ง (สรุป — ดูรายละเอียดใน README.md)
 *   1) เปิด Google Sheet ฐานข้อมูล > ส่วนขยาย > Apps Script แล้ววางไฟล์นี้
 *   2) สร้างไฟล์ Secrets.gs จาก Secrets.example.gs (Admin เริ่มต้น + Super Admin) — ระบบติดตั้งชีตให้อัตโนมัติ
 *   3) ทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ > เว็บแอป
 *      ดำเนินการในฐานะ: ฉัน  |  ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน
 *   4) นำ URL ที่ลงท้าย /exec ไปใส่ใน js/config.js (API_URL)
 */

/* ============================== CONFIG ============================== */
const DB_ID = '178jFMiZLLsq4f1Juq2FADERx_mYs8bAB2yzdYa5cp-A';
const TOKEN_HOURS = 8;
// ค่าเริ่มต้นที่เป็นความลับอยู่ในไฟล์ Secrets.gs (มีเฉพาะใน Apps Script ไม่อยู่ใน GitHub) — ดู Secrets.example.gs
function initSecrets_() {
  return {
    adminPhone: typeof INIT_ADMIN_PHONE !== 'undefined' ? String(INIT_ADMIN_PHONE) : '',
    adminProvince: typeof INIT_ADMIN_PROVINCE !== 'undefined' ? String(INIT_ADMIN_PROVINCE) : '62',
    superUser: typeof INIT_SUPER_USER !== 'undefined' ? String(INIT_SUPER_USER) : '',
    superPassword: typeof INIT_SUPER_PASSWORD !== 'undefined' ? String(INIT_SUPER_PASSWORD) : ''
  };
}
const PLANT_TYPES = ['นาข้าว', 'อ้อย', 'ข้าวโพดและไร่หมุนเวียน', 'เกษตรอื่น ๆ', 'พื้นที่ป่า', 'อื่น ๆ'];
// ประเภทพื้นที่รับผิดชอบ (LandType) ตามไฟล์ต้นสังกัด — ค่าเริ่มต้นที่แสดงผลคือพื้นที่เกษตร · ALL = ทุกประเภท
const LAND_TYPES = ['พื้นที่เกษตร', 'เขต สปก.', 'ป่าอนุรักษ์', 'ป่าสงวนแห่งชาติ', 'ชุมชนและอื่น ๆ', 'พื้นที่ริมทางหลวง'];
const DEFAULT_LAND = 'พื้นที่เกษตร';
const AGRI_LANDS = ['พื้นที่เกษตร', 'เขต สปก.'];   // ใช้คะแนนชนิดพืช (C) เฉพาะพื้นที่ที่มีการเพาะปลูก

const PROVINCES = {"10":"กรุงเทพมหานคร","11":"สมุทรปราการ","12":"นนทบุรี","13":"ปทุมธานี","14":"พระนครศรีอยุธยา","15":"อ่างทอง","16":"ลพบุรี","17":"สิงห์บุรี","18":"ชัยนาท","19":"สระบุรี","20":"ชลบุรี","21":"ระยอง","22":"จันทบุรี","23":"ตราด","24":"ฉะเชิงเทรา","25":"ปราจีนบุรี","26":"นครนายก","27":"สระแก้ว","30":"นครราชสีมา","31":"บุรีรัมย์","32":"สุรินทร์","33":"ศรีสะเกษ","34":"อุบลราชธานี","35":"ยโสธร","36":"ชัยภูมิ","37":"อำนาจเจริญ","38":"บึงกาฬ","39":"หนองบัวลำภู","40":"ขอนแก่น","41":"อุดรธานี","42":"เลย","43":"หนองคาย","44":"มหาสารคาม","45":"ร้อยเอ็ด","46":"กาฬสินธุ์","47":"สกลนคร","48":"นครพนม","49":"มุกดาหาร","50":"เชียงใหม่","51":"ลำพูน","52":"ลำปาง","53":"อุตรดิตถ์","54":"แพร่","55":"น่าน","56":"พะเยา","57":"เชียงราย","58":"แม่ฮ่องสอน","60":"นครสวรรค์","61":"อุทัยธานี","62":"กำแพงเพชร","63":"ตาก","64":"สุโขทัย","65":"พิษณุโลก","66":"พิจิตร","67":"เพชรบูรณ์","70":"ราชบุรี","71":"กาญจนบุรี","72":"สุพรรณบุรี","73":"นครปฐม","74":"สมุทรสาคร","75":"สมุทรสงคราม","76":"เพชรบุรี","77":"ประจวบคีรีขันธ์","80":"นครศรีธรรมราช","81":"กระบี่","82":"พังงา","83":"ภูเก็ต","84":"สุราษฎร์ธานี","85":"ระนอง","86":"ชุมพร","90":"สงขลา","91":"สตูล","92":"ตรัง","93":"พัทลุง","94":"ปัตตานี","95":"ยะลา","96":"นราธิวาส"};

const SHEETS = {
  Accounts: ['accountId', 'phone', 'fullName', 'position', 'affiliation', 'provinceCode', 'provinceName', 'role', 'status', 'createdAt', 'approvedAt', 'approvedBy', 'lastLoginAt', 'username', 'passHash', 'passSalt'],
  Requests: ['requestId', 'phone', 'fullName', 'position', 'affiliation', 'provinceCode', 'provinceName', 'note', 'status', 'createdAt', 'decidedAt', 'decidedBy', 'reason'],
  ProvinceSummary: ['provinceCode', 'provinceName', 'hsCount', 'firstDate', 'lastDate', 'updatedAt'],
  Batches: ['batchId', 'provinceCode', 'fileName', 'accepted', 'duplicates', 'firstDate', 'lastDate', 'importedBy', 'importedAt', 'note', 'source', 'active'],
  Counter: ['date', 'hits'],
  Settings: ['key', 'value'],
  AuditLog: ['time', 'actor', 'role', 'provinceCode', 'action', 'detail'],
  LoginAttempts: ['time', 'role', 'identifier', 'result', 'accountId', 'fullName', 'provinceCode', 'provinceName', 'device'],
  Team: ['memberId', 'sortOrder', 'photo', 'fullName', 'role', 'roleOther', 'position', 'affiliation', 'provinceCode', 'provinceName', 'education', 'expertise', 'links', 'createdAt', 'updatedAt', 'updatedBy'],
  // v3.12 ตัวตนกลาง (SSO) ใช้ร่วมกับ Green Gain Hub และ KPP Smart Agri-Materials — ดู Identity.gs
  People: ['personId', 'phone', 'fullName', 'position', 'affiliation', 'provinceCode', 'provinceName', 'districtName', 'status', 'statusNote', 'tokenVer', 'consentAt', 'createdAt', 'createdVia', 'lastLoginAt', 'lastDevice', 'lastSystem', 'prevLoginAt', 'prevDevice', 'prevSystem', 'systems']
};
// คอลัมน์ข้อความที่ต้องคงเลข 0 นำหน้า (กัน Google Sheet ตัดเลข 0)
const TEXT_COLUMNS = {
  Accounts: ['accountId', 'phone', 'provinceCode', 'username', 'passHash', 'passSalt'],
  Requests: ['requestId', 'phone', 'provinceCode'],
  ProvinceSummary: ['provinceCode', 'firstDate', 'lastDate'],
  Batches: ['batchId', 'provinceCode', 'firstDate', 'lastDate'],
  Counter: ['date'],
  Settings: ['key', 'value'],
  LoginAttempts: ['identifier', 'accountId', 'provinceCode'],
  Team: ['memberId', 'provinceCode', 'photo', 'links'],
  People: ['personId', 'phone', 'provinceCode']
};
const SETUP_VERSION = '3.12.0';
const TEAM_ROLES = ['ผู้พัฒนาระบบ', 'ผู้ร่วมพัฒนาและทดสอบระบบ', 'ที่ปรึกษา', 'อื่น ๆ'];   // v3.18 เพิ่ม ผู้ร่วมพัฒนาและทดสอบระบบ
/** v3.18 บทบาท "อื่น ๆ" ที่ระบุข้อความตรงกับบทบาทมาตรฐาน → ใช้บทบาทมาตรฐาน (ข้อมูลเดิมก่อนมีบทบาทนั้น) */
function teamRole_(role, other) {
  const o = String(other || '').replace(/\s+/g, ' ').trim();
  if (role === 'อื่น ๆ' && o && TEAM_ROLES.indexOf(o) >= 0 && o !== 'อื่น ๆ') return { role: o, roleOther: '' };
  return { role: TEAM_ROLES.indexOf(role) >= 0 ? role : 'อื่น ๆ', roleOther: role === 'อื่น ๆ' || TEAM_ROLES.indexOf(role) < 0 ? String(other || '') : '' };
}
const ACCOUNT_ROLES = { admin: 'Admin', minisuper: 'Mini Super Admin' };
const LOGIN_RESULTS = { success: 'สำเร็จ', not_found: 'ไม่มีหมายเลขในระบบ', pending: 'รออนุมัติ', disabled: 'บัญชีถูกระงับ', invalid: 'รูปแบบไม่ถูกต้อง', wrong_credentials: 'ชื่อผู้ใช้/รหัสผ่านไม่ถูกต้อง' };
// source = แหล่งข้อมูล (AGENCY = หน่วยงานต้นสังกัด, FIRMS = NASA FIRMS ที่ระบบจำแนกพื้นที่เกษตร) · satellite = ดาวเทียมที่ตรวจพบ
const HS_HEADERS = ['hotspotId', 'date', 'time', 'districtCode', 'subdistrictCode', 'districtName', 'subdistrictName', 'village', 'plantType', 'lat', 'lng', 'batchId', 'importedAt', 'source', 'satellite', 'landType'];
const HS_SOURCES = ['AGENCY', 'FIRMS'];
const HS_TEXT = ['hotspotId', 'date', 'time', 'districtCode', 'subdistrictCode', 'batchId'];

/* ============================== SETUP ============================== */
function setup() {
  const ss = db_();
  Object.keys(SHEETS).forEach(name => ensureSheet_(ss, name, SHEETS[name], TEXT_COLUMNS[name] || []));
  const blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่น1') || ss.getSheetByName('ชีต1');
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN_SECRET')) props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!props.getProperty('SSO_MODE')) props.setProperty('SSO_MODE', 'optional');
  const sec = initSecrets_();
  if (!props.getProperty('SUPER_HASH') && sec.superUser && sec.superPassword) setSuperAdmin(sec.superUser, sec.superPassword);

  const phone = normalizePhone_(sec.adminPhone), prov = sec.adminProvince;
  if (validPhone_(phone) && PROVINCES[prov] && !findRow_('Accounts', r => normalizePhone_(r.phone) === phone)) {
    appendObj_('Accounts', {
      accountId: 'A-' + prov + '-001', phone: phone, fullName: 'ผู้ดูแลระบบจังหวัด' + PROVINCES[prov],
      position: 'ผู้ดูแลระบบ', affiliation: 'สำนักงานเกษตรจังหวัด' + PROVINCES[prov],
      provinceCode: prov, provinceName: PROVINCES[prov],
      role: 'admin', status: 'approved', createdAt: now_(), approvedAt: now_(), approvedBy: 'SETUP', lastLoginAt: ''
    });
  }
  if (!findRow_('Settings', r => r.key === 'counter_total')) appendObj_('Settings', { key: 'counter_total', value: '0' });
  if (!findRow_('Settings', r => r.key === 'guide_url')) appendObj_('Settings', { key: 'guide_url', value: '' });
  if (!findRow_('Settings', r => r.key === 'hs_source')) appendObj_('Settings', { key: 'hs_source', value: 'AGENCY' });
  if (!findRow_('Settings', r => r.key === 'risk_model')) appendObj_('Settings', { key: 'risk_model', value: RISK_MODEL_DEFAULT });
  // v3.9: สูตร Model 3 / Model 1 ถูกนำออก — ค่าที่ไม่ใช้แล้วเปลี่ยนเป็นค่าเริ่มต้น
  const rm = findRow_('Settings', r => r.key === 'risk_model');
  if (rm && RISK_MODELS.indexOf(String(rm.value).toUpperCase()) < 0) updateRow_('Settings', rm._row, { value: RISK_MODEL_DEFAULT });
  trimHsColumns_();
  props.setProperty('SETUP_VERSION', SETUP_VERSION);
  bumpCache_('all');
  audit_({ sub: 'SETUP', role: 'system', prov: '' }, 'setup', 'initialized v' + SETUP_VERSION);
  Logger.log('Setup complete');
}

/** เปลี่ยนชื่อผู้ใช้/รหัสผ่าน Super Admin (เรียกจาก Editor เท่านั้น) */
function setSuperAdmin(username, password) {
  const props = PropertiesService.getScriptProperties();
  const salt = Utilities.getUuid();
  props.setProperties({ SUPER_USER: String(username), SUPER_SALT: salt, SUPER_HASH: sha256_(salt + ':' + String(password)) });
}

/** ติดตั้ง/อัปเกรดฐานข้อมูลอัตโนมัติเมื่อมีการเรียกครั้งแรกหลัง Deploy */
function ensureSetup_() {
  if (PropertiesService.getScriptProperties().getProperty('SETUP_VERSION') === SETUP_VERSION) return;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { if (PropertiesService.getScriptProperties().getProperty('SETUP_VERSION') !== SETUP_VERSION) setup(); }
  finally { lock.releaseLock(); }
}

/* ============================== ROUTER ============================== */
function doGet(e) {
  const p = (e && e.parameter) || {};
  INACTIVE_MEMO_ = null; HS_MEMO_ = {};
  try {
    ensureSetup_();
    switch (p.action) {
      case 'api': return apiGet_(p);   // Public Data API v1 (Api.gs, docs/API.md)
      case 'provinces': return json_({ ok: true, provinces: publicProvinces_() });
      case 'hotspots': return json_(publicHotspots_(String(p.province || ''), p.land));
      case 'hit': return json_({ ok: true, counter: counter_(true) });
      case 'counter': return json_({ ok: true, counter: counter_(false) });
      case 'settings': return json_({ ok: true, settings: { guideUrl: setting_('guide_url'), hsSource: hsSource_(), riskModel: riskModel_(), riskModels: RISK_MODEL_LABELS, dataFirst: dataRange_().first, dataMonths: dataMonths_(), satellitePolicy: SAT_POLICY_TEXT, landTypes: LAND_TYPES, defaultLand: DEFAULT_LAND } });
      case 'risk': return json_(riskForProvince_(p.province, p.end, false, p.land));
      case 'team': return json_({ ok: true, members: teamList_() });
      case 'ping': return json_({ ok: true, time: now_() });
      default: return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) { return json_({ ok: false, error: String(err.message || err) }); }
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (_) { return json_({ ok: false, error: 'invalid JSON' }); }
  try {
    INACTIVE_MEMO_ = null; HS_MEMO_ = {};
    ensureSetup_();
    const a = body.action;
    if (a === 'login_admin') return json_(loginAdmin_(body));
    if (a === 'login_super') return json_(loginSuper_(body));
    if (a === 'register') return json_(register_(body));
    if (a === 'login_mini') return json_(loginMini_(body));
    // v3.12 ตัวตนกลาง (Identity.gs) — ไม่ใช้ token ของ Agri-Risk
    if (a === 'id_login') return json_(idLogin_(body));
    if (a === 'id_register') return json_(idRegister_(body));
    if (a === 'id_me') return json_(idMe_(body));
    if (a === 'id_ticket') return json_(idTicket_(body));
    if (a === 'id_redeem') return json_(idRedeem_(body));
    if (a === 'id_not_me') return json_(idNotMe_(body));
    if (a === 'id_logout_all') return json_(idLogoutAll_(body));
    if (a === 'login_sso') return json_(loginSso_(body));

    const user = verifyToken_(body.token);
    switch (a) {
      case 'me': return json_({ ok: true, user: user });
      case 'requests_list': return json_(requestsList_(user, body));
      case 'request_decide': return json_(requestDecide_(user, body));
      case 'accounts_list': return json_(accountsList_(user));
      case 'account_save': return json_(accountSave_(user, body));
      case 'account_status': return json_(accountStatus_(user, body));
      case 'account_delete': return json_(accountDelete_(user, body));
      case 'hs_check': return json_(hsCheck_(user, body));
      case 'hs_import': return json_(hsImport_(user, body));
      case 'hs_batches': return json_(hsBatches_(user, body));
      case 'hs_delete_batch': return json_(hsDeleteBatch_(user, body));
      case 'hs_clear': return json_(hsClear_(user, body));
      case 'hs_batch_active': return json_(hsBatchActive_(user, body));
      case 'risk_warm': return json_(riskWarm_(user, body));
      case 'hs_compare': return json_(hsCompare_(user, body));
      case 'risk_detail': requireProvince_(user, body.province); return json_(riskForProvince_(body.province, body.end, true, body.land));
      case 'settings_save': return json_(settingsSave_(user, body));
      case 'audit_list': return json_(auditList_(user, body));
      case 'apikey_list': return json_(apiKeyList_(user));
      case 'apikey_create': return json_(apiKeyCreate_(user, body));
      case 'apikey_revoke': return json_(apiKeyRevoke_(user, body));
      case 'login_report': return json_(loginReport_(user, body));
      case 'team_save': return json_(teamSave_(user, body));
      case 'team_delete': return json_(teamDelete_(user, body));
      case 'account_password': return json_(accountPassword_(user, body));
      case 'id_people_list': return json_(idPeopleList_(user, body));
      case 'id_person_status': return json_(idPersonStatus_(user, body));
      case 'sso_mode_save': return json_(ssoModeSave_(user, body));
      // v3.19 ดึงข้อมูล HS จาก Google Sheet (GsSync.gs) — Super Admin / Mini Super Admin
      case 'gs_sync_status': return json_(gsSyncStatusApi_(user));
      case 'gs_sync_test': return json_(gsSyncTestApi_(user, body));
      case 'gs_sync_save': return json_(gsSyncSaveApi_(user, body));
      case 'gs_sync_run': return json_(gsSyncRunApi_(user, body));
      default: return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) { return json_({ ok: false, error: String(err.message || err) }); }
}

/* ============================== AUTH ============================== */
function loginAdmin_(b) {
  const phone = normalizePhone_(b.phone);
  const device = String(b.device || '').slice(0, 120);
  if (!validPhone_(phone)) { logAttempt_('admin', String(b.phone || '').slice(0, 20), 'invalid', null, device); throw new Error('รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง'); }
  const acc = findRow_('Accounts', r => normalizePhone_(r.phone) === phone);
  if (!acc) {
    const pending = findRow_('Requests', r => normalizePhone_(r.phone) === phone && r.status === 'pending');
    logAttempt_('admin', phone, pending ? 'pending' : 'not_found', pending ? { fullName: pending.fullName, provinceCode: pending.provinceCode } : null, device);
    throw new Error(pending ? 'คำขอของท่านอยู่ระหว่างรอการอนุมัติ' : 'ไม่พบเบอร์โทรศัพท์นี้ในระบบ กรุณายื่นคำขอใช้งาน');
  }
  const lrole = acc.role === 'minisuper' ? 'minisuper' : 'admin';
  if (acc.status !== 'approved') { logAttempt_(lrole, phone, 'disabled', acc, device); throw new Error('บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ'); }
  // v3.12 Mini Super Admin ที่ตั้งชื่อผู้ใช้/รหัสผ่านแล้ว เข้าด้วยเบอร์โทรไม่ได้
  if (lrole === 'minisuper' && acc.passHash) { logAttempt_(lrole, phone, 'wrong_credentials', acc, device); throw new Error('บัญชี Mini Super Admin เข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่าน (แท็บ Mini Super Admin)'); }
  logAttempt_(lrole, phone, 'success', acc, device);
  updateRow_('Accounts', acc._row, { lastLoginAt: now_() });
  const user = accountUser_(acc);
  if (lrole === 'minisuper') user.needCredentials = true;
  audit_(user, 'login', user.role + ' login', user.role === 'minisuper' ? String(acc.provinceCode) : '');
  const out = { ok: true, token: signToken_(user), user: user };
  // v3.12 Admin (เบอร์โทร) ได้ตัวตนกลางพร้อมกัน เพื่อเปิด Green Gain Hub / Smart Agri ได้โดยไม่ต้องเข้าใหม่
  if (lrole === 'admin' && ssoMode_() !== 'off') {
    try { const p = idFromAccount_(acc); const id = idIssue_(p, 'ARM', device, false); out.id = { token: id.token, exp: id.exp, person: id.person, prevLogin: id.prevLogin }; } catch (e) { /* ตัวตนกลางล้มเหลวไม่กระทบการเข้า Agri-Risk */ }
  }
  return out;
}

function loginSuper_(b) {
  const props = PropertiesService.getScriptProperties();
  const u = String(b.username || '').trim();
  const ok = !!props.getProperty('SUPER_HASH') && u.toLowerCase() === String(props.getProperty('SUPER_USER') || '').toLowerCase()
    && sha256_(props.getProperty('SUPER_SALT') + ':' + String(b.password || '')) === props.getProperty('SUPER_HASH');
  logAttempt_('superadmin', u.slice(0, 40), ok ? 'success' : 'wrong_credentials', ok ? { accountId: 'SUPER', fullName: 'Super Admin' } : null, String(b.device || '').slice(0, 120));
  if (!ok) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  const user = { sub: 'SUPER:' + props.getProperty('SUPER_USER'), name: 'Super Admin (' + props.getProperty('SUPER_USER') + ')', role: 'superadmin', prov: '*', provName: 'ทุกจังหวัด' };
  audit_(user, 'login', 'superadmin login');
  return { ok: true, token: signToken_(user), user: user };
}

function register_(b) {
  const phone = normalizePhone_(b.phone);
  const prov = String(b.provinceCode || '').padStart(2, '0');
  if (!validPhone_(phone)) throw new Error('รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง (ตัวอย่าง 0812345678)');
  if (!PROVINCES[prov]) throw new Error('กรุณาเลือกจังหวัด');
  if (!clean_(b.fullName)) throw new Error('กรุณากรอกชื่อ-นามสกุล');
  if (findRow_('Accounts', r => normalizePhone_(r.phone) === phone)) throw new Error('เบอร์โทรศัพท์นี้มีสิทธิ์ใช้งานแล้ว สามารถเข้าสู่ระบบได้ทันที');
  if (findRow_('Requests', r => normalizePhone_(r.phone) === phone && r.status === 'pending')) throw new Error('มีคำขอของเบอร์นี้รอการอนุมัติอยู่แล้ว');
  const id = 'R-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
  appendObj_('Requests', {
    requestId: id, phone: phone, fullName: clean_(b.fullName), position: clean_(b.position), affiliation: clean_(b.affiliation),
    provinceCode: prov, provinceName: PROVINCES[prov], note: clean_(b.note), status: 'pending', createdAt: now_(), decidedAt: '', decidedBy: '', reason: ''
  });
  audit_({ sub: phone, role: 'public', prov: prov }, 'register', id);
  return { ok: true, requestId: id };
}

/** แปลงบัญชีในชีตเป็นผู้ใช้ในระบบ: minisuper มีขอบเขตทุกจังหวัด */
function accountUser_(acc) {
  const role = acc.role === 'minisuper' ? 'minisuper' : 'admin';
  const home = String(acc.provinceCode);
  return { sub: acc.accountId, name: acc.fullName, phone: normalizePhone_(acc.phone), role: role,
    prov: role === 'minisuper' ? '*' : home, provName: role === 'minisuper' ? 'ทุกจังหวัด' : (PROVINCES[home] || ''), homeProv: home };
}

function signToken_(user) {
  const payload = Object.assign({}, user, { exp: Date.now() + TOKEN_HOURS * 3600 * 1000 });
  const p = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  return p + '.' + hmac_(p);
}

function verifyToken_(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || hmac_(parts[0]) !== parts[1]) throw new Error('AUTH: กรุณาเข้าสู่ระบบ');
  const user = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  if (!user.exp || Date.now() > user.exp) throw new Error('AUTH: หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่');
  if (user.role === 'admin' || user.role === 'minisuper') { // ตรวจสถานะและบทบาทล่าสุดทุกครั้ง (ระงับ/ปรับสิทธิ์มีผลทันที)
    const acc = findRow_('Accounts', r => r.accountId === user.sub);
    if (!acc || acc.status !== 'approved') throw new Error('AUTH: บัญชีถูกระงับหรือถูกลบ');
    return Object.assign(user, accountUser_(acc));
  }
  return user;
}

function isNational_(user) { return user.role === 'superadmin' || user.role === 'minisuper'; }
function requireNational_(user) { if (!isNational_(user)) throw new Error('เฉพาะ Super Admin / Mini Super Admin เท่านั้น'); }
function requireProvince_(user, prov) {
  prov = String(prov || '');
  if (isNational_(user)) { if (!PROVINCES[prov]) throw new Error('รหัสจังหวัดไม่ถูกต้อง'); return prov; }
  if (user.role === 'admin' && user.prov === prov) return prov;
  throw new Error('ไม่มีสิทธิ์จัดการข้อมูลจังหวัดนี้');
}
function requireSuper_(user) { if (user.role !== 'superadmin') throw new Error('เฉพาะ Super Admin เท่านั้น'); }
function inScope_(user, prov) { return isNational_(user) || String(prov) === user.prov; }
/** บัญชี Mini Super Admin จัดการได้โดย Super Admin เท่านั้น */
function requireRoleManager_(user, role) { if (role === 'minisuper' && user.role !== 'superadmin') throw new Error('การเพิ่ม/แก้ไข/ระงับ/ลบ Mini Super Admin ทำได้เฉพาะ Super Admin'); }

/* ====================== REQUESTS / ACCOUNTS ====================== */
function requestsList_(user, b) {
  const status = b.status || 'pending';
  const rows = readAll_('Requests').filter(r => inScope_(user, r.provinceCode) && (status === 'all' || r.status === status));
  rows.sort((a, c) => String(c.createdAt).localeCompare(String(a.createdAt)));
  return { ok: true, requests: rows.map(stripRow_).map(r => Object.assign(r, { phone: normalizePhone_(r.phone) })) };
}

function requestDecide_(user, b) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const req = findRow_('Requests', r => r.requestId === b.requestId);
    if (!req) throw new Error('ไม่พบคำขอ');
    requireProvince_(user, req.provinceCode);
    if (req.status !== 'pending') throw new Error('คำขอนี้ได้รับการพิจารณาแล้ว');
    const approve = b.decision === 'approve';
    updateRow_('Requests', req._row, { status: approve ? 'approved' : 'rejected', decidedAt: now_(), decidedBy: user.name, reason: clean_(b.reason) });
    if (approve) {
      const phone = normalizePhone_(req.phone);
      if (!findRow_('Accounts', r => normalizePhone_(r.phone) === phone)) {
        appendObj_('Accounts', {
          accountId: nextAccountId_(req.provinceCode), phone: phone, fullName: req.fullName, position: req.position, affiliation: req.affiliation,
          provinceCode: String(req.provinceCode), provinceName: PROVINCES[String(req.provinceCode)], role: 'admin', status: 'approved',
          createdAt: req.createdAt, approvedAt: now_(), approvedBy: user.name, lastLoginAt: ''
        });
      }
    }
    audit_(user, approve ? 'request_approve' : 'request_reject', req.requestId + ' ' + req.fullName, req.provinceCode);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

function accountsList_(user) {
  const rows = readAll_('Accounts').filter(r => inScope_(user, r.provinceCode));
  return { ok: true, accounts: rows.map(stripRow_).map(r => {
    const o = Object.assign(r, { phone: normalizePhone_(r.phone), hasPassword: !!r.passHash });
    delete o.passHash; delete o.passSalt;
    return o;
  }) };
}

function accountSave_(user, b) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const phone = normalizePhone_(b.phone);
    if (!validPhone_(phone)) throw new Error('รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง');
    const prov = requireProvince_(user, String(b.provinceCode || '').padStart(2, '0'));
    if (!clean_(b.fullName)) throw new Error('กรุณากรอกชื่อ-นามสกุล');
    const dup = findRow_('Accounts', r => normalizePhone_(r.phone) === phone && r.accountId !== b.accountId);
    if (dup) throw new Error('เบอร์โทรศัพท์นี้มีในระบบแล้ว');
    const role = b.role === 'minisuper' ? 'minisuper' : 'admin';
    requireRoleManager_(user, role);
    const data = { phone: phone, fullName: clean_(b.fullName), position: clean_(b.position), affiliation: clean_(b.affiliation), provinceCode: prov, provinceName: PROVINCES[prov], role: role };
    if (b.accountId) {
      const acc = findRow_('Accounts', r => r.accountId === b.accountId);
      if (!acc) throw new Error('ไม่พบบัญชี');
      requireProvince_(user, acc.provinceCode);
      requireRoleManager_(user, acc.role);
      if (acc.accountId === user.sub && role !== acc.role) throw new Error('ไม่สามารถเปลี่ยนบทบาทของตนเองได้');
      // v3.12 Mini Super Admin: ชื่อผู้ใช้ + รหัสผ่าน (Super Admin กำหนด; เว้นรหัสผ่านว่าง = คงเดิม)
      if (role === 'minisuper' && (b.username || b.password || !acc.passHash)) Object.assign(data, miniCredentials_(acc, b.username || acc.username, b.password));
      if (role === 'admin') Object.assign(data, { username: '', passHash: '', passSalt: '' });
      updateRow_('Accounts', acc._row, data);
      audit_(user, 'account_update', b.accountId + ' (' + ACCOUNT_ROLES[role] + ')', prov);
    } else {
      const id = nextAccountId_(prov);
      if (role === 'minisuper') Object.assign(data, miniCredentials_(null, b.username, b.password));
      appendObj_('Accounts', Object.assign(data, { accountId: id, status: 'approved', createdAt: now_(), approvedAt: now_(), approvedBy: user.name, lastLoginAt: '' }));
      audit_(user, 'account_create', id + ' (' + ACCOUNT_ROLES[role] + ')', prov);
    }
    return { ok: true };
  } finally { lock.releaseLock(); }
}

function accountStatus_(user, b) {
  const acc = findRow_('Accounts', r => r.accountId === b.accountId);
  if (!acc) throw new Error('ไม่พบบัญชี');
  requireProvince_(user, acc.provinceCode);
  requireRoleManager_(user, acc.role);
  if (acc.accountId === user.sub) throw new Error('ไม่สามารถระงับบัญชีของตนเองได้');
  const status = b.status === 'approved' ? 'approved' : 'disabled';
  updateRow_('Accounts', acc._row, { status: status });
  audit_(user, 'account_' + status, acc.accountId, acc.provinceCode);
  return { ok: true };
}

function accountDelete_(user, b) {
  const acc = findRow_('Accounts', r => r.accountId === b.accountId);
  if (!acc) throw new Error('ไม่พบบัญชี');
  requireProvince_(user, acc.provinceCode);
  requireRoleManager_(user, acc.role);
  if (acc.accountId === user.sub) throw new Error('ไม่สามารถลบบัญชีของตนเองได้');
  sheet_('Accounts').deleteRow(acc._row);
  audit_(user, 'account_delete', acc.accountId + ' ' + acc.fullName, acc.provinceCode);
  return { ok: true };
}

function nextAccountId_(prov) {
  const nums = readAll_('Accounts').filter(r => String(r.provinceCode) === String(prov))
    .map(r => Number(String(r.accountId).split('-').pop()) || 0);
  return 'A-' + prov + '-' + String((nums.length ? Math.max.apply(null, nums) : 0) + 1).padStart(3, '0');
}

/* ============================== HOTSPOTS ============================== */
function hsSheet_(prov, create) {
  const ss = db_();
  const name = 'HS_' + prov;
  let sh = ss.getSheetByName(name);
  if (!sh && create) sh = ensureSheet_(ss, name, HS_HEADERS, HS_TEXT);
  return sh;
}

/** ชุดข้อมูลที่ปิดใช้งาน (ไม่นำมาแสดงผล/ประเมินความเสี่ยง แต่ยังเก็บไว้) — ค่าว่าง = เปิดใช้งาน */
function batchInactive_(v) { return v === false || String(v).toUpperCase() === 'FALSE'; }
let INACTIVE_MEMO_ = null;
function inactiveBatches_() {
  if (INACTIVE_MEMO_) return INACTIVE_MEMO_;
  const set = {};
  readAll_('Batches').forEach(r => { if (batchInactive_(r.active)) set[String(r.batchId)] = 1; });
  INACTIVE_MEMO_ = set;
  return set;
}
/** ประเภทพื้นที่ที่ขอดู (v3.21 เลือกได้หลายประเภท): ชื่อใน LAND_TYPES 1 ชื่อหรือหลายชื่อคั่นด้วย , หรือ ALL
 *  คืนค่ามาตรฐาน (ใช้เป็นคีย์แคช): ประเภทเดียว = ชื่อเดิม · หลายประเภท = เรียงตาม LAND_TYPES คั่นด้วย , · ครบทุกประเภท = ALL · ค่าอื่น/ว่าง = พื้นที่เกษตร */
function landParam_(v) {
  const s = String(v || '').trim();
  if (s.toUpperCase() === 'ALL') return 'ALL';
  const pick = s.split(',').map(x => x.trim()), sel = LAND_TYPES.filter(l => pick.indexOf(l) >= 0);
  if (!sel.length) return DEFAULT_LAND;
  return sel.length === LAND_TYPES.length ? 'ALL' : sel.join(',');
}
/** ทุกประเภทที่เลือกเป็นพื้นที่เพาะปลูก (พื้นที่เกษตร / เขต สปก.) — ใช้ตัดสินการไม่นับ PlantType = พื้นที่ป่า และพื้นที่เพาะปลูกของ M4/M5 */
function landIsAgri_(land) { return land !== 'ALL' && String(land).split(',').every(l => AGRI_LANDS.indexOf(l) >= 0); }
function rowLand_(v) { const s = String(v || '').trim(); return s || DEFAULT_LAND; }

/* ---------- ดาวเทียม (v3.9): ใช้ NOAA-20 ตั้งแต่วันแรกที่จังหวัดมีข้อมูล NOAA-20 ก่อนหน้านั้นใช้ดาวเทียมอื่น (Suomi-NPP) ----------
 * เหตุผล: ข้อมูลหน่วยงานใช้ NOAA-20 ตั้งแต่ 1 ม.ค. 2569 และ Suomi-NPP สิ้นสุด 2 ก.ย. 2569 — ปีฐานต่อไปจะเป็นดาวเทียมเดียวกัน
 * แถวของดาวเทียมอื่นในช่วงที่มี NOAA-20 ยังเก็บไว้ในฐานข้อมูล เพียงไม่นับซ้ำ */
const PRIMARY_SAT = 'NOAA-20';
const SAT_POLICY_TEXT = 'ใช้ดาวเทียม NOAA-20 (VIIRS) ตั้งแต่วันแรกที่มีข้อมูล NOAA-20 ของจังหวัด ก่อนหน้านั้นใช้ Suomi-NPP';
let HS_MEMO_ = {};
function rowSat_(r) { return String(r[14] || '') || satelliteFromId_(r[0]); }
/** แถว HS ของจังหวัดที่ใช้งาน: แหล่งข้อมูล src · ชุดที่เปิดใช้งาน · ดาวเทียมตามนโยบายข้างต้น (วันที่ปรับเป็น YYYY-MM-DD แล้ว) */
function hsActive_(prov, src) {
  const k = prov + ':' + src;
  if (HS_MEMO_[k]) return HS_MEMO_[k];
  const sh = hsSheet_(prov, false), off = inactiveBatches_();
  const all = (sh && sh.getLastRow() > 1) ? sh.getRange(2, 1, sh.getLastRow() - 1, HS_HEADERS.length).getValues() : [];
  let first = '';
  const rows = all.filter(r => r[0] && rowSource_(r[13]) === src && !off[String(r[11])]);
  rows.forEach(r => { r[1] = normalizeDate_(r[1]); if (rowSat_(r) === PRIMARY_SAT && (!first || r[1] < first)) first = r[1]; });
  const out = first ? rows.filter(r => r[1] < first || rowSat_(r) === PRIMARY_SAT || !rowSat_(r)) : rows;
  HS_MEMO_[k] = out;
  return out;
}
/** เดือนที่ฐานข้อมูลมีข้อมูล (ทุกจังหวัด ทุกประเภทพื้นที่ แหล่งข้อมูลหลัก) ['YYYY-MM', …] — ใช้ตัดสินว่าช่วงปีก่อน/ปีฐานมีข้อมูลเดือนใดบ้าง */
function dataMonths_() {
  const props = PropertiesService.getScriptProperties().getProperties(), src = hsSource_(), set = {};
  Object.keys(props).forEach(k => { if (k.indexOf('months:' + src + ':') === 0) String(props[k] || '').split(',').forEach(m => { if (m) set[m] = 1; }); });
  return Object.keys(set).sort();
}
let LAND_SET_ = {};
function landMatch_(land, v) {
  if (land === 'ALL') return true;
  if (land.indexOf(',') < 0) return rowLand_(v) === land;
  const set = LAND_SET_[land] || (LAND_SET_[land] = land.split(',').reduce((o, l) => (o[l] = 1, o), {}));
  return set[rowLand_(v)] === 1;
}

function hsRowFrom_(r, batchId, at, source) {
  const id = String(r.id || '').trim() || [r.date, r.time, r.lat, r.lng].join('_');
  const land = LAND_TYPES.indexOf(String(r.land || '').trim()) >= 0 ? String(r.land).trim() : (String(r.land || '').trim() ? 'ชุมชนและอื่น ๆ' : DEFAULT_LAND);
  return [id, String(r.date), normalizeTime_(r.time), String(r.dCode || ''), String(r.sCode || ''), clean_(r.dName), clean_(r.sName),
    clean_(r.village), PLANT_TYPES.indexOf(r.plant) >= 0 ? r.plant : 'อื่น ๆ', Number(r.lat), Number(r.lng), batchId, at, source, clean_(r.sat) || satelliteFromId_(id), land];
}

/* ---------- v3.10 ตรวจจุดที่มีอยู่แล้ว (ใช้ทั้งตอนตรวจไฟล์ hs_check และตอนบันทึก hs_import) ----------
 * จุดเดียวกัน = (1) hsID ตรงกันและพิกัดห่างไม่เกิน HS_NEAR_DEG หรือ (2) แหล่งข้อมูล วันที่ เวลา (ถ้ามีทั้งสองฝั่ง) เดียวกัน และพิกัดห่างไม่เกิน HS_NEAR_DEG
 * หรือ (3) hsID ตรงกันแต่พิกัดต่างกัน (ถือเป็นจุดเดิมที่ค่าเปลี่ยน) — ข้อ (2) กันกรณีไฟล์ไม่มี hsID และกรณีรหัสที่ชนกันได้ลำดับ -2/-3 ต่างจากรอบก่อน
 * js/admin.js (matchExisting) ใช้กติกาเดียวกันนี้ */
const HS_NEAR_DEG = 0.0005;   // ≈ 55 ม. — จุด VIIRS คนละจุดห่างกันอย่างน้อยราว 375 ม. จึงไม่จับคู่ผิดจุด
function hsMatcher_(data) {
  const byId = {}, byKey = {}, ent = [];
  const add = (id, src, date, time, lat, lng, idx) => {
    const e = { id: id, time: time, lat: Number(lat), lng: Number(lng), idx: idx }, k = src + '|' + date;
    ent.push(e); if (id && byId[id] === undefined) byId[id] = e; (byKey[k] = byKey[k] || []).push(e);
  };
  data.forEach((r, i) => { if (r[0]) add(String(r[0]), rowSource_(r[13]), normalizeDate_(r[1]), normalizeTime_(r[2]), r[9], r[10], i); });
  const near = (e, lat, lng) => Math.abs(e.lat - lat) <= HS_NEAR_DEG && Math.abs(e.lng - lng) <= HS_NEAR_DEG;
  return {
    /** row = แถวรูปแบบ HS_HEADERS · คืนรายการที่ตรงกัน { idx: แถวใน data หรือ -1 = จุดใหม่ที่เพิ่งเพิ่มในคำขอนี้ } หรือ null */
    find: function (row) {
      const id = String(row[0]), lat = Number(row[9]), lng = Number(row[10]), t = String(row[2] || ''), e = byId[id];
      if (e && near(e, lat, lng)) return e;
      const list = byKey[rowSource_(row[13]) + '|' + row[1]] || [];
      for (let j = 0; j < list.length; j++) if ((!t || !list[j].time || list[j].time === t) && near(list[j], lat, lng)) return list[j];
      return e || null;
    },
    add: function (row) { add(String(row[0]), rowSource_(row[13]), String(row[1]), String(row[2] || ''), row[9], row[10], -1); }
  };
}

/** v3.10 ข้อมูลที่มีอยู่แล้วของจังหวัด (ทุกแหล่ง ทุกชุดข้อมูล) แบบกระชับ — ให้หน้า “นำเข้า HS” แยกจุดใหม่ / มีแล้ว / ค่าเปลี่ยน ก่อนบันทึก */
function hsCheck_(user, b) {
  const prov = requireProvince_(user, b.provinceCode);
  const sh = hsSheet_(prov, false), off = inactiveBatches_();
  const data = (sh && sh.getLastRow() > 1) ? sh.getRange(2, 1, sh.getLastRow() - 1, HS_HEADERS.length).getValues() : [];
  return { ok: true, province: prov, nearDeg: HS_NEAR_DEG, checkedAt: now_(),
    cols: ['id', 'date', 'time', 'dCode', 'sCode', 'village', 'plant', 'lat', 'lng', 'source', 'satellite', 'land', 'batchId', 'active'],
    rows: data.filter(r => r[0]).map(r => [String(r[0]), normalizeDate_(r[1]), normalizeTime_(r[2]), String(r[3]), String(r[4]), String(r[7] || ''), String(r[8] || ''),
      Number(r[9]), Number(r[10]), rowSource_(r[13]), String(r[14] || ''), rowLand_(r[15]), String(r[11]), off[String(r[11])] ? 0 : 1]) };
}

/** นำเข้า HS: mode = 'skip' (ค่าเริ่มต้น: นำเข้าเฉพาะจุดใหม่ จุดที่มีอยู่แล้วไม่บันทึกซ้ำ) | 'upsert' (ปรับปรุงจุดเดิมด้วยข้อมูลไฟล์ใหม่ และย้ายเข้าชุดข้อมูลนี้)
 *  v3.10: ตรวจจุดเดิมด้วย hsMatcher_ (hsID หรือ วันที่+เวลา+พิกัด) · upsert คง hsID เดิมไว้ · ไม่สร้างชุดข้อมูลว่างเมื่อไม่มีจุดใหม่ */
function hsImport_(user, b) {
  const prov = requireProvince_(user, b.provinceCode);
  const rows = Array.isArray(b.rows) ? b.rows : [];
  if (rows.length > 5000) throw new Error('ส่งข้อมูลได้ไม่เกิน 5,000 แถวต่อครั้ง');
  const source = String(b.source || 'AGENCY').toUpperCase();
  if (HS_SOURCES.indexOf(source) < 0) throw new Error('แหล่งข้อมูลไม่ถูกต้อง');
  if (source === 'FIRMS') requireNational_(user);   // ข้อมูล FIRMS นำเข้าโดยผู้ดูแลระดับประเทศเท่านั้น
  const upsert = b.mode === 'upsert';
  const batchId = String(b.batchId || '').replace(/[^\w-]/g, '') || ('B-' + prov + '-' + Date.now());
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = hsSheet_(prov, true);
    const last = sh.getLastRow(), W = HS_HEADERS.length;
    const data = last > 1 ? sh.getRange(2, 1, last - 1, W).getValues() : [];
    const match = hsMatcher_(data);
    const at = now_();
    let dup = 0, updated = 0, lo = Infinity, hi = -1;
    const out = [], seen = {}, touched = {};
    rows.forEach(r => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date)) || !isFinite(Number(r.lat)) || !isFinite(Number(r.lng))) return;
      const row = hsRowFrom_(r, batchId, at, source), id = row[0];
      if (seen[id]) { dup++; return; }
      seen[id] = 1;
      const m = match.find(row);
      if (m) {
        if (!upsert || m.idx < 0 || touched[m.idx]) { dup++; return; }
        const i = m.idx; row[0] = String(data[i][0]);   // คง hsID เดิม (กรณีจับคู่ด้วยวันที่+เวลา+พิกัด)
        touched[i] = 1; data[i] = row; updated++; lo = Math.min(lo, i); hi = Math.max(hi, i);
        return;
      }
      out.push(row); match.add(row);
    });
    const bt = findRow_('Batches', r => r.batchId === batchId);
    if (!bt && !out.length && !updated) {
      // ไม่มีจุดใหม่และยังไม่มีชุดข้อมูลนี้ → ไม่สร้างชุดข้อมูลว่าง
      const res0 = { ok: true, batchId: '', accepted: 0, updated: 0, duplicates: dup, active: true, empty: true };
      if (b.final !== false) { audit_(user, 'hs_import', batchId + ' [' + source + '] ไม่มีจุดใหม่ (มีแล้ว ' + dup + ') ' + (b.fileName || ''), prov); res0.reconcile = { total: 0, byLand: {} }; }
      return res0;
    }
    if (updated) {
      hsTextFormat_(sh, lo + 2, hi - lo + 1);
      sh.getRange(lo + 2, 1, hi - lo + 1, W).setValues(data.slice(lo, hi + 1));
    }
    if (out.length) {
      const start = sh.getLastRow() + 1;
      hsTextFormat_(sh, start, out.length); // กัน Google Sheet แปลง "13:22" / "2026-01-02" เป็นเวลา/วันที่เอง
      sh.getRange(start, 1, out.length, W).setValues(out);
    }

    const dates = out.concat(updated ? data.slice(lo, hi + 1).filter(r => String(r[11]) === batchId && String(r[12]) === at) : []).map(r => String(r[1])).sort();
    if (bt) {
      updateRow_('Batches', bt._row, {
        accepted: Number(bt.accepted || 0) + out.length + updated, duplicates: Number(bt.duplicates || 0) + dup,
        firstDate: [bt.firstDate, dates[0]].filter(Boolean).sort()[0] || '', lastDate: [bt.lastDate, dates[dates.length - 1]].filter(Boolean).sort().pop() || '',
        active: true   // v3.9.1: ชุดที่นำเข้า/ปรับปรุงเปิดใช้งานอัตโนมัติเสมอ (กันกรณีชุดเดิมถูกปิดไว้แล้วนำเข้าเพิ่ม)
      });
    } else {
      appendObj_('Batches', { batchId: batchId, provinceCode: prov, fileName: clean_(b.fileName), accepted: out.length + updated, duplicates: dup,
        firstDate: dates[0] || '', lastDate: dates[dates.length - 1] || '', importedBy: user.name, importedAt: at, note: clean_(b.note) || (upsert ? 'upsert' : ''), source: source, active: true });
    }
    INACTIVE_MEMO_ = null;
    const res = { ok: true, batchId: batchId, accepted: out.length, updated: updated, duplicates: dup, active: true };
    if (b.final !== false) {
      refreshSummary_(prov); bumpCache_(prov);
      audit_(user, 'hs_import', batchId + ' [' + source + (upsert ? ', upsert' : '') + '] ' + (b.fileName || ''), prov);
      res.reconcile = batchCounts_(prov, batchId);   // ตรวจยอดหลังนำเข้า: จำนวนจุดของชุดนี้ในฐานข้อมูลจริง แยกตามประเภทพื้นที่
    }
    return res;
  } finally { lock.releaseLock(); }
}

/** ลดจำนวนคอลัมน์ของชีต HS_xx ให้เหลือเท่าคอลัมน์ข้อมูล (ค่าเริ่มต้นของ Google Sheets คือ 26) — ประหยัดเซลล์ ไม่กระทบข้อมูล */
function trimHsColumns_() {
  db_().getSheets().filter(sh => /^HS_\d{2}$/.test(sh.getName())).forEach(sh => {
    if (typeof sh.getMaxColumns !== 'function') return;
    const extra = sh.getMaxColumns() - HS_HEADERS.length;
    if (extra > 0) sh.deleteColumns(HS_HEADERS.length + 1, extra);
  });
}

/** จำนวนจุดของชุดข้อมูลในฐานข้อมูล (อ่านจากชีตจริง) แยกตามประเภทพื้นที่ */
function batchCounts_(prov, batchId) {
  const sh = hsSheet_(prov, false), out = { total: 0, byLand: {}, first: '', last: '' };
  if (!sh || sh.getLastRow() < 2) return out;
  const dates = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, HS_HEADERS.length).getValues().forEach(r => {
    if (!r[0] || String(r[11]) !== String(batchId)) return;
    const l = rowLand_(r[15]); out.byLand[l] = (out.byLand[l] || 0) + 1; out.total++; dates.push(normalizeDate_(r[1]));
  });
  dates.sort(); out.first = dates[0] || ''; out.last = dates[dates.length - 1] || '';
  return out;
}

/** รายการชุดข้อมูล + จำนวนจุดคงเหลือจริงในฐานข้อมูล (rows) — จุดที่ถูกปรับปรุงโดยชุดใหม่ (upsert) จะย้ายไปอยู่กับชุดใหม่ */
function hsBatches_(user, b) {
  const rows = readAll_('Batches').filter(r => inScope_(user, r.provinceCode) && (!b.provinceCode || String(r.provinceCode) === String(b.provinceCode)));
  const provs = {}; rows.forEach(r => { provs[String(r.provinceCode)] = 1; });
  const live = {};
  Object.keys(provs).forEach(p => {
    const sh = hsSheet_(p, false); if (!sh || sh.getLastRow() < 2) return;
    sh.getRange(2, 12, sh.getLastRow() - 1, 1).getValues().forEach(r => { const k = String(r[0]); if (k) live[k] = (live[k] || 0) + 1; });
  });
  rows.sort((a, c) => String(c.importedAt).localeCompare(String(a.importedAt)));
  return { ok: true, batches: rows.map(stripRow_).map(r => Object.assign(r, { active: !batchInactive_(r.active), rows: live[String(r.batchId)] || 0 })) };
}

/** เปิด/ปิดการใช้งานชุดข้อมูล (หลายชุดพร้อมกันได้) — ข้อมูลไม่ถูกลบ เปิดกลับได้ทุกเมื่อ */
function hsBatchActive_(user, b) {
  const ids = (Array.isArray(b.batchIds) ? b.batchIds : [b.batchId]).map(String).filter(Boolean);
  if (!ids.length) throw new Error('ไม่ได้เลือกชุดข้อมูล');
  const active = b.active !== false && String(b.active).toLowerCase() !== 'false';
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = sheet_('Batches'), col = SHEETS.Batches.indexOf('active') + 1, provs = {};
    const list = readAll_('Batches').filter(r => ids.indexOf(String(r.batchId)) >= 0);
    if (!list.length) throw new Error('ไม่พบชุดข้อมูล');
    list.forEach(r => { requireProvince_(user, String(r.provinceCode)); });
    list.forEach(r => { sh.getRange(r._row, col).setValue(active); provs[String(r.provinceCode)] = 1; });
    INACTIVE_MEMO_ = null;
    Object.keys(provs).forEach(p => { refreshSummary_(p); bumpCache_(p); });
    audit_(user, active ? 'hs_batch_on' : 'hs_batch_off', list.map(r => r.batchId).join(', ').slice(0, 450), Object.keys(provs).length === 1 ? Object.keys(provs)[0] : '');
    return { ok: true, changed: list.length, active: active };
  } finally { lock.releaseLock(); }
}

function hsDeleteBatch_(user, b) {
  const bt = findRow_('Batches', r => r.batchId === b.batchId);
  if (!bt) throw new Error('ไม่พบชุดข้อมูล');
  const prov = requireProvince_(user, bt.provinceCode);
  const removed = rewriteHs_(prov, r => String(r[11]) !== String(b.batchId));
  sheet_('Batches').deleteRow(bt._row);
  INACTIVE_MEMO_ = null;
  refreshSummary_(prov); bumpCache_(prov);
  audit_(user, 'hs_delete_batch', b.batchId + ' (' + removed + ' จุด)', prov);
  return { ok: true, removed: removed };
}

function hsClear_(user, b) {
  const prov = requireProvince_(user, b.provinceCode);
  const from = String(b.from || ''), to = String(b.to || '');
  const keep = (from || to) ? (r => (from && String(r[1]) < from) || (to && String(r[1]) > to)) : (() => false);
  const removed = rewriteHs_(prov, keep);
  if (!from && !to) {
    readAll_('Batches').filter(r => String(r.provinceCode) === prov).reverse().forEach(r => sheet_('Batches').deleteRow(r._row));
  }
  INACTIVE_MEMO_ = null;
  refreshSummary_(prov); bumpCache_(prov);
  audit_(user, 'hs_clear', prov + ' ' + (from || '*') + '..' + (to || '*') + ' (' + removed + ' จุด)', prov);
  return { ok: true, removed: removed };
}

function rewriteHs_(prov, keepFn) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = hsSheet_(prov, false);
    if (!sh || sh.getLastRow() < 2) return 0;
    const data = sh.getRange(2, 1, sh.getLastRow() - 1, HS_HEADERS.length).getValues();
    const kept = data.filter(keepFn);
    sh.getRange(2, 1, data.length, HS_HEADERS.length).clearContent();
    if (kept.length) sh.getRange(2, 1, kept.length, HS_HEADERS.length).setValues(kept);
    return data.length - kept.length;
  } finally { lock.releaseLock(); }
}

/** ยอดสรุปรายจังหวัด (หน้าแรก): นับเฉพาะแหล่งข้อมูลหลัก · พื้นที่เกษตร · ชุดข้อมูลที่เปิดใช้งาน */
function refreshSummary_(prov) {
  const src = hsSource_();
  HS_MEMO_ = {};
  const rows = hsActive_(prov, src), months = {};
  rows.forEach(r => { if (/^\d{4}-\d{2}/.test(r[1])) months[r[1].slice(0, 7)] = 1; });
  const dates = rows.filter(r => rowLand_(r[15]) === DEFAULT_LAND).map(r => r[1]).filter(Boolean).sort();
  const count = dates.length, first = dates[0] || '', last = dates[dates.length - 1] || '';
  // v3.13: จำนวน HS พื้นที่เกษตรรายปีงบ (รายการจังหวัดแสดงยอดปีงบปัจจุบัน — publicProvinces_ เลือกปีตอนอ่าน จึงเปลี่ยนปีเองอัตโนมัติทุก 1 ต.ค.)
  const fy = {}; dates.forEach(d => { const s = seasonOfDate_(d); fy[s] = (fy[s] || 0) + 1; });
  PropertiesService.getScriptProperties().setProperty('fy:' + src + ':' + prov, JSON.stringify(fy));
  PropertiesService.getScriptProperties().setProperty('months:' + src + ':' + prov, Object.keys(months).sort().join(','));
  const row = findRow_('ProvinceSummary', r => String(r.provinceCode) === prov);
  const data = { provinceCode: prov, provinceName: PROVINCES[prov], hsCount: count, firstDate: first, lastDate: last, updatedAt: now_() };
  if (row) updateRow_('ProvinceSummary', row._row, data); else appendObj_('ProvinceSummary', data);
}
/** เรียกจาก Editor: ปรับยอดสรุปและเดือนที่มีข้อมูลของทุกจังหวัด (หลังเปลี่ยนนโยบายดาวเทียม/แหล่งข้อมูล) */
function refreshAllSummaries() {
  INACTIVE_MEMO_ = null;
  Object.keys(PROVINCES).forEach(p => { if (hsSheet_(p, false)) { refreshSummary_(p); bumpCache_(p); } });
  bumpCache_('all');
  return dataMonths_().length;
}

/** จังหวัดที่มีข้อมูล HS · count = HS พื้นที่เกษตรสะสมทุกปี (เดิม) · v3.13: fiscalYear/fyCount = HS พื้นที่เกษตรของปีงบประมาณปัจจุบัน
 *  ปีงบปัจจุบัน = ปีงบของวันนี้ (เวลาไทย) 1 ต.ค. – 30 ก.ย. เช่น ปีงบ 2570 = ต.ค. 2569 – ก.ย. 2570 — ขึ้นปีงบใหม่อัตโนมัติทุก 1 ต.ค.
 *  fyCount = null เมื่อยังไม่มียอดรายปีงบ (ก่อนรัน refreshAllSummaries ครั้งแรกหลังอัปเดต) */
function publicProvinces_() {
  const fyear = seasonOfDate_(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd')), src = hsSource_(), props = PropertiesService.getScriptProperties().getProperties();
  return readAll_('ProvinceSummary').filter(r => Number(r.hsCount) > 0).map(r => {
    const code = String(r.provinceCode).padStart(2, '0'), raw = props['fy:' + src + ':' + code];
    let fyCount = null; try { if (raw && fyear) fyCount = Number(JSON.parse(raw)[fyear] || 0); } catch (e) { }
    return { code: code, name: r.provinceName, count: Number(r.hsCount), fiscalYear: fyear, fyCount: fyCount, first: String(r.firstDate), last: String(r.lastDate), updatedAt: String(r.updatedAt) };
  });
}

/** คืนข้อมูลแบบกระชับ: [date,time,dCode,sCode,dName,sName,village,plant,lat,lng,tsrc,land]
 *  เฉพาะแหล่งข้อมูลหลัก · ชุดข้อมูลที่เปิดใช้งาน · ประเภทพื้นที่ที่เลือก (ค่าเริ่มต้นพื้นที่เกษตร)
 *  time = HH:MM เวลาไทย; tsrc = '' (จากไฟล์ต้นทาง) | 'hsid' (คำนวณจากเวลา UTC ใน hsID เมื่อไฟล์ไม่มีเวลา) */
function publicHotspots_(prov, landIn) {
  prov = String(prov).padStart(2, '0');
  if (!PROVINCES[prov]) return { ok: false, error: 'invalid province' };
  const land = landParam_(landIn);
  const cache = CacheService.getScriptCache();
  const ver = cache.get('ver:' + prov) || '0';
  const src = hsSource_();
  const key = 'hs6:' + prov + ':' + src + ':' + land + ':' + ver;
  const cached = cacheGet_(cache, key);
  if (cached) return JSON.parse(cached);
  const rows = hsActive_(prov, src);
  const out = { ok: true, province: prov, source: src, land: land, satellitePolicy: SAT_POLICY_TEXT, cols: ['date', 'time', 'dCode', 'sCode', 'dName', 'sName', 'village', 'plant', 'lat', 'lng', 'tsrc', 'land'],
    rows: rows.filter(r => landMatch_(land, r[15])).map(hsCompact_) };
  cachePut_(cache, key, JSON.stringify(out));
  return out;
}

/** แถว HS → รูปแบบกระชับของ publicHotspots_ (ใช้ร่วมกับ Public Data API: Api.gs) */
function hsCompact_(r) {
  const date = normalizeDate_(r[1]);
  let time = normalizeTime_(r[2]), tsrc = '';
  if (!time) { time = timeFromHsId_(r[0], date); if (time) tsrc = 'hsid'; }
  return [date, time, String(r[3]), String(r[4]), r[5], r[6], r[7], r[8], Number(r[9]), Number(r[10]), tsrc, rowLand_(r[15])];
}

/* ---------- รูปแบบวันที่/เวลา HS (เวลาไทย Asia/Bangkok) ---------- */
/** แปลงค่าเวลาทุกรูปแบบเป็น "HH:MM": Date, เศษส่วนวันของ Excel, 1322, "13:22", "Sat Dec 30 1899 13:22:00 GMT+0642" */
function normalizeTime_(v) {
  if (v === undefined || v === null || v === '') return '';
  let h = NaN, m = NaN;
  if (v instanceof Date) { const t = Utilities.formatDate(v, 'Asia/Bangkok', 'HH:mm').split(':'); h = +t[0]; m = +t[1]; }
  else if (typeof v === 'number') {
    if (v >= 0 && v < 1) { const mins = Math.round(v * 1440) % 1440; h = Math.floor(mins / 60); m = mins % 60; }
    else if (Number.isInteger(v) && v >= 0 && v <= 2359) { h = Math.floor(v / 100); m = v % 100; }
  } else {
    const s = String(v).trim();
    let x = s.match(/(\d{1,2}):(\d{2})/);
    if (x) { h = +x[1]; m = +x[2]; }
    else if ((x = s.match(/^(\d{1,2})(\d{2})$/))) { h = +x[1]; m = +x[2]; }
    else if (/^0?\.\d+$/.test(s)) return normalizeTime_(Number(s));
  }
  if (!(h >= 0 && h < 24 && m >= 0 && m < 60)) return '';
  return ('0' + h).slice(-2) + ':' + ('0' + m).slice(-2);
}
function normalizeDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd');
  return String(v === undefined || v === null ? '' : v).trim();
}
/** hsID ของ NASA FIRMS VIIRS เช่น VI1202608260622… = วันที่และเวลา UTC 2026-08-26 06:22 → 13:22 น. เวลาไทย
 *  ใช้เมื่อไฟล์ไม่มีเวลาเท่านั้น และต้องสอดคล้องกับวันที่ของรายการ */
function timeFromHsId_(id, date) {
  const x = String(id || '').match(/^VI\d(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
  if (!x) return '';
  const h = +x[4], m = +x[5];
  if (h > 23 || m > 59) return '';
  const utc = new Date(Date.UTC(+x[1], +x[2] - 1, +x[3], h, m));
  if (isNaN(utc.getTime())) return '';
  const localDate = Utilities.formatDate(utc, 'Asia/Bangkok', 'yyyy-MM-dd');
  const utcDate = x[1] + '-' + x[2] + '-' + x[3];
  if (date && date !== localDate && date !== utcDate) return '';
  return Utilities.formatDate(utc, 'Asia/Bangkok', 'HH:mm');
}
/** ตั้งรูปแบบข้อความ (@) ให้คอลัมน์ข้อความของแถว HS ที่กำลังเขียน */
function hsTextFormat_(sh, startRow, n) {
  HS_TEXT.forEach(c => { const i = HS_HEADERS.indexOf(c); if (i >= 0) sh.getRange(startRow, i + 1, n, 1).setNumberFormat('@'); });
}

function bumpCache_(prov) { const c = CacheService.getScriptCache(), v = String(Date.now()); c.put('ver:' + prov, v, 21600); c.put('ver:all', v, 21600); }
function cachePut_(cache, key, text) {
  const size = 90000, n = Math.ceil(text.length / size);
  if (n > 200) return;
  const obj = { [key]: String(n) };
  for (let i = 0; i < n; i++) obj[key + ':' + i] = text.substr(i * size, size);
  try { cache.putAll(obj, 21600); } catch (_) { /* ข้ามเมื่อแคชเต็ม */ }
}
function cacheGet_(cache, key) {
  const n = Number(cache.get(key) || 0);
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + ':' + i);
  const parts = cache.getAll(keys);
  if (Object.keys(parts).length !== n) return null;
  return keys.map(k => parts[k]).join('');
}

/* ============================== COUNTER ============================== */
function counter_(increment) {
  const today = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  const lock = LockService.getScriptLock();
  if (increment) lock.waitLock(10000);
  try {
    const totalRow = findRow_('Settings', r => r.key === 'counter_total');
    let total = Number(totalRow ? totalRow.value : 0) || 0;
    const dayRow = findRow_('Counter', r => String(r.date) === today);
    let todayHits = Number(dayRow ? dayRow.hits : 0) || 0;
    if (increment) {
      total++; todayHits++;
      if (totalRow) updateRow_('Settings', totalRow._row, { value: String(total) }); else appendObj_('Settings', { key: 'counter_total', value: String(total) });
      if (dayRow) updateRow_('Counter', dayRow._row, { hits: todayHits }); else appendObj_('Counter', { date: today, hits: todayHits });
    }
    return { total: total, today: todayHits };
  } finally { if (increment) lock.releaseLock(); }
}

/* ============================== LOGIN ATTEMPTS ============================== */
/** บันทึกทุกการพยายามเข้าใช้ (รวมหมายเลขที่ไม่มีในระบบ) — ไม่บันทึกรหัสผ่าน */
function logAttempt_(role, identifier, result, acc, device) {
  try {
    const prov = acc && acc.provinceCode ? String(acc.provinceCode).padStart(2, '0') : '';
    appendObj_('LoginAttempts', { time: now_(), role: role, identifier: String(identifier || ''), result: result,
      accountId: acc ? (acc.accountId || '') : '', fullName: acc ? (acc.fullName || '') : '', provinceCode: prov, provinceName: PROVINCES[prov] || '', device: device || '' });
  } catch (_) { }
}

/** รายงานการเข้าใช้: Super Admin เห็นทั้งหมด, Admin เห็นเฉพาะจังหวัดของตน */
function loginReport_(user, b) {
  const days = Math.min(Math.max(Number(b.days) || 30, 1), 365);
  const since = Utilities.formatDate(new Date(Date.now() - days * 864e5), 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ss");
  const all = readAll_('LoginAttempts').filter(r => String(r.time) >= since).map(stripRow_);
  const rows = all.filter(r => user.role === 'superadmin' || (user.role === 'minisuper' && r.role !== 'superadmin') || (r.role === 'admin' && String(r.provinceCode) === user.prov))
    .map(r => Object.assign(r, { identifier: r.role !== 'superadmin' && /^[\d\s+-]+$/.test(String(r.identifier)) ? normalizePhone_(r.identifier) || r.identifier : r.identifier, resultLabel: LOGIN_RESULTS[r.result] || r.result }));
  const unknownMap = {};
  if (isNational_(user)) {
    all.filter(r => r.result === 'not_found').forEach(r => {
      const k = normalizePhone_(r.identifier) || String(r.identifier);
      const u = unknownMap[k] || (unknownMap[k] = { phone: k, attempts: 0, firstAt: r.time, lastAt: r.time });
      u.attempts++; if (String(r.time) < String(u.firstAt)) u.firstAt = r.time; if (String(r.time) > String(u.lastAt)) u.lastAt = r.time;
    });
    // ตัดหมายเลขที่ภายหลังได้รับสิทธิ์แล้ว
    const known = new Set(readAll_('Accounts').map(r => normalizePhone_(r.phone)).concat(readAll_('People').map(r => normalizePhone_(r.phone))));
    Object.keys(unknownMap).forEach(k => { if (known.has(k)) delete unknownMap[k]; });
  }
  const summary = {};
  rows.forEach(r => { summary[r.result] = (summary[r.result] || 0) + 1; });
  rows.sort((a, c) => String(c.time).localeCompare(String(a.time)));
  return { ok: true, days: days, summary: summary, attempts: rows.slice(0, 1000),
    unknown: Object.keys(unknownMap).map(k => unknownMap[k]).sort((a, c) => c.attempts - a.attempts || String(c.lastAt).localeCompare(String(a.lastAt))) };
}

/* ============================== TEAM (ทีมผู้พัฒนาและที่ปรึกษา) ============================== */
function teamList_() {
  return readAll_('Team').map(stripRow_).map(r => {
    let links = []; try { links = JSON.parse(r.links || '[]'); } catch (_) { }
    const rr = teamRole_(r.role, r.roleOther);
    return { id: String(r.memberId), sortOrder: Number(r.sortOrder) || 0, photo: String(r.photo || ''), fullName: r.fullName, role: rr.role, roleOther: rr.roleOther,
      position: r.position, affiliation: r.affiliation, provinceCode: String(r.provinceCode || ''), provinceName: r.provinceName,
      education: r.education, expertise: r.expertise, links: links, updatedAt: r.updatedAt };
  }).sort((a, b) => (a.sortOrder || 9999) - (b.sortOrder || 9999) || String(a.fullName).localeCompare(String(b.fullName), 'th'));
}

/** เพิ่ม/แก้ไขสมาชิกทีม: Super Admin และ Mini Super Admin */
function teamSave_(user, b) {
  requireNational_(user);
  const fullName = clean_(b.fullName);
  if (!fullName) throw new Error('กรุณากรอกชื่อ-สกุล');
  const rr = teamRole_(TEAM_ROLES.indexOf(b.role) >= 0 ? b.role : 'อื่น ๆ', clean_(b.roleOther)), role = rr.role;
  const prov = b.provinceCode ? String(b.provinceCode).padStart(2, '0') : '';
  if (prov && !PROVINCES[prov]) throw new Error('รหัสจังหวัดไม่ถูกต้อง');
  const photo = String(b.photo || '');
  if (photo && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(photo) && !/^https:\/\/\S+$/.test(photo)) throw new Error('รูปภาพไม่ถูกต้อง');
  if (photo.length > 48000) throw new Error('รูปภาพมีขนาดใหญ่เกินไป');
  const links = (Array.isArray(b.links) ? b.links : []).slice(0, 10).map(l => ({ label: clean_(l && l.label) || 'ลิงก์', url: String((l && l.url) || '').trim() }))
    .filter(l => l.url);
  links.forEach(l => { if (!/^https?:\/\/[^\s<>"]+$/.test(l.url)) throw new Error('ลิงก์ไม่ถูกต้อง: ' + l.url); });
  const data = { sortOrder: Number(b.sortOrder) || '', photo: photo, fullName: fullName, role: role, roleOther: role === 'อื่น ๆ' ? rr.roleOther : '',
    position: clean_(b.position), affiliation: clean_(b.affiliation), provinceCode: prov, provinceName: PROVINCES[prov] || '',
    education: cleanLong_(b.education), expertise: cleanLong_(b.expertise), links: JSON.stringify(links), updatedAt: now_(), updatedBy: user.name };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (b.id) {
      const row = findRow_('Team', r => String(r.memberId) === String(b.id));
      if (!row) throw new Error('ไม่พบรายการ');
      updateRow_('Team', row._row, data);
      audit_(user, 'team_update', b.id + ' ' + fullName);
      return { ok: true, id: String(b.id) };
    }
    const id = 'T-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
    appendObj_('Team', Object.assign(data, { memberId: id, createdAt: now_() }));
    audit_(user, 'team_create', id + ' ' + fullName);
    return { ok: true, id: id };
  } finally { lock.releaseLock(); }
}

/** v3.18 รันครั้งเดียวจาก Editor: ย้ายสมาชิกที่บันทึกเป็น "อื่น ๆ" + ระบุ "ผู้ร่วมพัฒนาและทดสอบระบบ" ไปเป็นบทบาทใหม่ (แก้เฉพาะคอลัมน์ role/roleOther) */
function migrateTeamRoles() {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const moved = [];
    readAll_('Team').forEach(r => {
      const rr = teamRole_(r.role, r.roleOther);
      if (rr.role !== r.role) { updateRow_('Team', r._row, { role: rr.role, roleOther: rr.roleOther, updatedAt: now_(), updatedBy: 'migrateTeamRoles' }); moved.push(r.memberId + ' ' + r.fullName); }
    });
    if (moved.length) audit_({ name: 'ระบบ (migrateTeamRoles)', role: 'system', prov: '' }, 'team_update', 'ย้ายบทบาท ' + moved.length + ' รายการ → ผู้ร่วมพัฒนาและทดสอบระบบ');
    Logger.log('ย้ายบทบาท %s รายการ: %s', moved.length, moved.join(', '));
    return moved.length;
  } finally { lock.releaseLock(); }
}

function teamDelete_(user, b) {
  requireNational_(user);
  const row = findRow_('Team', r => String(r.memberId) === String(b.id));
  if (!row) throw new Error('ไม่พบรายการ');
  sheet_('Team').deleteRow(row._row);
  audit_(user, 'team_delete', b.id + ' ' + row.fullName);
  return { ok: true };
}

/* ============================== SETTINGS / AUDIT ============================== */
function setting_(key) { const r = findRow_('Settings', x => x.key === key); return r ? String(r.value || '') : ''; }
function settingsSave_(user, b) {
  requireNational_(user);
  const put = (key, value) => { const r = findRow_('Settings', x => x.key === key); if (r) updateRow_('Settings', r._row, { value: value }); else appendObj_('Settings', { key: key, value: value }); };
  const changed = [];
  if (b.guideUrl !== undefined) {
    const url = String(b.guideUrl || '').trim();
    if (url && !/^https:\/\//.test(url)) throw new Error('ลิงก์ต้องขึ้นต้นด้วย https://');
    put('guide_url', url); changed.push('guide_url');
  }
  if (b.hsSource !== undefined) {
    const src = String(b.hsSource).toUpperCase();
    if (HS_SOURCES.indexOf(src) < 0) throw new Error('แหล่งข้อมูลไม่ถูกต้อง');
    if (src !== hsSource_()) {
      put('hs_source', src); changed.push('hs_source=' + src);
      Object.keys(PROVINCES).forEach(p => { if (hsSheet_(p, false)) { refreshSummary_(p); bumpCache_(p); } });   // นับยอดใหม่ตามแหล่งข้อมูลหลัก
    }
  }
  if (b.riskModel !== undefined) {
    const m = String(b.riskModel || '').toUpperCase();
    if (RISK_MODELS.indexOf(m) < 0) throw new Error('สูตรประเมินไม่ถูกต้อง');
    if (m !== riskModel_()) { put('risk_model', m); changed.push('risk_model=' + m); bumpCache_('all'); }
  }
  audit_(user, 'settings_save', changed.join(' ') || '-');
  return { ok: true };
}
/** ประวัติการดำเนินการ (AuditLog) · v3.11: กรองช่วงเวลา (days) และตัดการเข้าสู่ระบบ (excludeLogin — ดูได้ที่มุมมอง "การเข้าสู่ระบบ") · สิทธิ์การมองเห็นเดิม */
function auditList_(user, b) {
  const limit = Math.min(Number(b.limit) || 200, 2000), days = Math.min(Math.max(Number(b.days) || 0, 0), 3650);
  const since = days ? Utilities.formatDate(new Date(Date.now() - days * 864e5), 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ss") : '';
  const rows = readAll_('AuditLog').filter(r => (inScope_(user, r.provinceCode) || (user.role === 'admin' && r.actor === user.name))
    && (!since || String(r.time) >= since) && !(b.excludeLogin && r.action === 'login'));
  return { ok: true, days: days, total: rows.length, logs: rows.slice(-limit).reverse().map(stripRow_) };
}
function audit_(user, action, detail, prov) {
  try { appendObj_('AuditLog', { time: now_(), actor: user.name || user.sub, role: user.role, provinceCode: prov || (user.prov === '*' ? '' : (user.prov || '')), action: action, detail: String(detail || '').slice(0, 500) }); } catch (_) { }
}

/* ============================== HELPERS ============================== */
function db_() { return DB_ID ? SpreadsheetApp.openById(DB_ID) : SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(name) { const s = db_().getSheetByName(name); if (!s) throw new Error('ไม่พบชีต ' + name + ' (เรียก setup ก่อน)'); return s; }
function ensureSheet_(ss, name, headers, textCols) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#14532d').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  (textCols || []).forEach(c => { const i = headers.indexOf(c); if (i >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@'); });
  return sh;
}
function readAll_(name) {
  const sh = sheet_(name); const last = sh.getLastRow();
  if (last < 2) return [];
  const headers = SHEETS[name];
  return sh.getRange(2, 1, last - 1, headers.length).getValues().map((r, i) => {
    const o = { _row: i + 2 }; headers.forEach((h, j) => { o[h] = r[j] instanceof Date ? Utilities.formatDate(r[j], 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ss") : r[j]; }); return o;
  }).filter(o => headers.some(h => o[h] !== ''));
}
function findRow_(name, fn) { return readAll_(name).find(fn) || null; }
function appendObj_(name, obj) {
  const headers = SHEETS[name], sh = sheet_(name);
  const text = TEXT_COLUMNS[name] || [];
  const row = headers.map(h => obj[h] === undefined || obj[h] === null ? '' : (text.indexOf(h) >= 0 ? String(obj[h]) : obj[h]));
  sh.getRange(sh.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
}
/** 3.12.2: คอลัมน์ที่แก้ซึ่งอยู่ติดกันเขียนรวดเดียว (เดิมเขียนทีละช่อง) — ไม่อ่านและไม่เขียนทับช่องที่ไม่ได้แก้ */
function updateRow_(name, rowNum, patch) {
  const headers = SHEETS[name], sh = sheet_(name);
  const cols = Object.keys(patch).map(k => headers.indexOf(k)).filter(i => i >= 0).sort((a, b) => a - b);
  for (let a = 0; a < cols.length;) {
    let b = a; while (b + 1 < cols.length && cols[b + 1] === cols[b] + 1) b++;
    const vals = cols.slice(a, b + 1).map(i => patch[headers[i]]);
    sh.getRange(rowNum, cols[a] + 1, 1, vals.length).setValues([vals]);
    a = b + 1;
  }
}
function stripRow_(r) { const o = Object.assign({}, r); delete o._row; return o; }
/** ปรับเบอร์โทรให้เป็นรูปแบบเดียว — คืนเลข 0 ที่ Google Sheet อาจตัดทิ้ง */
function normalizePhone_(v) {
  let s = String(v === undefined || v === null ? '' : v).replace(/\D/g, '');
  if (s.indexOf('66') === 0 && s.length === 11) s = '0' + s.slice(2);
  if (s.length === 9 && s.charAt(0) !== '0') s = '0' + s;
  return s;
}
function validPhone_(s) { return /^0\d{8,9}$/.test(s); }
function cleanLong_(v) { return String(v === undefined || v === null ? '' : v).replace(/[<>]/g, '').replace(/^[=+\-@]+/, '').trim().slice(0, 1500); }
function clean_(v) { return String(v === undefined || v === null ? '' : v).replace(/[<>]/g, '').replace(/^[=+\-@]+/, '').trim().slice(0, 200); }
function now_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ss"); }
function sha256_(text) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }
function hmac_(text) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, PropertiesService.getScriptProperties().getProperty('TOKEN_SECRET'))); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
