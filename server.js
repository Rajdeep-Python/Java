'use strict';
/* WST Interview Management & Monitoring System (Node.js)
   Run: node server.js  ->  http://localhost:8000   (Node 22.13+; no npm install needed)
   First login: superadmin / admin123  (change it from the top bar) */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const STATIC = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA, { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'wst_interviews.db'));
const SESS = new Map();
const ADM = ['admin', 'super_admin'], ENT = ['candidate', 'position', 'interview', 'feedback'];
const TYPES = ['text', 'number', 'textarea', 'select', 'date', 'datetime'];
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon' };

const q = (sql, ...a) => db.prepare(sql).all(...a);
const q1 = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const hp = (pw, salt) => crypto.pbkdf2Sync(String(pw), salt, 100000, 32, 'sha256').toString('hex');
const salt = () => crypto.randomBytes(8).toString('hex');
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const J = s => JSON.parse(s || '{}');

// [key, label, type, options, required, locked]
const SEED = {
  candidate: [['name', 'Full Name', 'text', [], 1, 1], ['email', 'Email', 'text', [], 0, 0], ['phone', 'Phone', 'text', [], 0, 0],
    ['position', 'Position Applied', 'select', '@positions', 1, 0], ['total_exp', 'Total Experience (yrs)', 'number', [], 0, 0],
    ['relevant_exp', 'Relevant Experience (yrs)', 'number', [], 0, 0], ['current_ctc', 'Current CTC (LPA)', 'number', [], 0, 0],
    ['expected_ctc', 'Expected CTC (LPA)', 'number', [], 0, 0], ['notice', 'Notice Period', 'select', ['Immediate', '15 Days', '30 Days', '60 Days', '90 Days'], 0, 0],
    ['location', 'Current Location', 'text', [], 0, 0]],
  position: [['title', 'Position Title', 'text', [], 1, 1], ['department', 'Department', 'select', ['Engineering', 'HR', 'Sales', 'Finance', 'Operations'], 0, 0],
    ['openings', 'Openings', 'number', [], 0, 0], ['location', 'Location', 'text', [], 0, 0], ['status', 'Status', 'select', ['Open', 'On Hold', 'Closed'], 0, 0]],
  interview: [['type', 'Interview Type', 'select', ['Technical Practical', 'Technical Theory', 'HR Round', 'Managerial'], 1, 1],
    ['level', 'Interview Level', 'select', ['1', '2', '3', '4'], 1, 1], ['scheduled_at', 'Scheduled At', 'datetime', [], 1, 1],
    ['mode', 'Mode', 'select', ['Online', 'Onsite', 'Phone'], 0, 0], ['notes', 'Notes for Interviewer', 'textarea', [], 0, 0]],
  feedback: [['status', 'Round Status', 'select', ['Scheduled', 'In Progress', 'Completed', 'On Hold', 'Cancelled'], 1, 1],
    ['result', 'Result', 'select', ['Pending', 'Selected', 'Rejected', 'Move to Next Round'], 0, 0],
    ['rating', 'Rating (1-5)', 'select', ['1', '2', '3', '4', '5'], 0, 0], ['remarks', 'Feedback / Remarks', 'textarea', [], 0, 0]],
};

