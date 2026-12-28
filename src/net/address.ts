/**
 * Adresse du serveur de parties. Elle peut venir, par priorité :
 *  1. du lien d'invitation (`?serveur=`), quand la table est sur un autre serveur que celui du site ;
 *  2. des réglages du jeu ;
 *  3. du fichier `serveur.json` publié à côté de la page.
 * Sans adresse, le jeu en ligne n'est pas proposé et le solo fonctionne seul.
 */
export function normalize(text: string, page: { protocol: string; host: string } = location): string | null {
  const s = text.trim();
  if (!s) return null;
  if (s === 'ici') return `${page.protocol === 'https:' ? 'wss' : 'ws'}://${page.host}`;
  let u: URL;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `wss://${s}`);
  } catch {
    return null;
  }
  const secure = u.protocol === 'https:' || u.protocol === 'wss:';
  if (!secure && u.protocol !== 'http:' && u.protocol !== 'ws:') return null;
  if (!u.hostname || u.username || u.password) return null;
  return `${secure ? 'wss' : 'ws'}://${u.host}${u.pathname.replace(/\/+$/, '')}`;
}
/** Une page sécurisée ne peut joindre qu'un serveur sécurisé, sauf sur l'ordinateur lui-même. */
export const blocked = (server: string, page: { protocol: string } = location): boolean =>
  page.protocol === 'https:' && server.startsWith('ws:') && !/^ws:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(server);

export async function siteServer(): Promise<string | null> {
  try {
    const r = await fetch(new URL('serveur.json', document.baseURI), { cache: 'no-cache', signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = (await r.json()) as { adresse?: unknown };
    return typeof j.adresse === 'string' ? normalize(j.adresse) : null;
  } catch {
    return null; // hors ligne : le solo n'en a pas besoin
  }
}
