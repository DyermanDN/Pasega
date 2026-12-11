(function () {
  'use strict';

  const TABLE = 'pasega_docs';
  const USERS_TABLE = 'pasega_users';

  // Permisos de módulos y sub-opciones (compatibles con Ajustes -> Usuarios y Roles)
  const PERMISOS = [
    {
      m: 'fin',
      n: 'Finanzas',
      nota: 'Ve ventas, costos y márgenes (sin editar)',
      subs: [
        ['fin.clientes', 'Clientes (facturas y boletas)'],
        ['fin.resumen', 'Resumen'],
        ['fin.vendedores', 'Vendedores y comisiones'],
        ['fin.rentabilidad', 'Rentabilidad'],
        ['fin.compras', 'Compras'],
        ['fin.documentos', 'Documentos']
      ]
    },
    {
      m: 'prod',
      n: 'Productos',
      nota: 'Ve todo Productos con costos, sin editar',
      subs: [
        ['prod.stock', 'Stock'],
        ['prod.ventas', 'Ventas por producto'],
        ['prod.catalogo', 'Catálogo'],
        ['prod.categorias', 'Categorías'],
        ['prod.unificar', 'Unificar productos']
      ]
    },
    {
      m: 'ped',
      n: 'Pedidos',
      nota: 'Crea sus pedidos y cotizaciones; ve stock y último precio, nunca costos',
      subs: [
        ['ped.pedidos', 'Pedidos'],
        ['ped.cotizaciones', 'Cotizaciones'],
        ['pedtodos', 'Ver y editar los pedidos de todos los vendedores']
      ]
    },
    {
      m: 'verprod',
      n: 'Consulta de productos (solo ver)',
      nota: 'Stock y catálogo en PDF, sin costos y sin poder editar nada',
      subs: [
        ['verprod.stock', 'Stock'],
        ['verprod.catalogo', 'Catálogo en PDF']
      ]
    },
    {
      m: 'cob',
      n: 'Cobranzas',
      nota: 'Cuentas por cobrar de todos: registra gestiones y sube su reporte',
      subs: []
    },
    {
      m: 'cobven',
      n: 'Cobranzas de sus clientes (solo ver)',
      nota: 'Ve las deudas de sus propios clientes y les envía el estado de cuenta; no ve las de otros vendedores',
      subs: []
    },
    {
      m: 'sunat',
      n: 'Facturación (En desarrollo)',
      nota: 'Módulo en desarrollo: pruebas de emisión electrónica SUNAT',
      subs: []
    }
  ];

  const TODOS = PERMISOS.flatMap((g) => [g.m, ...g.subs.map((s) => s[0])]);

  const ROLES_BASE = [
    { id: 'vendedor', nombre: 'Vendedor', ver: 2, permisos: ['ped', 'ped.pedidos', 'ped.cotizaciones', 'verprod', 'verprod.catalogo', 'cobven'] },
    { id: 'jefe-ventas', nombre: 'Jefe de ventas', permisos: ['ped', 'ped.pedidos', 'ped.cotizaciones', 'pedtodos', 'verprod', 'verprod.stock', 'verprod.catalogo', 'cob'] },
    { id: 'cobranzas', nombre: 'Cobranzas', permisos: ['cob'] },
    { id: 'almacen', nombre: 'Almacén', permisos: ['prod', 'prod.stock', 'prod.catalogo'] }
  ];

  function normalizar(ps) {
    const s = new Set(ps || []);
    PERMISOS.forEach((g) => {
      if (g.subs.some((x) => x[0] !== 'pedtodos' && s.has(x[0]))) {
        s.add(g.m);
      } else if (g.subs.length) {
        s.delete(g.m);
        if (g.subs.some((x) => x[0] === 'pedtodos')) s.delete('pedtodos');
      }
    });
    return TODOS.filter((k) => s.has(k));
  }

  const descargas = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(u);
      }, 4000);
      return true;
    }
  };

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function domReady() {
    if (document.readyState !== 'loading') return Promise.resolve();
    return new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
  }

  function injectStyles() {
    if (document.getElementById('psg-auth-styles')) return;
    const style = document.createElement('style');
    style.id = 'psg-auth-styles';
    style.textContent = `
      .psg-overlay{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(10,20,38,.72);backdrop-filter:blur(6px);font-family:"IBM Plex Sans",system-ui,sans-serif}
      .psg-card{width:100%;max-width:400px;background:var(--surface-1,#fcfcfb);color:var(--text-primary,#14171c);border:1px solid var(--line-strong,#cfccc1);border-radius:14px;padding:26px 24px;box-shadow:0 24px 60px rgba(0,0,0,.32)}
      .psg-head{display:flex;align-items:center;gap:12px;margin-bottom:18px}
      .psg-badge{width:40px;height:40px;border-radius:10px;background:#e8870e;color:#fff;display:grid;place-items:center;font-weight:700;font-size:20px;flex:none}
      .psg-head h2{margin:0;font-size:17px;font-weight:700;color:var(--text-primary,#14171c)}
      .psg-head p{margin:2px 0 0;font-size:12.5px;color:var(--text-secondary,#52514e)}
      .psg-field{display:flex;flex-direction:column;gap:5px;margin-bottom:13px;font-size:12.5px;font-weight:500;color:var(--text-secondary,#52514e)}
      .psg-field input{width:100%;padding:9px 11px;border-radius:8px;border:1px solid var(--line-strong,#cfccc1);background:var(--surface-1,#fff);color:var(--text-primary,#14171c);font:inherit;font-size:14px}
      .psg-field input:focus{outline:2px solid #2a78d6;outline-offset:1px}
      .psg-btn{width:100%;padding:10px 14px;border-radius:9px;border:0;background:#0f2f57;color:#fff;font-weight:600;font-size:14px;cursor:pointer;margin-top:4px}
      .psg-btn:hover{filter:brightness(1.08)}
      .psg-btn:disabled{opacity:.6;cursor:not-allowed}
      .psg-btn.sec{background:transparent;color:var(--text-secondary,#52514e);border:1px solid var(--line-strong,#cfccc1);margin-top:10px}
      .psg-link{width:100%;background:none;border:0;color:#2a78d6;font-size:13px;font-weight:500;cursor:pointer;padding:8px 4px 2px;margin-top:4px}
      .psg-link:hover{text-decoration:underline}
      .psg-err{display:none;margin:10px 0 6px;padding:9px 11px;border-radius:8px;background:var(--bad-bg,#fde8e6);color:var(--bad,#b42318);font-size:12.5px;line-height:1.4}
      .psg-err.show{display:block}
      .psg-ok{display:none;margin:10px 0 6px;padding:9px 11px;border-radius:8px;background:var(--good-bg,#e3f4ea);color:var(--good,#0d7a3e);font-size:12.5px;line-height:1.4}
      .psg-ok.show{display:block}
      .psg-info{font-size:12.5px;line-height:1.5;color:var(--text-secondary,#52514e);margin:0 0 14px}
      .psg-code{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:12px;background:var(--surface-2,#f0efea);padding:10px 12px;border-radius:8px;margin:10px 0 14px;overflow:auto;color:var(--text-primary,#14171c)}
      .psg-userbar{display:flex;flex-direction:column;gap:6px;padding:8px 8px 2px;border-top:1px solid rgba(255,255,255,.14);font-size:11.5px;color:rgba(255,255,255,.85)}
      .psg-userbar .psg-email{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.9}
      .psg-userbar .psg-role{font-size:10.5px;opacity:.65}
      .psg-logout{background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:7px;padding:6px 9px;font-size:12px;font-weight:500;cursor:pointer;text-align:center}
      .psg-logout:hover{background:rgba(255,255,255,.22)}
      @media (max-width:820px){.psg-userbar{border-top:0;padding:0;flex-direction:row;align-items:center}.psg-userbar .psg-email,.psg-userbar .psg-role{display:none}.psg-logout{padding:7px 9px;white-space:nowrap}}
    `;
    document.head.appendChild(style);
  }

  function translateAuthError(err) {
    const msg = String((err && err.message) || err || '');
    if (/invalid login credentials/i.test(msg)) return 'Correo o contraseña incorrectos.';
    if (/email not confirmed/i.test(msg)) return 'Este usuario aún no tiene el correo confirmado en Supabase.';
    if (/too many requests|rate limit/i.test(msg)) return 'Demasiados intentos. Espera un momento y vuelve a intentar.';
    if (/failed to fetch|network/i.test(msg)) return 'No se pudo conectar con Supabase. Revisa tu conexión a internet.';
    return msg || 'No se pudo iniciar sesión.';
  }

  function translateDbError(err) {
    const msg = String((err && err.message) || err || '');
    const code = err && err.code;
    if (code === '42P01' || code === 'PGRST205' || /pasega_docs/i.test(msg)) {
      return new Error('Falta crear las tablas en Supabase: ejecuta el archivo supabase/schema.sql en el SQL Editor.');
    }
    if (code === '42501' || /row-level security/i.test(msg)) {
      return new Error('No tienes permiso para realizar esta acción.');
    }
    return err instanceof Error ? err : new Error(msg || 'Error de base de datos');
  }

  async function loadConfig() {
    if (window.__PASEGA_CONFIG__ && window.__PASEGA_CONFIG__.url && window.__PASEGA_CONFIG__.anonKey) {
      return {
        url: String(window.__PASEGA_CONFIG__.url).trim(),
        anonKey: String(window.__PASEGA_CONFIG__.anonKey).trim(),
        configured: true
      };
    }
    try {
      const resp = await fetch('/api/config', { cache: 'no-store' });
      if (resp.ok) {
        const cfg = await resp.json();
        if (cfg && cfg.url && cfg.anonKey) {
          return { url: cfg.url, anonKey: cfg.anonKey, configured: true };
        }
      }
    } catch (e) {
      // Sin backend /api/config (ej. archivo local)
    }
    return { url: '', anonKey: '', configured: false };
  }

  function showSetupModal(reason) {
    injectStyles();
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'psg-overlay';
      el.innerHTML = `
        <div class="psg-card" role="dialog" aria-modal="true" aria-label="Configurar Supabase">
          <div class="psg-head">
            <div class="psg-badge">P</div>
            <div>
              <h2>PASEGA · Configurar nube</h2>
              <p>Conecta tu proyecto de Supabase</p>
            </div>
          </div>
          <p class="psg-info" id="psg-setup-reason"></p>
          <div class="psg-code">SUPABASE_URL=https://tu-proyecto.supabase.co<br>SUPABASE_ANON_KEY=tu-clave-anon</div>
          <p class="psg-info">1. Ejecuta <b>supabase/schema.sql</b> en tu proyecto de Supabase.<br>2. Agrega esas variables en <b>Vercel → Settings → Environment Variables</b> y redespliega.<br>3. Crea tu usuario en <b>Supabase → Authentication → Users</b>.</p>
          <button type="button" class="psg-btn" id="psg-reload">Ya lo configuré · Recargar</button>
          <button type="button" class="psg-btn sec" id="psg-local">Continuar sin nube (solo vista local)</button>
        </div>
      `;
      el.querySelector('#psg-setup-reason').textContent =
        reason || 'Aún no se detectaron las variables de entorno de Supabase en este servidor.';
      document.body.appendChild(el);
      el.querySelector('#psg-reload').addEventListener('click', () => window.location.reload());
      el.querySelector('#psg-local').addEventListener('click', () => {
        el.remove();
        resolve({ db: null, user: null });
      });
    });
  }

  function showBlockedModal(client, email, text) {
    injectStyles();
    return new Promise(() => {
      const el = document.createElement('div');
      el.className = 'psg-overlay';
      el.innerHTML = `
        <div class="psg-card" role="dialog" aria-modal="true" aria-label="Sin acceso">
          <div class="psg-head">
            <div class="psg-badge">P</div>
            <div>
              <h2>Sin acceso</h2>
              <p id="psg-blk-mail"></p>
            </div>
          </div>
          <p class="psg-info" id="psg-blk-msg"></p>
          <button type="button" class="psg-btn" id="psg-blk-out">Cerrar sesión</button>
        </div>
      `;
      el.querySelector('#psg-blk-mail').textContent = String(email || '');
      el.querySelector('#psg-blk-msg').textContent =
        text || 'Tu usuario está desactivado o no tiene acceso. Habla con el administrador.';
      document.body.appendChild(el);
      el.querySelector('#psg-blk-out').addEventListener('click', async () => {
        try { await client.auth.signOut(); } finally { window.location.reload(); }
      });
    });
  }

  function showRecoveryModal(client) {
    injectStyles();
    if (document.getElementById('psg-recovery-modal')) return;
    const el = document.createElement('div');
    el.id = 'psg-recovery-modal';
    el.className = 'psg-overlay';
    el.innerHTML = `
      <div class="psg-card" role="dialog" aria-modal="true" aria-label="Nueva contraseña">
        <div class="psg-head">
          <div class="psg-badge">P</div>
          <div>
            <h2>Crear nueva contraseña</h2>
            <p>Escribe tu nueva contraseña para PASEGA</p>
          </div>
        </div>
        <form id="psg-rec-form">
          <label class="psg-field">
            Nueva contraseña (mínimo 8 caracteres)
            <input type="password" id="psg-rec-p1" autocomplete="new-password" minlength="8" required>
          </label>
          <label class="psg-field">
            Repite la contraseña
            <input type="password" id="psg-rec-p2" autocomplete="new-password" minlength="8" required>
          </label>
          <div class="psg-err" id="psg-rec-err"></div>
          <div class="psg-ok" id="psg-rec-ok"></div>
          <button type="submit" class="psg-btn" id="psg-rec-btn">Guardar contraseña</button>
        </form>
      </div>
    `;
    document.body.appendChild(el);
    const form = el.querySelector('#psg-rec-form');
    const p1 = el.querySelector('#psg-rec-p1');
    const p2 = el.querySelector('#psg-rec-p2');
    const errBox = el.querySelector('#psg-rec-err');
    const okBox = el.querySelector('#psg-rec-ok');
    const btn = el.querySelector('#psg-rec-btn');
    setTimeout(() => p1.focus(), 40);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      errBox.classList.remove('show');
      okBox.classList.remove('show');
      if (p1.value.length < 8) {
        errBox.textContent = 'La contraseña debe tener al menos 8 caracteres.';
        errBox.classList.add('show');
        return;
      }
      if (p1.value !== p2.value) {
        errBox.textContent = 'Las contraseñas no coinciden.';
        errBox.classList.add('show');
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Guardando…';
      try {
        const { error } = await client.auth.updateUser({ password: p1.value });
        if (error) throw error;
        okBox.textContent = 'Contraseña actualizada. Entrando al sistema…';
        okBox.classList.add('show');
        setTimeout(() => {
          el.remove();
          window.location.hash = '#resumen';
        }, 1200);
      } catch (e) {
        errBox.textContent = translateAuthError(e);
        errBox.classList.add('show');
        btn.disabled = false;
        btn.textContent = 'Guardar contraseña';
      }
    });
  }

  function showLoginModal(client) {
    injectStyles();
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'psg-overlay';
      el.innerHTML = `
        <div class="psg-card" role="dialog" aria-modal="true" aria-label="Iniciar sesión en PASEGA">
          <div class="psg-head">
            <div class="psg-badge">P</div>
            <div>
              <h2>PASEGA · Finanzas y Cobranzas</h2>
              <p>Inicia sesión con tu cuenta autorizada</p>
            </div>
          </div>
          <form id="psg-login-form">
            <label class="psg-field">
              Correo electrónico
              <input type="email" id="psg-email" autocomplete="username" required placeholder="usuario@pasega.com">
            </label>
            <label class="psg-field">
              Contraseña
              <input type="password" id="psg-pass" autocomplete="current-password" required placeholder="••••••••">
            </label>
            <div class="psg-err" id="psg-err"></div>
            <div class="psg-ok" id="psg-ok"></div>
            <button type="submit" class="psg-btn" id="psg-submit">Ingresar</button>
            <button type="button" class="psg-link" id="psg-forgot">Olvidé mi contraseña</button>
          </form>
        </div>
      `;
      document.body.appendChild(el);

      const form = el.querySelector('#psg-login-form');
      const emailInput = el.querySelector('#psg-email');
      const passInput = el.querySelector('#psg-pass');
      const errBox = el.querySelector('#psg-err');
      const okBox = el.querySelector('#psg-ok');
      const submitBtn = el.querySelector('#psg-submit');
      const forgotBtn = el.querySelector('#psg-forgot');

      setTimeout(() => emailInput.focus(), 50);

      forgotBtn.addEventListener('click', async () => {
        errBox.classList.remove('show');
        okBox.classList.remove('show');
        const em = emailInput.value.trim();
        if (!em) {
          errBox.textContent = 'Escribe tu correo arriba y vuelve a pulsar.';
          errBox.classList.add('show');
          emailInput.focus();
          return;
        }
        forgotBtn.disabled = true;
        try {
          const { error } = await client.auth.resetPasswordForEmail(em, {
            redirectTo: window.location.origin
          });
          if (error) throw error;
          okBox.textContent = 'Te enviamos un correo para crear una contraseña nueva.';
          okBox.classList.add('show');
        } catch (err) {
          errBox.textContent = translateAuthError(err);
          errBox.classList.add('show');
        } finally {
          forgotBtn.disabled = false;
        }
      });

      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        errBox.classList.remove('show');
        okBox.classList.remove('show');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verificando…';
        try {
          const { data, error } = await client.auth.signInWithPassword({
            email: emailInput.value.trim(),
            password: passInput.value
          });
          if (error) throw error;
          if (!data || !data.session) throw new Error('No se recibió sesión activa.');
          el.remove();
          resolve(data.session);
        } catch (err) {
          errBox.textContent = translateAuthError(err);
          errBox.classList.add('show');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Ingresar';
        }
      });
    });
  }

  function mountUserBar(client, email, role) {
    // Si el sidebar ya tiene el bloque nativo #sn-user (que renderiza aplicarPermisos), no duplicar barra
    if (document.getElementById('sn-user')) return;
    injectStyles();
    const bottom = document.querySelector('.sn-bottom');
    if (!bottom || document.getElementById('psg-userbar')) return;

    const roleLabel =
      role === 'owner' ? 'Administrador' :
      role === 'viewer' ? 'Solo lectura' :
      role === 'blocked' ? 'Sin acceso' : 'Editor';

    const bar = document.createElement('div');
    bar.id = 'psg-userbar';
    bar.className = 'psg-userbar';
    const emailEl = document.createElement('div');
    emailEl.className = 'psg-email';
    emailEl.title = String(email || '');
    emailEl.textContent = String(email || '');
    const roleEl = document.createElement('div');
    roleEl.className = 'psg-role';
    roleEl.textContent = `${roleLabel} · Supabase`;
    const logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.className = 'psg-logout';
    logoutBtn.id = 'psg-logout-btn';
    logoutBtn.textContent = 'Cerrar sesión';
    bar.append(emailEl, roleEl, logoutBtn);
    bottom.appendChild(bar);

    bar.querySelector('#psg-logout-btn').addEventListener('click', () => signOutAndReload(client));
  }

  async function signOutAndReload(client) {
    try {
      ['cob_rep', 'cob_gest', 'cob_aj', 'cob_hist'].forEach((k) => {
        try { localStorage.removeItem(k); } catch (e) {}
      });
      if (client) await client.auth.signOut();
    } finally {
      window.location.reload();
    }
  }

  async function resolveUserRole(client, user) {
    try {
      const { data, error } = await client
        .from(USERS_TABLE)
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!error && data && data.role) return data.role;
    } catch (e) {
      // Si la tabla aún no existe o no hay fila, se usa el rol por defecto
    }
    return 'editor';
  }

  function markDirty() {
    try {
      const n = Number(localStorage.getItem('pasega_dirty_count') || '0') + 1;
      localStorage.setItem('pasega_dirty_count', String(n));
      if (!localStorage.getItem('pasega_dirty_since')) {
        localStorage.setItem('pasega_dirty_since', new Date().toISOString());
      }
    } catch (e) {}
  }

  function markBackupDone(count, type) {
    try {
      localStorage.setItem(
        'pasega_last_backup',
        JSON.stringify({ at: new Date().toISOString(), count, type })
      );
      localStorage.removeItem('pasega_dirty_count');
      localStorage.removeItem('pasega_dirty_since');
    } catch (e) {}
  }

  function getBackupStatus() {
    let lastBackup = null;
    let dirtyCount = 0;
    let dirtySince = null;
    try {
      const raw = localStorage.getItem('pasega_last_backup');
      if (raw) lastBackup = JSON.parse(raw);
      dirtyCount = Number(localStorage.getItem('pasega_dirty_count') || '0') || 0;
      dirtySince = localStorage.getItem('pasega_dirty_since') || null;
    } catch (e) {}
    return { lastBackup, dirtyCount, dirtySince };
  }

  function sqlLit(str) {
    return "'" + String(str).replace(/\u0000/g, '').replace(/'/g, "''") + "'";
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function stampFile() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}_${pad2(d.getHours())}-${pad2(d.getMinutes())}`;
  }

  function buildSqlDump(rows, exportedAt) {
    const lines = [
      '-- ============================================================================',
      `-- PASEGA · Respaldo completo de base de datos (${exportedAt})`,
      `-- Registros: ${rows.length}`,
      '-- Para cargar en pgAdmin 4: Query Tool -> abrir este archivo -> Execute (F5)',
      '-- ============================================================================',
      '',
      'BEGIN;',
      'SET standard_conforming_strings = on;',
      '',
      'CREATE TABLE IF NOT EXISTS public.pasega_docs (',
      '  collection text NOT NULL,',
      '  doc_id text NOT NULL,',
      "  data jsonb NOT NULL DEFAULT '{}'::jsonb,",
      '  updated_at timestamptz NOT NULL DEFAULT now(),',
      '  updated_by uuid,',
      '  PRIMARY KEY (collection, doc_id)',
      ');',
      ''
    ];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const jsonStr = JSON.stringify(r.data ?? {});
      const ts = r.updated_at ? sqlLit(r.updated_at) + '::timestamptz' : 'now()';
      lines.push(
        `INSERT INTO public.pasega_docs (collection, doc_id, data, updated_at) VALUES (${sqlLit(r.collection)}, ${sqlLit(r.doc_id)}, ${sqlLit(jsonStr)}::jsonb, ${ts}) ON CONFLICT (collection, doc_id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at;`
      );
    }
    lines.push('', 'COMMIT;', '');
    return lines.join('\n');
  }

  let activeClient = null;
  let activeUser = null;
  let activeRole = 'viewer';
  let activeDb = null;
  let activeCfg = null;

  async function fetchAllDocs(client) {
    const rows = [];
    const pageSize = 1000;
    let from = 0;
    while (true) {
      const { data, error } = await client
        .from(TABLE)
        .select('collection, doc_id, data, updated_at')
        .order('collection', { ascending: true })
        .order('doc_id', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw translateDbError(error);
      const batch = data || [];
      for (let i = 0; i < batch.length; i++) rows.push(batch[i]);
      if (batch.length < pageSize) break;
      from += pageSize;
    }
    return rows;
  }

  window.PASEGA_BACKUP = {
    getStatus: getBackupStatus,
    async exportAll() {
      if (!activeClient) throw new Error('Inicia sesión con Supabase para respaldar la base de datos.');
      const rows = await fetchAllDocs(activeClient);
      const collections = {};
      rows.forEach((r) => {
        collections[r.collection] = (collections[r.collection] || 0) + 1;
      });
      return {
        format: 'pasega-backup-v1',
        exportedAt: new Date().toISOString(),
        totalRows: rows.length,
        collections,
        rows
      };
    },
    async downloadSQL() {
      const dump = await this.exportAll();
      const sql = buildSqlDump(dump.rows, dump.exportedAt);
      const filename = `pasega-backup-${stampFile()}.sql`;
      triggerDownload(filename, sql, 'application/sql;charset=utf-8');
      markBackupDone(dump.totalRows, 'sql');
      return { filename, totalRows: dump.totalRows, collections: dump.collections };
    },
    async downloadJSON() {
      const dump = await this.exportAll();
      const filename = `pasega-backup-${stampFile()}.json`;
      triggerDownload(filename, JSON.stringify(dump, null, 2), 'application/json;charset=utf-8');
      markBackupDone(dump.totalRows, 'json');
      return { filename, totalRows: dump.totalRows, collections: dump.collections };
    },
    async restoreJSON(file, onProgress) {
      if (!activeClient) throw new Error('Inicia sesión con Supabase para restaurar.');
      if (activeRole !== 'owner' && activeRole !== 'editor') {
        throw new Error('Tu usuario es de solo lectura y no puede restaurar respaldos.');
      }
      const text = await file.text();
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        throw new Error('El archivo no es un JSON válido.');
      }
      const rows = Array.isArray(parsed && parsed.rows) ? parsed.rows : null;
      if (!rows || !rows.length) {
        throw new Error('El respaldo no contiene registros válidos (falta el arreglo "rows").');
      }
      const valid = rows
        .filter((r) => r && typeof r.collection === 'string' && typeof r.doc_id === 'string' && r.data !== undefined)
        .map((r) => ({
          collection: r.collection,
          doc_id: r.doc_id,
          data: r.data,
          updated_at: r.updated_at || new Date().toISOString(),
          updated_by: activeUser ? activeUser.id : null
        }));
      if (!valid.length) throw new Error('No se encontraron registros compatibles en el archivo.');

      const chunk = 100;
      for (let i = 0; i < valid.length; i += chunk) {
        const part = valid.slice(i, i + chunk);
        const { error } = await activeClient
          .from(TABLE)
          .upsert(part, { onConflict: 'collection,doc_id' });
        if (error) throw translateDbError(error);
        if (onProgress) onProgress(Math.min(i + part.length, valid.length), valid.length);
      }
      markBackupDone(valid.length, 'restore');
      return { restored: valid.length };
    }
  };

  function matchWhere(doc, filters) {
    if (!filters || !filters.length) return true;
    for (let i = 0; i < filters.length; i++) {
      const [field, op, val] = filters[i];
      const cur = doc ? doc[field] : undefined;
      if (op === '==' && cur !== val) return false;
      if (op === '!=' && cur === val) return false;
      if (op === 'in' && (!Array.isArray(val) || !val.includes(cur))) return false;
    }
    return true;
  }

  function createSupabaseDbAdapter(client, user) {
    const store = Object.create(null); // store[collection][docId] = data
    const colListeners = Object.create(null); // colListeners[collection] = Set<{ cb, filters }>
    const docListeners = Object.create(null); // docListeners["col/id"] = Set<fn>
    const pendingTimers = Object.create(null);

    function ensureCol(col) {
      if (!store[col]) store[col] = Object.create(null);
      return store[col];
    }

    function splitPath(path) {
      const idx = path.indexOf('/');
      if (idx < 1 || idx === path.length - 1) {
        throw new Error('Ruta de documento inválida: ' + path);
      }
      return [path.slice(0, idx), path.slice(idx + 1)];
    }

    function makeColSnap(map, filters) {
      const docs = [];
      const keys = Object.keys(map);
      for (let i = 0; i < keys.length; i++) {
        const docId = keys[i];
        const val = map[docId];
        if (!matchWhere(val, filters)) continue;
        docs.push({
          id: docId,
          data: () => clone(val)
        });
      }
      return {
        docs,
        metadata: { fromCache: false }
      };
    }

    function emitDoc(col, id) {
      const key = col + '/' + id;
      const set = docListeners[key];
      if (!set || !set.size) return;
      const map = ensureCol(col);
      const exists = Object.prototype.hasOwnProperty.call(map, id);
      const val = exists ? map[id] : undefined;
      const snap = {
        exists,
        id,
        data: () => (exists ? clone(val) : undefined),
        metadata: { fromCache: false }
      };
      set.forEach((cb) => {
        try { cb(snap); } catch (e) { console.error(e); }
      });
    }

    function emitCol(col) {
      const set = colListeners[col];
      if (!set || !set.size) return;
      const map = ensureCol(col);
      set.forEach((entry) => {
        try { entry.cb(makeColSnap(map, entry.filters)); } catch (e) { console.error(e); }
      });
    }

    function scheduleEmit(col, id) {
      if (id) emitDoc(col, id);
      if (pendingTimers[col]) return;
      pendingTimers[col] = setTimeout(() => {
        delete pendingTimers[col];
        emitCol(col);
      }, 100);
    }

    async function fetchSingle(col, id) {
      const { data, error } = await client
        .from(TABLE)
        .select('doc_id, data')
        .eq('collection', col)
        .eq('doc_id', id)
        .maybeSingle();
      if (error) throw translateDbError(error);
      const map = ensureCol(col);
      if (data) map[id] = data.data;
      else delete map[id];
      return data;
    }

    async function fetchCollection(col) {
      const map = Object.create(null);
      const pageSize = 1000;
      let from = 0;
      while (true) {
        const { data, error } = await client
          .from(TABLE)
          .select('doc_id, data')
          .eq('collection', col)
          .order('doc_id', { ascending: true })
          .range(from, from + pageSize - 1);
        if (error) throw translateDbError(error);
        const rows = data || [];
        for (let i = 0; i < rows.length; i++) {
          map[rows[i].doc_id] = rows[i].data;
        }
        if (rows.length < pageSize) break;
        from += pageSize;
      }
      store[col] = map;
      return map;
    }

    // Suscripción en tiempo real a todos los cambios de pasega_docs
    client
      .channel('pasega-docs-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: TABLE },
        async (payload) => {
          try {
            if (payload.eventType === 'DELETE') {
              const oldRow = payload.old || {};
              if (oldRow.collection && oldRow.doc_id) {
                const map = ensureCol(oldRow.collection);
                delete map[oldRow.doc_id];
                scheduleEmit(oldRow.collection, oldRow.doc_id);
              }
              return;
            }
            const row = payload.new || {};
            if (!row.collection || !row.doc_id) return;
            if (row.data === undefined) {
              await fetchSingle(row.collection, row.doc_id);
            } else {
              const map = ensureCol(row.collection);
              map[row.doc_id] = row.data;
            }
            scheduleEmit(row.collection, row.doc_id);
          } catch (e) {
            console.warn('Error al sincronizar evento Realtime:', e);
          }
        }
      )
      .subscribe();

    function docHandle(col, id) {
      const key = col + '/' + id;
      return {
        async get() {
          const row = await fetchSingle(col, id);
          return {
            exists: Boolean(row),
            id,
            data: () => (row ? clone(row.data) : undefined),
            metadata: { fromCache: false }
          };
        },
        async set(data) {
          const payload = clone(data);
          const { error } = await client.from(TABLE).upsert(
            {
              collection: col,
              doc_id: id,
              data: payload,
              updated_at: new Date().toISOString(),
              updated_by: user ? user.id : null
            },
            { onConflict: 'collection,doc_id' }
          );
          if (error) throw translateDbError(error);
          markDirty();
          const map = ensureCol(col);
          map[id] = payload;
          scheduleEmit(col, id);
        },
        async update(partial) {
          const row = await fetchSingle(col, id);
          const base = row && row.data && typeof row.data === 'object' ? row.data : {};
          const merged = Object.assign({}, base, clone(partial));
          await this.set(merged);
        },
        async delete() {
          const { error } = await client
            .from(TABLE)
            .delete()
            .eq('collection', col)
            .eq('doc_id', id);
          if (error) throw translateDbError(error);
          markDirty();
          const map = ensureCol(col);
          delete map[id];
          scheduleEmit(col, id);
        },
        onSnapshot(cb, errCb) {
          if (!docListeners[key]) docListeners[key] = new Set();
          docListeners[key].add(cb);
          fetchSingle(col, id)
            .then((row) => {
              if (!docListeners[key] || !docListeners[key].has(cb)) return;
              cb({
                exists: Boolean(row),
                id,
                data: () => (row ? clone(row.data) : undefined),
                metadata: { fromCache: false }
              });
            })
            .catch((err) => {
              if (errCb) errCb(err);
              else console.error(err);
            });
          return () => {
            if (docListeners[key]) docListeners[key].delete(cb);
          };
        }
      };
    }

    function queryHandle(col, filters) {
      return {
        where(field, op, val) {
          return queryHandle(col, (filters || []).concat([[field, op, val]]));
        },
        async get() {
          const map = await fetchCollection(col);
          return makeColSnap(map, filters);
        },
        onSnapshot(cb, errCb) {
          const entry = { cb, filters: filters || [] };
          if (!colListeners[col]) colListeners[col] = new Set();
          colListeners[col].add(entry);
          fetchCollection(col)
            .then((map) => {
              if (!colListeners[col] || !colListeners[col].has(entry)) return;
              cb(makeColSnap(map, entry.filters));
            })
            .catch((err) => {
              if (errCb) errCb(err);
              else console.error(err);
            });
          return () => {
            if (colListeners[col]) colListeners[col].delete(entry);
          };
        }
      };
    }

    return {
      doc(path) {
        const [col, id] = splitPath(path);
        return docHandle(col, id);
      },
      collection(col) {
        const q = queryHandle(col, []);
        return {
          doc(id) {
            return docHandle(col, id);
          },
          where: q.where,
          get: q.get,
          onSnapshot: q.onSnapshot
        };
      }
    };
  }

  let readyPromise = null;
  let perfilUnsub = null;

  async function syncPasegaUserRole(uid, email, rol, activo) {
    if (!activeClient || !uid) return;
    const dbRole = activo === false ? 'blocked' : (rol === 'admin' ? 'owner' : 'editor');
    try {
      await activeClient.from(USERS_TABLE).upsert(
        { user_id: uid, email: email || null, role: dbRole },
        { onConflict: 'user_id' }
      );
    } catch (e) {
      // Si el cliente no tiene permisos directos en pasega_users, intentamos vía API
    }
    try {
      const token = await A.getAccessToken();
      if (!token) return;
      await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action: 'sync_role', uid, email, rol, activo })
      });
    } catch (e) {
      // Best effort
    }
  }

  // Objeto público window.PASEGA_AUTH:
  // Mantiene 100% los métodos usados por sunat-module.js (getClient, getRole, getUser, getAccessToken, ready)
  // y agrega la API de Usuarios, Roles, Permisos y Contadores de Pedidos.
  const A = (window.PASEGA_AUTH = {
    activo: true,
    origen: 'supabase',
    cfg: null,
    perfil: null,
    uid: null,
    PERMISOS,
    ROLES_BASE,
    normalizar,
    descargas,

    // --- API requerida por sunat-module.js (NO MODIFICAR FIRMAS) ---
    getClient() {
      return activeClient;
    },
    getRole() {
      return activeRole;
    },
    getUser() {
      return activeUser;
    },
    async getAccessToken() {
      if (!activeClient) return null;
      const { data } = await activeClient.auth.getSession();
      return (data && data.session && data.session.access_token) || null;
    },
    async ready() {
      await boot();
      return {
        client: activeClient,
        user: activeUser,
        role: activeRole
      };
    },

    // --- API de permisos / roles / usuarios ---
    tiene(m) {
      const p = A.perfil;
      if (!A.activo) return true;
      if (!p) return false;
      return p.rol === 'admin' || (p.modulos || []).includes(m);
    },
    ve(k) {
      const p = A.perfil;
      if (!A.activo) return true;
      if (!p) return false;
      if (p.rol === 'admin') return true;
      const ms = p.modulos || [];
      if (ms.includes(k)) return true;
      const m = k.split('.')[0];
      return k.includes('.') && ms.includes(m) && !ms.some((x) => x.startsWith(m + '.'));
    },
    esAdmin() {
      return !A.activo || (A.perfil && A.perfil.rol === 'admin') || activeRole === 'owner';
    },
    salir() {
      return signOutAndReload(activeClient);
    },
    rolesLocales() {
      try {
        const r = JSON.parse(localStorage.getItem('pasega.roles') || 'null');
        return Array.isArray(r) && r.length ? r : ROLES_BASE.map((x) => Object.assign({}, x));
      } catch (e) {
        return ROLES_BASE.map((x) => Object.assign({}, x));
      }
    },
    guardarRolesLocales(rs) {
      try { localStorage.setItem('pasega.roles', JSON.stringify(rs)); } catch (e) {}
    },
    listarUsuarios(cb) {
      if (!activeDb) {
        cb([], 'Sin conexión a la base de datos.');
        return () => {};
      }
      return activeDb.collection('usuarios').onSnapshot(
        (s) => cb(s.docs.map((d) => Object.assign({ uid: d.id }, d.data()))),
        (e) => cb(null, e.message || String(e))
      );
    },
    listarRoles(cb) {
      if (!activeDb) {
        cb(A.rolesLocales());
        return () => {};
      }
      return activeDb.collection('roles').onSnapshot(
        async (s) => {
          if (s.docs.length === 0 && A.esAdmin() && !A._sembrado) {
            A._sembrado = true;
            try {
              const base = A.rolesLocales();
              for (let i = 0; i < base.length; i++) {
                const r = base[i];
                await activeDb.doc('roles/' + r.id).set(
                  Object.assign({ nombre: r.nombre, permisos: normalizar(r.permisos) }, r.ver ? { ver: r.ver } : {})
                );
              }
            } catch (e) {
              cb(null, e.message || String(e));
            }
            return;
          }
          const lista = s.docs.map((d) => Object.assign({ id: d.id }, d.data()));
          if (A.esAdmin() && !A._actualizado) {
            A._actualizado = true;
            for (let i = 0; i < ROLES_BASE.length; i++) {
              const b = ROLES_BASE[i];
              if (!b.ver) continue;
              const r = lista.find((x) => x.id === b.id);
              if (!r || (r.ver || 1) < b.ver) {
                A.guardarRol({ id: b.id, nombre: r ? r.nombre : b.nombre, permisos: b.permisos, ver: b.ver })
                  .catch((e) => console.warn('rol', b.id, e));
              }
            }
          }
          cb(lista);
        },
        (e) => cb(null, e.message || String(e))
      );
    },
    async guardarRol({ id, nombre, permisos, ver }) {
      if (!activeDb) throw new Error('Sin conexión a Supabase.');
      const normPerms = normalizar(permisos);
      const prev = ver
        ? null
        : await activeDb.doc('roles/' + id).get().then((d) => (d.exists ? d.data().ver : null)).catch(() => null);
      await activeDb.doc('roles/' + id).set(
        Object.assign(
          { nombre, permisos: normPerms, modificado: new Date().toISOString() },
          ver || prev ? { ver: ver || prev } : {}
        )
      );
      const us = await activeDb.collection('usuarios').where('rol', '==', id).get();
      for (let i = 0; i < us.docs.length; i++) {
        const uDoc = us.docs[i];
        await activeDb.doc('usuarios/' + uDoc.id).update({
          modulos: normPerms,
          rolNombre: nombre,
          modificado: new Date().toISOString()
        });
      }
      return us.docs.length;
    },
    async borrarRol(id) {
      if (!activeDb) throw new Error('Sin conexión a Supabase.');
      await activeDb.doc('roles/' + id).delete();
    },
    async crearUsuario({ email, password, nombre, rol, rolNombre, modulos, vendedor, vendKey }) {
      const token = await A.getAccessToken();
      if (!token) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
      const resp = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'create',
          email,
          password,
          nombre,
          rol,
          rolNombre,
          modulos: rol === 'admin' ? TODOS.slice() : normalizar(modulos),
          vendedor: vendedor || '',
          vendKey: vendKey || ''
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || `Error ${resp.status} al crear usuario.`);
      }
      return data.uid;
    },
    async guardarUsuario(uid, cambios) {
      if (!activeDb) throw new Error('Sin conexión a Supabase.');
      const snap = await activeDb.doc('usuarios/' + uid).get();
      const prev = snap.exists ? snap.data() : {};
      const next = Object.assign({}, prev, cambios, { modificado: new Date().toISOString() });
      await activeDb.doc('usuarios/' + uid).set(next);
      if (cambios.rol !== undefined || cambios.activo !== undefined) {
        await syncPasegaUserRole(uid, next.email || '', next.rol || 'editor', next.activo !== false);
      }
    },
    async enviarCambioClave(email) {
      if (!activeClient) throw new Error('Sin conexión a Supabase.');
      const { error } = await activeClient.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin
      });
      if (error) throw new Error(translateAuthError(error));
    },
    async siguienteNumero() {
      if (!activeDb) return 1;
      const ref = activeDb.doc('contadores/pedidos');
      const d = await ref.get();
      const n = (d.exists ? (+d.data().n || 0) : 0) + 1;
      await ref.set({ n });
      return n;
    },
    async adminStatus() {
      try {
        const token = await A.getAccessToken();
        if (!token) return { serviceRoleConfigured: false };
        const resp = await fetch('/api/admin/users', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store'
        });
        if (!resp.ok) return { serviceRoleConfigured: false };
        return await resp.json();
      } catch (e) {
        return { serviceRoleConfigured: false };
      }
    }
  });

  function boot() {
    if (readyPromise) return readyPromise;
    readyPromise = (async () => {
      await domReady();

      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        return showSetupModal('No se pudo cargar la librería de Supabase (@supabase/supabase-js). Verifica tu conexión a internet.');
      }

      const cfg = await loadConfig();
      if (!cfg.configured) {
        A.activo = false;
        return showSetupModal();
      }

      activeCfg = cfg;
      A.cfg = { projectId: cfg.url.replace(/^https?:\/\//, '').split('.')[0], url: cfg.url };

      const client = window.supabase.createClient(cfg.url, cfg.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });

      client.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') {
          showRecoveryModal(client);
        }
      });

      const { data: sessionData } = await client.auth.getSession();
      let session = sessionData && sessionData.session;
      if (!session) {
        session = await showLoginModal(client);
      }

      const user = session.user;
      const role = await resolveUserRole(client, user);
      activeClient = client;
      activeUser = user;
      activeRole = role;

      if (role === 'blocked') {
        await showBlockedModal(client, user.email, 'Tu usuario está desactivado. Habla con el administrador.');
        return { db: null, user: null };
      }

      const db = createSupabaseDbAdapter(client, user);
      activeDb = db;

      // Cargar o inicializar perfil en pasega_docs (usuarios/<uid>)
      let perfil = null;
      try {
        const snap = await db.doc('usuarios/' + user.id).get();
        if (snap.exists) {
          perfil = snap.data();
        }
      } catch (e) {
        perfil = null;
      }

      if (!perfil) {
        const isAdminRole = role === 'owner';
        const defaultName =
          (user.user_metadata && user.user_metadata.nombre) ||
          (isAdminRole ? 'Administrador' : (user.email || 'Usuario').split('@')[0]);
        perfil = {
          email: user.email || '',
          nombre: defaultName,
          rol: isAdminRole ? 'admin' : role,
          rolNombre: isAdminRole ? 'Administrador' : (role === 'viewer' ? 'Solo lectura' : 'Editor'),
          modulos: TODOS.slice(),
          activo: true,
          creado: new Date().toISOString()
        };
        if (role === 'owner' || role === 'editor') {
          try {
            await db.doc('usuarios/' + user.id).set(perfil);
          } catch (e) {
            // No bloquear el arranque si aún no se pudo persistir el perfil inicial
          }
        }
      }

      // Si es owner en pasega_users, asegurar que nunca pierda rol admin ni quede desactivado accidentalmente
      if (role === 'owner' && perfil.rol !== 'admin') {
        perfil.rol = 'admin';
        perfil.rolNombre = 'Administrador';
        perfil.modulos = TODOS.slice();
        perfil.activo = true;
      }

      if (perfil.activo === false) {
        await showBlockedModal(client, user.email, 'Tu usuario está desactivado. Habla con el administrador.');
        return { db: null, user: null };
      }

      A.activo = true;
      A.uid = user.id;
      A.perfil = Object.assign({ uid: user.id }, perfil);

      // Si un administrador cambia el rol/permisos o desactiva a este usuario mientras trabaja, recargar
      if (perfilUnsub) {
        try { perfilUnsub(); } catch (e) {}
      }
      perfilUnsub = db.doc('usuarios/' + user.id).onSnapshot(
        (s) => {
          const n = s.exists ? s.data() : null;
          if (!n) return;
          if (
            n.activo === false ||
            n.rol !== A.perfil.rol ||
            (n.vendKey || '') !== (A.perfil.vendKey || '') ||
            JSON.stringify(n.modulos || []) !== JSON.stringify(A.perfil.modulos || [])
          ) {
            window.location.reload();
          }
        },
        () => {}
      );

      mountUserBar(client, user.email || 'Usuario', role);

      const userAdapter = {
        id: user.id,
        email: user.email,
        role,
        async isOwner() {
          return A.esAdmin();
        },
        async can(permission) {
          if (permission === 'data.write') return role === 'owner' || role === 'editor';
          return role !== 'blocked';
        },
        async canEdit() {
          return role !== 'blocked';
        },
        async me() {
          return { id: user.id, name: (A.perfil && A.perfil.nombre) || user.email, email: user.email };
        }
      };

      return { db, user: userAdapter };
    })();
    return readyPromise;
  }

  // Expone la interfaz compatible esperada por Finanzas, Cobranzas y Pedidos
  window.claude = {
    async use(capability) {
      if (capability === 'downloads') return descargas;
      const ctx = await boot();
      if (capability === 'db') return ctx.db;
      if (capability === 'user') return ctx.user;
      return null;
    }
  };
})();
