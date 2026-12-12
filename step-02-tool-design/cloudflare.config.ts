import { bindings, defineConfig } from "cf/config";

/**
 * Secret-like files were detected but not read or migrated: .dev.vars.example. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 */

export default defineConfig({
	worker: {
		name: "learn-mcp-step-02",
		compatibilityDate: "2026-12-11",
		entrypoint: "src/index.ts",
		env: {
			NOTES: bindings.kv({ id: "b6681282386c42c0959c2e9376bf5212" }),
		},
	},
});
