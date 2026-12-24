/** Lets plain Node run this repository's sources: `node --import run-ts.mjs file.ts`. */
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@exploroo/")) {
      return next(specifier, { ...context, conditions: [...context.conditions, "source"] });
    }
    try {
      return next(specifier, context);
    } catch (error) {
      if (!specifier.startsWith(".") || !specifier.endsWith(".js")) throw error;
      return next(specifier.replace(/\.js$/, ".ts"), context);
    }
  },
});
