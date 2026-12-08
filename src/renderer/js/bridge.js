export const api = typeof window !== 'undefined' ? window.lynx : null;
export const isDesktop = Boolean(api);
export const mode = isDesktop ? 'desktop' : 'browser';