function init() {
  db.exec(`
  create table if not exists users(id integer primary key, username text unique, name text, role text, pw text, salt text, active int default 1);
  create table if not exists fields(id integer primary key, entity text, key text, label text, type text, options text, required int, locked int, sort int, unique(entity,key));
  create table if not exists candidates(id integer primary key, data text, cv_name text, cv_mime text, cv_data blob, created_by int, created_at text);
  create table if not exists positions(id integer primary key, data text, created_at text);
  create table if not exists interviews(id integer primary key, candidate_id int, interviewer_id int, data text, feedback text default '{}', status text, created_at text, updated_at text);`);
  if (!q1('select 1 x from users')) {
    const s = salt();
    run('insert into users(username,name,role,pw,salt) values(?,?,?,?,?)', 'superadmin', 'Super Admin', 'super_admin', hp('admin123', s), s);
    let n = 0;
    for (const [e, lst] of Object.entries(SEED)) for (const [k, l, t, o, r, lk] of lst)
      run('insert into fields(entity,key,label,type,options,required,locked,sort) values(?,?,?,?,?,?,?,?)', e, k, l, t, JSON.stringify(o), r, lk, ++n);
  }
}
function defaultStatus() {
  const r = q1("select options from fields where entity='feedback' and key='status'");
  const o = r ? J(r.options || '[]') : [];
  return Array.isArray(o) && o.length ? o[0] : 'Scheduled';
}
function rowsIv(where = '', ...args) {
  return q(`select i.*, c.data cd, u.name uname from interviews i left join candidates c on c.id=i.candidate_id
            left join users u on u.id=i.interviewer_id ${where} order by i.id desc`, ...args).map(r => ({
    id: r.id, candidate_id: r.candidate_id, candidate_name: r.cd ? J(r.cd).name : '(deleted)', interviewer_id: r.interviewer_id,
    interviewer_name: r.uname, data: J(r.data), feedback: J(r.feedback), status: r.status }));
}
function rowsCand(where = '', ...args) {
  const ivs = {};
  for (const r of q('select id,candidate_id,data,status,feedback from interviews')) (ivs[r.candidate_id] ||= []).push(r);
  const key = x => [parseFloat(J(x.data).level) || 0, x.id];
  return q(`select id,data,cv_name from candidates ${where} order by id desc`, ...args).map(r => {
    const lst = ivs[r.id] || []; let last = null;
    if (lst.length) {
      const x = lst.sort((a, b) => { const ka = key(a), kb = key(b); return ka[0] - kb[0] || ka[1] - kb[1]; }).at(-1), d = J(x.data);
      last = { type: d.type, level: d.level, status: x.status, result: J(x.feedback).result };
    }
    return { id: r.id, data: J(r.data), cv_name: r.cv_name, last, rounds: lst.length };
  });
}
const out = (code, obj) => [code, obj];

