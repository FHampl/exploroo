/** What the extension and the hub must agree on before the first message. */

/** The name under which a browser finds the hub. */
export const NATIVE_HOST = "com.exploroo.hub";

/** Follows from the public key in the extension's manifest. The stores may give their own ids, which join this list. */
export const EXTENSION_IDS: readonly string[] = ["lnhddiblpmcbhkikkfioglaklfhabeip"];

/** A browser ends the connection when the hub sends one byte more. Counted in bytes of JSON. */
export const LARGEST_TO_BROWSER = 1_048_576;
