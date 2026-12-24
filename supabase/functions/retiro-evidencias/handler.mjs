import { sessionId } from '../admin-cuentas/handler.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = ['status', 'settings', 'preview', 'start', 'batch'];
const BUCKETS = ['asis-evidencias', 'asis-cierre-evidencias'];
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store'
};

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers });
}

export function createHandler({ createClient, env, fetcher = fetch }) {
  return async request => {
    if (request.method === 'OPTIONS') return reply({ ok: true });
    if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);

    const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    const session = token && sessionId(token);
    if (!UUID.test(session || '')) return reply({ error: 'Vuelve a iniciar sesión.' }, 401);
    if (Number(request.headers.get('Content-Length') || 0) > 2048) {
      return reply({ error: 'Solicitud demasiado extensa.' }, 413);
    }

    try {
      const raw = await request.text();
      if (raw.length > 2048) return reply({ error: 'Solicitud demasiado extensa.' }, 413);
      let input;
      try { input = JSON.parse(raw); }
      catch { return reply({ error: 'Solicitud no válida.' }, 400); }
      if (!ACTIONS.includes(input?.action)) return reply({ error: 'Operación no válida.' }, 400);
      if (input.action === 'batch' && !UUID.test(input.id || '')) {
        return reply({ error: 'Lote no válido.' }, 400);
      }

      const url = env('SUPABASE_URL');
      const anon = env('SUPABASE_ANON_KEY');
      const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
      if (!url || !anon || !serviceKey) throw new Error('Configuración incompleta');
      const auth = { persistSession: false, autoRefreshToken: false };
      const user = createClient(url, anon, { auth });
      const identity = await user.auth.getUser(token);
      if (identity.error || !identity.data?.user) return reply({ error: 'Vuelve a iniciar sesión.' }, 401);
      const service = createClient(url, serviceKey, {
        auth,
        global: {
          fetch: (resource, init) => fetcher(resource, { ...init, signal: AbortSignal.timeout(15000) })
        }
      });
      const run = async (action, data = {}) => {
        const result = await service.rpc('dash_retiro_semanal', {
          p_actor: identity.data.user.id, p_sesion: session, p_accion: action, p_datos: data
        });
        if (result.error?.code === '42501') {
          throw Object.assign(new Error(result.error.message), { status: 403 });
        }
        if (result.error?.code === '22023') {
          throw Object.assign(new Error(result.error.message), { status: 409 });
        }
        if (result.error || !result.data) throw new Error('Consulta de retiro no disponible');
        return result.data;
      };

      if (input.action !== 'batch') {
        return reply(await run(input.action, {
          enabled: input.enabled, token: input.token, confirmation: input.confirmation
        }));
      }

      // Rutas y bucket proceden solo del turno reservado en base de datos.
      // Una interrupción deja el turno recuperable y nunca presupone que se borró un objeto.
      const { paths, bucket, claim, ...progress } = await run('claim', { id: input.id });
      if (!claim) return reply(progress);
      if (!BUCKETS.includes(bucket) || !paths?.length || paths.length > 100) throw new Error('Turno inválido');
      const { error: removalError } = await service.storage.from(bucket).remove(paths);
      if (removalError) return reply({ error: 'Storage interrumpió el retiro. Espera un minuto y vuelve a abrir el lote.' }, 503);
      return reply(await run('ack', { id: input.id, claim }));
    } catch (error) {
      return reply({ error: error?.status ? error.message : 'El retiro no pudo continuar. Vuelve a abrir el lote para revisar su estado.' },
        error?.status || 503);
    }
  };
}
