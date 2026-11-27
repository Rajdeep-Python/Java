const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let ME = null, META = null;
const isAdm = () => ['admin', 'super_admin'].includes(ME.role), isSA = () => ME.role === 'super_admin';
const ROLE = { super_admin: 'Super Admin', admin: 'Admin (HR)', interviewer: 'Interviewer' };

async function api(path, method = 'GET', body) {
  const r = await fetch('/api/' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && ME) { ME = null; render(); } throw new Error(j.error || 'Error'); }
  return j;
}
function toast(m, e) { const d = document.createElement('div'); d.textContent = m; if (e) d.className = 'e'; $('#toast').appendChild(d); setTimeout(() => d.remove(), 3200); }
function toggleTheme() { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); }
const b64 = f => new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(',')[1]); x.readAsDataURL(f); });
const badge = s => { const l = String(s || '').toLowerCase(); const c = /complete|select|open|pass/.test(l) ? 'ok' : /hold|progress|pending/.test(l) ? 'wa' : /cancel|reject|closed/.test(l) ? 'er' : ''; return s ? `<span class="badge ${c}">${esc(s)}</span>` : '<span class="muted">-</span>'; };
const fmtDT = s => s ? esc(String(s).replace('T', ' ')) : '-';

/* ---------- dynamic form builders ---------- */
const opts = f => f.options === '@positions' ? META.positions : f.options;
function inp(f, v, pre) {
  const id = pre + f.key, rq = f.required ? 'required' : ''; v = v ?? '';
  if (f.type === 'select') return `<select id="${id}" ${rq}><option value="">-- Select --</option>${opts(f).map(o => `<option ${o == v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  if (f.type === 'textarea') return `<textarea id="${id}" ${rq}>${esc(v)}</textarea>`;
  const t = { number: 'number', date: 'date', datetime: 'datetime-local' }[f.type] || 'text';
  return `<input id="${id}" type="${t}" ${t === 'number' ? 'step="any"' : ''} value="${esc(v)}" ${rq}>`;
}
const group = (f, v, pre) => `<label class="fld ${f.type === 'textarea' ? 'wide' : ''}">${esc(f.label)}${f.required ? ' *' : ''}${inp(f, v, pre)}</label>`;
const groups = (fs, d, pre) => fs.map(f => group(f, (d || {})[f.key], pre)).join('');
const readF = (fs, pre) => { const d = {}; fs.forEach(f => { const e = $('#' + pre + f.key); if (e) d[f.key] = e.value; }); return d; };
const missing = (fs, d) => fs.find(f => f.required && !String(d[f.key] ?? '').trim());
function modal(title, body, save, label = 'Save') {
  const m = document.createElement('div'); m.className = 'ov';
  m.innerHTML = `<div class="md"><h2>${title}</h2><div class="mb">${body}</div><div class="mf">${save ? `<button class="btn" id="ms">${label}</button>` : ''}<button class="btn ghost" id="mc">Close</button></div></div>`;
  document.body.appendChild(m); m.querySelector('#mc').onclick = () => m.remove();
  if (save) m.querySelector('#ms').onclick = async () => { try { await save(); m.remove(); render(); } catch (e) { toast(e.message, 1); } };
}
const closeAll = () => document.querySelectorAll('.ov').forEach(x => x.remove());
const table = (cols, rows) => `<div class="card tw"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${cols.length}" class="muted">Nothing here yet.</td></tr>`}</tbody></table></div>`;
const searchable = (v, bar, cols, rows, rowHtml) => {
  v.innerHTML = `<div class="bar"><input id="q" placeholder="Search...">${bar}</div><div id="tbl"></div>`;
  const draw = () => { const q = $('#q').value.toLowerCase(); $('#tbl').innerHTML = table(cols, rows.filter(r => JSON.stringify(r).toLowerCase().includes(q)).map(rowHtml)); };
  $('#q').oninput = draw; draw();
};

/* ---------- pages ---------- */
const pages = {};
pages.dashboard = async v => {
  const [s, ivs] = await Promise.all([api('stats'), api('interviews')]);
  v.innerHTML = `<div class="grid"><div class="stat"><b>${s.candidates}</b><span>Candidates</span></div><div class="stat"><b>${s.positions}</b><span>Positions</span></div><div class="stat"><b>${s.interviews}</b><span>Interviews</span></div>
  ${Object.entries(s.by_status).map(([k, n]) => `<div class="stat"><b>${n}</b><span>${esc(k)}</span></div>`).join('')}</div>
  <h3>Recent interview rounds</h3>${table(['Candidate', 'Type', 'Level', 'Scheduled', 'Interviewer', 'Status'], ivs.slice(0, 8).map(i => `<tr><td>${esc(i.candidate_name)}</td><td>${esc(i.data.type)}</td><td>${esc(i.data.level)}</td><td>${fmtDT(i.data.scheduled_at)}</td><td>${esc(i.interviewer_name)}</td><td>${badge(i.status)}</td></tr>`))}`;
};

pages.candidates = async v => {
  const rows = await api('candidates'), fs = META.fields.candidate.slice(0, 6);
  searchable(v, isAdm() ? '<button class="btn" onclick="candForm()">+ Add Candidate</button>' : '', [...fs.map(f => esc(f.label)), 'CV', 'Latest Round Status', ''], rows, r => `<tr>
    ${fs.map(f => `<td>${esc(r.data[f.key])}</td>`).join('')}
    <td>${r.cv_name ? `<a class="lnk" href="/api/cv/${r.id}" target="_blank">View CV</a>` : '<span class="muted">-</span>'}</td>
    <td>${r.last ? `${esc(r.last.type)} &middot; L${esc(r.last.level)} ${badge(r.last.status)}` : '<span class="muted">Not scheduled</span>'}</td>
    <td class="act"><button class="btn sm ghost" onclick="candView(${r.id})">Open</button>${isAdm() ? `<button class="btn sm ghost" onclick="candForm(${r.id})">Edit</button><button class="btn sm red" onclick="del('candidates',${r.id},'candidate and all rounds')">Del</button>` : ''}</td></tr>`);
};
async function candForm(id) {
  const fs = META.fields.candidate, x = id ? await api('candidates/' + id) : { data: {} };
  modal(id ? 'Edit Candidate' : 'Add Candidate', groups(fs, x.data, 'c_') + `<label class="fld wide">Upload CV (PDF / DOC / DOCX, max 10 MB)${x.cv_name ? ` &mdash; current: ${esc(x.cv_name)}` : ''}<input type="file" id="c_cv" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"></label>`, async () => {
    const d = readF(fs, 'c_'), m = missing(fs, d); if (m) throw new Error(m.label + ' is required');
    const f = $('#c_cv').files[0], body = { data: d };
    if (f) body.cv = { name: f.name, mime: f.type, b64: await b64(f) };
    await api(id ? 'candidates/' + id : 'candidates', id ? 'PUT' : 'POST', body); toast('Candidate saved');
  });
}
async function candView(id) {
  const x = await api('candidates/' + id);
  modal(esc(x.data.name), META.fields.candidate.map(f => `<div class="kv"><small>${esc(f.label)}</small>${esc(x.data[f.key]) || '-'}</div>`).join('') +
    `<div class="kv"><small>CV</small>${x.cv_name ? `<a class="lnk" href="/api/cv/${id}" target="_blank">${esc(x.cv_name)} (view)</a>` : '-'}</div>
    <div class="full"><h3>Interview rounds</h3>${table(['Type', 'Level', 'Scheduled', 'Interviewer', 'Status', 'Result'], x.interviews.map(i => `<tr><td>${esc(i.data.type)}</td><td>${esc(i.data.level)}</td><td>${fmtDT(i.data.scheduled_at)}</td><td>${esc(i.interviewer_name)}</td><td>${badge(i.status)}</td><td>${badge(i.feedback.result)}</td></tr>`))}
    ${isAdm() ? `<p><button class="btn" onclick="closeAll();ivForm(null,${id})">+ Schedule interview</button></p>` : ''}</div>`);
}

