import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/generated/**", "prompts/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@pressloom/worker-*"],
              message: "Agents and packages must not import workers (ADR-0002).",
            },
          ],
        },
      ],
    },
  },
  {
    // Workers talk to the agent only through the DB and queues; the dispatcher is the one
    // allowed to invoke it.
    files: ["workers/**/*.ts"],
    ignores: ["workers/dispatcher/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@pressloom/agent-*"], message: "Only the dispatcher may run agents." },
          ],
        },
      ],
    },
  },
);
