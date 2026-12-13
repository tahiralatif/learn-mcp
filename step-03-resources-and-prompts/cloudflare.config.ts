import { bindings, defineConfig } from "cf/config";

/**
 * Secret-like files were detected but not read or migrated: .dev.vars.example. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 */

export default defineConfig({
	worker: {
		name: "learn-mcp-step-03",
		compatibilityDate: "2026-12-12",
		entrypoint: "src/index.ts",
		env: {
			NOTES: bindings.kv({ id: "84580b30d5834ff5b44b06286fb89eca" }),
		},
	},
});