pages.positions = async v => {
  const rows = await api('positions'), fs = META.fields.position;
  searchable(v, '<button class="btn" onclick="posForm()">+ Add Position</button>', [...fs.map(f => esc(f.label)), ''], rows, r => `<tr>${fs.map(f => `<td>${esc(r.data[f.key])}</td>`).join('')}<td class="act"><button class="btn sm ghost" onclick="posForm(${r.id})">Edit</button><button class="btn sm red" onclick="del('positions',${r.id},'position')">Del</button></td></tr>`);
  window._pos = rows;
};
function posForm(id) {
  const fs = META.fields.position, x = id ? window._pos.find(p => p.id === id) : { data: {} };
  modal(id ? 'Edit Position' : 'Add Position', groups(fs, x.data, 'p_'), async () => {
    const d = readF(fs, 'p_'), m = missing(fs, d); if (m) throw new Error(m.label + ' is required');
    await api(id ? 'positions/' + id : 'positions', id ? 'PUT' : 'POST', { data: d }); toast('Position saved');
  });
}

pages.interviews = async v => {
  const rows = await api('interviews'); window._iv = rows;
  searchable(v, isAdm() ? '<button class="btn" onclick="ivForm()">+ Schedule Interview</button>' : '', ['Candidate', 'Type', 'Level', 'Scheduled', 'Interviewer', 'Status', 'Result', ''], rows, i => `<tr><td>${esc(i.candidate_name)}</td><td>${esc(i.data.type)}</td><td>${esc(i.data.level)}</td><td>${fmtDT(i.data.scheduled_at)}</td><td>${esc(i.interviewer_name)}</td><td>${badge(i.status)}</td><td>${badge(i.feedback.result)}</td>
    <td class="act"><button class="btn sm" onclick="fbForm(${i.id})">Feedback</button>${isAdm() ? `<button class="btn sm ghost" onclick="ivForm(${i.id})">Edit</button><button class="btn sm red" onclick="del('interviews',${i.id},'interview round')">Del</button>` : ''}</td></tr>`);
};
async function ivForm(id, cid) {
  const fs = META.fields.interview, cs = await api('candidates'), x = id ? window._iv.find(i => i.id === id) : { data: {}, candidate_id: cid };
  const sel = (nm, label, list, val) => `<label class="fld">${label} *<select id="${nm}"><option value="">-- Select --</option>${list.map(o => `<option value="${o.id}" ${o.id == val ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>`;
  modal(id ? 'Edit Interview' : 'Schedule Interview', sel('i_cand', 'Candidate', cs.map(c => ({ id: c.id, name: c.data.name })), x.candidate_id) + sel('i_iver', 'Assign to Interviewer', META.interviewers, x.interviewer_id) + groups(fs, x.data, 'i_'), async () => {
    const d = readF(fs, 'i_'), m = missing(fs, d); if (m) throw new Error(m.label + ' is required');
    await api(id ? 'interviews/' + id : 'interviews', id ? 'PUT' : 'POST', { candidate_id: +$('#i_cand').value, interviewer_id: +$('#i_iver').value, data: d }); toast('Interview saved');
  });
}
async function fbForm(id) {
  const all = await api('interviews'), x = all.find(i => i.id === id), fs = META.fields.feedback;
  modal('Interview Feedback', `<div class="kv"><small>Candidate</small>${esc(x.candidate_name)}</div><div class="kv"><small>Round</small>${esc(x.data.type)} &middot; Level ${esc(x.data.level)}</div>
    <div class="kv"><small>Scheduled</small>${fmtDT(x.data.scheduled_at)}</div><div class="kv"><small>Interviewer</small>${esc(x.interviewer_name)}</div>
    ${x.data.notes ? `<div class="kv full"><small>Notes</small>${esc(x.data.notes)}</div>` : ''}` + groups(fs, { status: x.status, ...x.feedback }, 'b_'), async () => {
    const d = readF(fs, 'b_'), m = missing(fs, d); if (m) throw new Error(m.label + ' is required');
    await api(`interviews/${id}/feedback`, 'PUT', { feedback: d }); toast('Feedback updated');
  });
}

pages.users = async v => {
  const rows = await api('users');
  searchable(v, '<button class="btn" onclick="userForm()">+ Add User</button>', ['Name', 'Username', 'Role', 'Active', ''], rows, u => `<tr><td>${esc(u.name)}</td><td>${esc(u.username)}</td><td>${ROLE[u.role]}</td><td>${u.active ? badge('Active') : badge('Disabled')}</td>
    <td class="act">${isSA() || u.role === 'interviewer' ? `<button class="btn sm ghost" onclick='userForm(${JSON.stringify(u)})'>Edit</button>${u.id !== ME.id ? `<button class="btn sm red" onclick="del('users',${u.id},'user')">Del</button>` : ''}` : ''}</td></tr>`);
};
function userForm(u) {
  const roles = isSA() ? ['admin', 'interviewer', 'super_admin'] : ['interviewer'];
  modal(u ? 'Edit User' : 'Add User', `<label class="fld">Full Name<input id="u_name" value="${esc(u?.name)}"></label>
    ${u ? '' : `<label class="fld">Username<input id="u_un"></label><label class="fld">Role<select id="u_role">${roles.map(r => `<option value="${r}">${ROLE[r]}</option>`).join('')}</select></label>`}
    <label class="fld">${u ? 'Reset password (optional)' : 'Password (min 6)'}<input id="u_pw" type="password"></label>
    ${u ? `<label class="fld">Status<select id="u_act"><option value="1">Active</option><option value="0" ${u.active ? '' : 'selected'}>Disabled</option></select></label>` : ''}`, async () => {
    if (u) await api('users/' + u.id, 'PUT', { name: $('#u_name').value, password: $('#u_pw').value, active: +$('#u_act').value });
    else await api('users', 'POST', { name: $('#u_name').value, username: $('#u_un').value, role: $('#u_role').value, password: $('#u_pw').value });
    toast('User saved');
  });
}

const SECT = { candidate: 'Candidates', position: 'Positions', interview: 'Interview Schedule', feedback: 'Interview Feedback' };
let settingsTab = 'candidate';
pages.settings = async v => {
  const fs = META.fields[settingsTab] || [];
  v.innerHTML = `<div class="tabs">${Object.entries(SECT).map(([k, l]) => `<button class="${k === settingsTab ? 'on' : ''}" onclick="settingsTab='${k}';render()">${l}</button>`).join('')}</div>
  <div class="bar"><span class="muted" style="flex:1">Add, edit or remove input fields and dropdown values for <b>${SECT[settingsTab]}</b>. Changes apply instantly across the app.</span><button class="btn" onclick="fieldForm()">+ Add Field</button></div>
  ${table(['Order', 'Label', 'Type', 'Dropdown values', 'Required', ''], fs.map(f => `<tr><td>${f.sort}</td><td>${esc(f.label)}</td><td>${f.type}</td><td style="white-space:normal;max-width:340px">${f.type === 'select' ? (f.options === '@positions' ? '<i>Linked to Positions list</i>' : esc(f.options.join(', '))) : '-'}</td><td>${f.required ? 'Yes' : 'No'}</td>
  <td class="act"><button class="btn sm ghost" onclick="fieldForm(${f.id})">Edit</button>${f.locked ? '<span class="muted" title="Core field">core</span>' : `<button class="btn sm red" onclick="del('fields',${f.id},'field')">Del</button>`}</td></tr>`))}`;
};
function fieldForm(id) {
  const f = id ? META.fields[settingsTab].find(x => x.id === id) : { type: 'text', options: [], required: 0, label: '' };
  const ov = f.options === '@positions' ? '@positions' : f.options.join('\n');
  modal(id ? 'Edit Field' : 'Add Field', `<label class="fld">Label<input id="f_label" value="${esc(f.label)}"></label>
    <label class="fld">Type<select id="f_type" ${f.locked ? 'disabled' : ''}>${['text', 'number', 'textarea', 'select', 'date', 'datetime'].map(t => `<option ${t === f.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="fld wide">Dropdown values (one per line; type @positions to link with Positions) - used when type is select<textarea id="f_opts">${esc(ov)}</textarea></label>
    <label class="fld">Required<select id="f_req"><option value="0">No</option><option value="1" ${f.required ? 'selected' : ''}>Yes</option></select></label>
    ${id ? `<label class="fld">Order<input id="f_sort" type="number" value="${f.sort}"></label>` : ''}`, async () => {
    const t = $('#f_opts').value.trim(), o = t === '@positions' ? t : t.split('\n').map(s => s.trim()).filter(Boolean);
    const body = { entity: settingsTab, label: $('#f_label').value, type: $('#f_type').value, options: o, required: +$('#f_req').value, sort: id ? +$('#f_sort').value : 0 };
    await api(id ? 'fields/' + id : 'fields', id ? 'PUT' : 'POST', body); toast('Field saved');
  });
}
async function del(res, id, what) { if (!confirm('Delete this ' + what + '?')) return; try { await api(res + '/' + id, 'DELETE'); toast('Deleted'); render(); } catch (e) { toast(e.message, 1); } }
function pwForm() {
  modal('Change Password', '<label class="fld wide">Current password<input id="o" type="password"></label><label class="fld wide">New password (min 6)<input id="n" type="password"></label>',
    async () => { await api('password', 'POST', { old: $('#o').value, new: $('#n').value }); toast('Password changed'); });
}
async function logout() { await api('logout', 'POST'); ME = null; render(); }

/* ---------- shell ---------- */
function loginView() {
  $('#app').innerHTML = `<div class="login"><div class="card"><img class="logo" src="/logo.png" alt="WST"><p>Interview Management &amp; Monitoring</p>
  <label class="fld">Username<input id="lu" autofocus></label><br><label class="fld">Password<input id="lp" type="password"></label><br>
  <button class="btn" style="width:100%" id="lb">Sign in</button><p style="margin-top:14px"><a class="lnk" onclick="toggleTheme()">Toggle light / dark</a></p></div></div>`;
  const go = async () => { try { await api('login', 'POST', { username: $('#lu').value, password: $('#lp').value }); ME = await api('me'); render(); } catch (e) { toast(e.message, 1); } };
  $('#lb').onclick = go; $('#lp').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  $('#lu').addEventListener('keydown', e => { if (e.key === 'Enter') $('#lp').focus(); });
}
async function render() {
  if (!ME) { try { ME = await api('me'); } catch { return loginView(); } }
  META = await api('meta');
  const nav = [['dashboard', 'Dashboard'], ['candidates', 'Candidates'], ['interviews', 'Interviews']];
  if (isAdm()) nav.push(['positions', 'Positions'], ['users', 'Users']);
  if (isSA()) nav.push(['settings', 'Settings']);
  let pg = (location.hash || '#dashboard').slice(1); if (!nav.some(n => n[0] === pg)) pg = 'dashboard';
  $('#app').innerHTML = `<div class="shell"><aside class="side"><div class="brand"><img class="logo" src="/logo.png" alt="WST"><small>Interview Management</small></div>
    ${nav.map(([k, l]) => `<a href="#${k}" class="${k === pg ? 'on' : ''}">${l}</a>`).join('')}</aside>
    <main><header class="top"><h1>${nav.find(n => n[0] === pg)[1]}</h1><div class="r"><span class="who">${esc(ME.name)} &middot; ${ROLE[ME.role]}</span>
    <button class="btn sm ghost" onclick="toggleTheme()">&#9680; Theme</button><button class="btn sm ghost" onclick="pwForm()">Password</button><button class="btn sm ghost" onclick="logout()">Logout</button></div></header><section id="view"></section></main></div>`;
  try { await pages[pg]($('#view')); } catch (e) { toast(e.message, 1); }
}
window.addEventListener('hashchange', () => ME && render());
render();