function handle(ctx, m, p, b) {
  const r = p[0] || '';
  const i = p[1] && /^\d+$/.test(p[1]) ? +p[1] : null;
  if (r === 'login') {
    const row = q1('select * from users where username=? and active=1', String(b.username || '').trim());
    if (!row || hp(b.password || '', row.salt) !== row.pw) return out(401, { error: 'Invalid username or password' });
    const sid = crypto.randomBytes(24).toString('hex'); SESS.set(sid, row.id); ctx.setck = sid; return out(200, { ok: 1 });
  }
  const u = ctx.user;
  if (!u) return out(401, { error: 'Login required' });
  const sa = u.role === 'super_admin', adm = ADM.includes(u.role);
  if (r === 'logout') { SESS.delete(ctx.sid); ctx.setck = ''; return out(200, { ok: 1 }); }
  if (r === 'me') return out(200, u);
  if (r === 'password' && m === 'POST') {
    const row = q1('select * from users where id=?', u.id);
    if (hp(b.old || '', row.salt) !== row.pw) return out(400, { error: 'Current password is wrong' });
    if (String(b.new || '').length < 6) return out(400, { error: 'New password must be at least 6 characters' });
    const s = salt(); run('update users set pw=?,salt=? where id=?', hp(b.new, s), s, u.id); return out(200, { ok: 1 });
  }
  if (r === 'meta') {
    const fields = {};
    for (const x of q('select * from fields order by sort,id')) (fields[x.entity] ||= []).push({ id: x.id, key: x.key, label: x.label, type: x.type, required: x.required, locked: x.locked, sort: x.sort, options: J(x.options) });
    return out(200, { fields, positions: q('select data from positions').map(x => J(x.data).title),
      interviewers: q("select id,name from users where role='interviewer' and active=1") });
  }
  if (r === 'stats') {
    const w = u.role === 'interviewer' ? ` where interviewer_id=${u.id}` : '';
    const by = {}; for (const x of q(`select status,count(*) n from interviews${w} group by status`)) by[x.status] = x.n;
    return out(200, { candidates: q1('select count(*) n from candidates').n, positions: q1('select count(*) n from positions').n,
      interviews: Object.values(by).reduce((a, c) => a + c, 0), by_status: by });
  }
  if (r === 'candidates') {
    if (m === 'GET' && i === null) return out(200, rowsCand());
    if (m === 'GET') {
      const x = rowsCand('where id=?', i)[0]; if (!x) return out(404, { error: 'Not found' });
      x.interviews = rowsIv('where i.candidate_id=?', i); return out(200, x);
    }
    if (!adm) return out(403, { error: 'Not allowed' });
    if (m === 'DELETE') { run('delete from interviews where candidate_id=?', i); run('delete from candidates where id=?', i); return out(200, { ok: 1 }); }
    const d = b.data || {};
    if (!String(d.name || '').trim()) return out(400, { error: 'Name is required' });
    let id = i;
    if (m === 'POST') id = Number(run('insert into candidates(data,created_by,created_at) values(?,?,?)', JSON.stringify(d), u.id, now()).lastInsertRowid);
    else run('update candidates set data=? where id=?', JSON.stringify(d), id);
    if (b.cv) {
      const raw = Buffer.from(b.cv.b64, 'base64');
      if (raw.length > 10 * 1024 * 1024) return out(400, { error: 'CV must be under 10 MB' });
      run('update candidates set cv_name=?,cv_mime=?,cv_data=? where id=?', b.cv.name, b.cv.mime || 'application/octet-stream', raw, id);
    }
    return out(200, { id });
  }
  if (r === 'positions') {
    if (m === 'GET') return out(200, q('select * from positions order by id desc').map(x => ({ id: x.id, data: J(x.data) })));
    if (!adm) return out(403, { error: 'Not allowed' });
    if (m === 'DELETE') run('delete from positions where id=?', i);
    else {
      const d = b.data || {};
      if (!String(d.title || '').trim()) return out(400, { error: 'Title is required' });
      if (m === 'POST') run('insert into positions(data,created_at) values(?,?)', JSON.stringify(d), now());
      else run('update positions set data=? where id=?', JSON.stringify(d), i);
    }
    return out(200, { ok: 1 });
  }
  if (r === 'interviews') {
    if (m === 'GET') return out(200, u.role === 'interviewer' ? rowsIv('where i.interviewer_id=?', u.id) : rowsIv());
    if (p[2] === 'feedback' && m === 'PUT') {
      const row = q1('select * from interviews where id=?', i);
      if (!row) return out(404, { error: 'Not found' });
      if (u.role === 'interviewer' && row.interviewer_id !== u.id) return out(403, { error: 'Not your interview' });
      const fb = b.feedback || {};
      run('update interviews set feedback=?,status=?,updated_at=? where id=?', JSON.stringify(fb), fb.status || row.status, now(), i);
      return out(200, { ok: 1 });
    }
    if (!adm) return out(403, { error: 'Not allowed' });
    if (m === 'DELETE') { run('delete from interviews where id=?', i); return out(200, { ok: 1 }); }
    if (!b.candidate_id || !b.interviewer_id) return out(400, { error: 'Select candidate and interviewer' });
    if (m === 'POST') run('insert into interviews(candidate_id,interviewer_id,data,status,created_at,updated_at) values(?,?,?,?,?,?)', b.candidate_id, b.interviewer_id, JSON.stringify(b.data || {}), defaultStatus(), now(), now());
    else run('update interviews set candidate_id=?,interviewer_id=?,data=?,updated_at=? where id=?', b.candidate_id, b.interviewer_id, JSON.stringify(b.data || {}), now(), i);
    return out(200, { ok: 1 });
  }
  if (r === 'fields') {
    if (!sa) return out(403, { error: 'Super admin only' });
    if (m === 'DELETE') {
      const row = q1('select locked from fields where id=?', i);
      if (row && row.locked) return out(400, { error: 'This core field cannot be removed' });
      run('delete from fields where id=?', i); return out(200, { ok: 1 });
    }
    let opts = b.options; if (!(opts === '@positions' || Array.isArray(opts))) opts = [];
    let t = b.type || 'text'; const label = String(b.label || '').trim();
    if (!label || !TYPES.includes(t)) return out(400, { error: 'Label and valid type required' });
    if (m === 'POST') {
      if (!ENT.includes(b.entity)) return out(400, { error: 'Bad section' });
      const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'field'; let k = base, n = 1;
      while (q1('select 1 x from fields where entity=? and key=?', b.entity, k)) k = `${base}_${++n}`;
      const mx = q1('select coalesce(max(sort),0) m from fields').m;
      run('insert into fields(entity,key,label,type,options,required,locked,sort) values(?,?,?,?,?,?,0,?)', b.entity, k, label, t, JSON.stringify(opts), b.required ? 1 : 0, mx + 1);
    } else {
      const row = q1('select locked,type from fields where id=?', i);
      if (row.locked) t = row.type;
      run('update fields set label=?,type=?,options=?,required=?,sort=? where id=?', label, t, JSON.stringify(opts), b.required ? 1 : 0, parseInt(b.sort) || 0, i);
    }
    return out(200, { ok: 1 });
  }
  if (r === 'users') {
    if (!adm) return out(403, { error: 'Not allowed' });
    const allowed = sa ? ['super_admin', 'admin', 'interviewer'] : ['interviewer'];
    if (m === 'GET') return out(200, q('select id,username,name,role,active from users order by id'));
    if (m === 'POST') {
      const un = String(b.username || '').trim(), pw = String(b.password || '');
      if (!allowed.includes(b.role)) return out(403, { error: 'Role not permitted' });
      if (!un || !b.name || pw.length < 6) return out(400, { error: 'Name, username and a 6+ char password required' });
      if (q1('select 1 x from users where username=?', un)) return out(400, { error: 'Username already exists' });
      const s = salt(); run('insert into users(username,name,role,pw,salt) values(?,?,?,?,?)', un, b.name, b.role, hp(pw, s), s); return out(200, { ok: 1 });
    }
    const t = q1('select * from users where id=?', i);
    if (!t || !allowed.includes(t.role)) return out(403, { error: 'Not permitted' });
    if (m === 'DELETE') {
      if (i === u.id) return out(400, { error: 'You cannot delete yourself' });
      run('delete from users where id=?', i);
    } else {
      if (i === u.id && !b.active) return out(400, { error: 'You cannot deactivate yourself' });
      run('update users set name=?,active=? where id=?', b.name || t.name, b.active ? 1 : 0, i);
      if (b.password) {
        if (b.password.length < 6) return out(400, { error: 'Password must be 6+ characters' });
        const s = salt(); run('update users set pw=?,salt=? where id=?', hp(b.password, s), s, i);
      }
    }
    return out(200, { ok: 1 });
  }
  return out(404, { error: 'Unknown endpoint' });
}

