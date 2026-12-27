declare const __ASSETS__: string | undefined;

/**
 * Adresse d'un modèle ou d'une texture. L'empreinte du contenu fait partie de l'adresse :
 * après une mise à jour, un navigateur ne mélange jamais anciens et nouveaux fichiers.
 */
export const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}?v=${typeof __ASSETS__ === 'string' ? __ASSETS__ : 'dev'}`;
