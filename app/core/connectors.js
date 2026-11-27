// Access to the viewer's claude.ai connectors (Google Calendar / Sheets / Drive)
// through the artifact `mcp` capability. Calls run with the viewer's own
// credentials; the page never sees tokens. Every error code maps to the one
// action that fixes it (no generic "algo ha fallado").
import { sleep } from './util.js';

let mcpP = null;
export function getMcp() {
  mcpP ||= window.claude?.use ? window.claude.use('mcp').catch(() => null) : Promise.resolve(null);
  return mcpP;
}

export const SERVERS = { cal: 'Google Calendar', sheets: 'Google Sheets', drive: 'Google Drive' };

export function connectorError(e, server) {
  const s = e?.server || server || 'el conector';
  switch (e?.code) {
    case 'needs_reauth': return `Vuelve a conectar ${s} en claude.ai → Ajustes → Conectores.`;
    case 'server_not_connected': return `Añade ${s} en claude.ai → Ajustes → Conectores y vuelve a abrir la app.`;
    case 'selection_required': return `Tienes varias cuentas de ${s}: elige cuál usar cuando claude.ai te lo pregunte (vuelve a abrir la app si cerraste el aviso).`;
    case 'not_in_manifest': return `Has desactivado o rechazado ${s} para esta app. Actívalo desde el menú Permisos del artifact.`;
    case 'blocked_by_policy': return `Tu organización bloquea esta acción de ${s}.`;
    case 'approval_required': return `Esta acción de ${s} necesita tu aprobación. Pulsa de nuevo y acepta el aviso de claude.ai.`;
    case 'server_unavailable': case 'rate_limited': return `${s} no responde ahora mismo. Inténtalo en unos segundos.`;
    case 'tool_error': return `${s} ha rechazado la operación: ${String(e.message || '').slice(0, 200)}`;
    case 'not_granted': case 'capability_disabled': case 'capability_removed': return 'Los conectores no están disponibles en esta vista. Abre la app dentro de claude.ai.';
    case 'cancelled': return 'Operación cancelada.';
    default: return `${s} no ha respondido bien (${e?.code || 'error'}). Si era una escritura, comprueba si se guardó antes de repetir.`;
  }
}

/**
 * call(server, tool, input, {read}) → payload
 * Reads may be retried ONCE when the error is stamped retryable; writes never.
 */
export async function call(server, tool, input, { read = false, cache } = {}) {
  const mcp = await getMcp();
  if (!mcp) throw { code: 'not_granted', server, message: 'mcp null' };
  const opts = read ? { cache: cache ?? { staleTime: 15000, gcTime: 300000 } } : { cache: false };
  try {
    return (await mcp.callTool(server, tool, input, opts)).payload;
  } catch (e) {
    if (read && e?.retryable) {
      await sleep(Math.min(60000, e.retryAfterMs || 600 + Math.random() * 900));
      return (await mcp.callTool(server, tool, input, opts)).payload;
    }
    throw { ...e, server: e?.server || server };
  }
}

export async function invalidate(server) { try { (await getMcp())?.invalidate(server); } catch {} }

// Which connectors this viewer has, without prompting (listing never asks).
export async function connectorStatus() {
  const mcp = await getMcp();
  if (!mcp) return null;
  try {
    const { servers } = await mcp.listTools();
    const out = {};
    for (const name of Object.values(SERVERS)) {
      const s = servers.find((x) => x.server === name);
      out[name] = !s ? 'missing' : s.authStatus === 'needs_reauth' ? 'needs_reauth' : s.tools?.length ? 'ok' : 'missing';
    }
    return out;
  } catch { return null; }
}
