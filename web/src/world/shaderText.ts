// Our lines in three.js' own shader text (a material's onBeforeCompile).

/**
 * Left behind by a surface that works out its own normal in the place of three's `normal_fragment_maps`: where what comes
 * after the normal goes (the wet: world/wetGround.ts). The surface's own code can come in before the wet is asked for or
 * after it, and the wet lies on it either way.
 */
export const NORMAL_DONE = '// the normal is done';
