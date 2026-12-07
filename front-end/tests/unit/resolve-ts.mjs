// Cho test import được code lib như Next: alias `@/` và import không đuôi `.ts`.
// Dùng: node --experimental-strip-types --import ./tests/unit/resolve-ts.mjs --test ...
import { registerHooks } from 'node:module';

const root = new URL('../../', import.meta.url);

registerHooks({
    resolve(specifier, context, next) {
        const target = specifier.startsWith('@/') ? new URL(specifier.slice(2), root).href : specifier;
        try {
            return next(target, context);
        } catch (error) {
            if (!/^(\.|file:)/.test(target) || /\.(m?[jt]sx?|json)$/.test(target)) throw error;
            try {
                return next(`${target}.ts`, context);
            } catch {
                throw error;
            }
        }
    },
});
