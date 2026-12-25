/** When this program was built. The build writes the number in, and from the sources it is 0. */
declare const EXPLOROO_BUILT_AT: number | undefined;

export const BUILT_AT = typeof EXPLOROO_BUILT_AT === "undefined" ? 0 : EXPLOROO_BUILT_AT;
