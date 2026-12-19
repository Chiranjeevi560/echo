/** The one call Echo makes into js-yaml, which ships no types. */
declare module 'js-yaml' { export function load(src: string): unknown }
