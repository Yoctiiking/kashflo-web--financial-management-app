// N'accepte qu'un chemin interne pour ?redirect= : une URL complète, "//site" ou "/\\site"
// enverraient l'utilisateur vers un autre site après connexion.
export const safeRedirect = (value: string | null): string =>
  value && /^\/(?![\/\\])[^\u0000-\u001f\\]*$/.test(value) ? value : "/dashboard";
