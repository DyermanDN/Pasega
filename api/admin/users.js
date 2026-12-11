function getEnv() {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim().replace(/\/+$/, '');

  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  return { url, anonKey, serviceKey };
}

function sendJson(res, status, payload) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.status(status).json(payload);
}

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string') {
    try { return Promise.resolve(JSON.parse(req.body || '{}')); } catch { return Promise.resolve({}); }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 512 * 1024) reject(new Error('Payload demasiado grande'));
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

async function sbFetch(url, key, authBearer, path, opts = {}) {
  const res = await fetch(`${url}${path}`, {
    method: opts.method || 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${authBearer}`,
      'Content-Type': 'application/json',
      ...(opts.headers || {})
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && (data.msg || data.message || data.error_description || data.error)) || text || `HTTP ${res.status}`;
    const err = new Error(String(msg));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function requireAdmin(req, res) {
  const { url, anonKey, serviceKey } = getEnv();
  if (!url || !anonKey) {
    sendJson(res, 500, { error: 'Faltan SUPABASE_URL o SUPABASE_ANON_KEY en el servidor.' });
    return null;
  }

  const header = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || '');
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) {
    sendJson(res, 401, { error: 'Sesión requerida.' });
    return null;
  }
  const jwt = m[1].trim();

  let caller;
  try {
    caller = await sbFetch(url, anonKey, jwt, '/auth/v1/user');
  } catch {
    sendJson(res, 401, { error: 'Sesión expirada o inválida. Vuelve a iniciar sesión.' });
    return null;
  }
  if (!caller || !caller.id) {
    sendJson(res, 401, { error: 'Usuario no autenticado.' });
    return null;
  }

  let isAdmin = false;
  try {
    const rows = await sbFetch(
      url,
      anonKey,
      jwt,
      `/rest/v1/pasega_users?select=role&user_id=eq.${encodeURIComponent(caller.id)}`
    );
    if (Array.isArray(rows) && rows[0] && rows[0].role === 'owner') {
      isAdmin = true;
    }
  } catch {
    // fallback a perfil en pasega_docs
  }

  if (!isAdmin) {
    try {
      const docs = await sbFetch(
        url,
        anonKey,
        jwt,
        `/rest/v1/pasega_docs?select=data&collection=eq.usuarios&doc_id=eq.${encodeURIComponent(caller.id)}`
      );
      const prof = Array.isArray(docs) && docs[0] ? docs[0].data : null;
      if (prof && prof.rol === 'admin' && prof.activo !== false) {
        isAdmin = true;
      }
    } catch {
      // no admin
    }
  }

  if (!isAdmin) {
    sendJson(res, 403, { error: 'Solo un administrador puede gestionar usuarios.' });
    return null;
  }

  return { url, anonKey, serviceKey, jwt, caller };
}

module.exports = async (req, res) => {
  try {
    const ctx = await requireAdmin(req, res);
    if (!ctx) return;

    if (req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        serviceRoleConfigured: Boolean(ctx.serviceKey)
      });
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return sendJson(res, 405, { error: 'Método no permitido.' });
    }

    const body = await readJsonBody(req);
    const action = String(body.action || 'create');

    if (action === 'create') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const nombre = String(body.nombre || '').trim();
      const rol = String(body.rol || '').trim();
      const rolNombre = String(body.rolNombre || '').trim();
      const modulos = Array.isArray(body.modulos) ? body.modulos.map(String) : [];
      const vendedor = String(body.vendedor || '').trim();
      const vendKey = String(body.vendKey || '').trim();

      if (!nombre) return sendJson(res, 400, { error: 'Escribe el nombre.' });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return sendJson(res, 400, { error: 'Escribe un correo válido.' });
      if (password.length < 8) return sendJson(res, 400, { error: 'La contraseña debe tener al menos 8 caracteres.' });
      if (!rol) return sendJson(res, 400, { error: 'Elige un rol.' });

      if (!ctx.serviceKey) {
        return sendJson(res, 501, {
          code: 'SERVICE_ROLE_MISSING',
          error: 'Para crear usuarios directamente desde aquí, agrega la variable SUPABASE_SERVICE_ROLE_KEY en Vercel → Settings → Environment Variables y redespliega (la encuentras en Supabase → Project Settings → API).'
        });
      }

      let created;
      try {
        created = await sbFetch(ctx.url, ctx.serviceKey, ctx.serviceKey, '/auth/v1/admin/users', {
          method: 'POST',
          body: {
            email,
            password,
            email_confirm: true,
            user_metadata: { nombre }
          }
        });
      } catch (e) {
        const msg = String(e.message || '');
        if (/already been registered|already exists|duplicate/i.test(msg)) {
          return sendJson(res, 409, { error: 'Ese correo ya tiene un usuario registrado en Supabase.' });
        }
        return sendJson(res, e.status || 400, { error: msg || 'No se pudo crear el usuario en Supabase Auth.' });
      }

      const newUid = created && created.id;
      if (!newUid) {
        return sendJson(res, 500, { error: 'Supabase no devolvió el ID del nuevo usuario.' });
      }

      const now = new Date().toISOString();
      const dbRole = rol === 'admin' ? 'owner' : 'editor';

      await sbFetch(ctx.url, ctx.serviceKey, ctx.serviceKey, '/rest/v1/pasega_users?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: {
          user_id: newUid,
          email,
          role: dbRole
        }
      });

      const perfil = {
        email,
        nombre,
        rol,
        rolNombre: rol === 'admin' ? 'Administrador' : (rolNombre || rol),
        modulos,
        vendedor,
        vendKey,
        activo: true,
        creado: now,
        creadoPor: ctx.caller.id
      };

      await sbFetch(ctx.url, ctx.serviceKey, ctx.serviceKey, '/rest/v1/pasega_docs?on_conflict=collection,doc_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: {
          collection: 'usuarios',
          doc_id: newUid,
          data: perfil,
          updated_at: now,
          updated_by: ctx.caller.id
        }
      });

      return sendJson(res, 200, { ok: true, uid: newUid, perfil });
    }

    if (action === 'sync_role') {
      const uid = String(body.uid || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const rol = String(body.rol || '').trim();
      const activo = body.activo !== false;
      if (!uid) return sendJson(res, 400, { error: 'Falta uid.' });
      if (!ctx.serviceKey) {
        return sendJson(res, 200, { ok: true, synced: false });
      }
      const dbRole = !activo ? 'blocked' : (rol === 'admin' ? 'owner' : 'editor');
      await sbFetch(ctx.url, ctx.serviceKey, ctx.serviceKey, '/rest/v1/pasega_users?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: {
          user_id: uid,
          email: email || null,
          role: dbRole
        }
      });
      return sendJson(res, 200, { ok: true, synced: true, role: dbRole });
    }

    return sendJson(res, 400, { error: 'Acción no reconocida.' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Error interno al gestionar usuarios.' });
  }
};