function send(res, code, obj, ctx) {
  const d = Buffer.from(JSON.stringify(obj));
  const h = { 'Content-Type': 'application/json', 'Content-Length': d.length };
  if (ctx && ctx.setck !== undefined) h['Set-Cookie'] = `sid=${ctx.setck}; Path=/; HttpOnly; SameSite=Lax${ctx.setck ? '' : '; Max-Age=0'}`;
  res.writeHead(code, h); res.end(d);
}
function getUser(req) {
  const m = /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || ''); const sid = m && m[1];
  const uid = sid && SESS.get(sid);
  const user = uid ? q1('select id,username,name,role from users where id=? and active=1', uid) : null;
  return { sid, user: user ? { ...user } : null };
}

http.createServer((req, res) => {
  const chunks = []; let size = 0;
  req.on('data', c => { size += c.length; if (size > 20 * 1024 * 1024) req.destroy(); else chunks.push(c); });
  req.on('end', () => {
    try {
      const url = new URL(req.url, 'http://x'), p = url.pathname.split('/').filter(Boolean), m = req.method;
      const ctx = getUser(req);
      if (p[0] === 'api') {
        if (p[1] === 'cv' && m === 'GET') {
          if (!ctx.user) return send(res, 401, { error: 'Login required' });
          const r = q1('select cv_name,cv_mime,cv_data from candidates where id=?', +p[2]);
          if (!r || !r.cv_data) return send(res, 404, { error: 'No CV uploaded' });
          res.writeHead(200, { 'Content-Type': r.cv_mime, 'Content-Length': r.cv_data.length, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(r.cv_name)}` });
          return res.end(Buffer.from(r.cv_data));
        }
        let b = {}; if (m === 'POST' || m === 'PUT') { try { b = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { } }
        const [code, obj] = handle(ctx, m, p.slice(1), b); return send(res, code, obj, ctx);
      }
      if (m !== 'GET') return send(res, 405, { error: 'Method not allowed' });
      const f = path.normalize(path.join(STATIC, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
      if (!f.startsWith(STATIC) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(fs.readFileSync(f));
    } catch (e) { send(res, 500, { error: e.message }); }
  });
}).listen(+(process.env.PORT || 8000), process.env.HOST || '127.0.0.1', () => {
  console.log(`WST Interview System running at http://localhost:${process.env.PORT || 8000}  (login: superadmin / admin123)`);
});
init();
