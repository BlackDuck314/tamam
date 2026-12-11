/**
 * Recipe — the generative layer (PRD §4). A recipe is "how to create something, consistently and
 * correctly." Three flavors (Dante):
 *   • consistent            — a document/chart/dashboard in the same shape every time;
 *   • informationally-correct — legal format, structured MoM, letter;
 *   • policy-aligned        — HR policy, security training, onboarding deck that must satisfy
 *                             MULTIPLE policies at once.
 *
 * Recipes are authored by the platform AND by users; they COMPOSE (a course = document recipe +
 * deck recipe + policy constraints). The engine is deterministic: a recipe + input → a plan the
 * Tam executes. It does NOT call a model itself — it produces the instruction/constraints a Tam
 * (or an editor) consumes.
 */

export type RecipeFlavor = "consistent" | "correct" | "policy-aligned";

export interface RecipeStep {
  id: string;
  kind: "generate" | "verify" | "approve" | "publish" | "attach";
  /** what object/section this step produces or checks */
  target: string;
  /** instruction a Tam/editor follows (never executed here) */
  instruction: string;
  /** required policy ids this step must satisfy (empty = none) */
  policies: string[];
}

export interface Recipe {
  id: string;
  name: string;
  flavor: RecipeFlavor;
  /** "document" | "deck" | "chart" | "dashboard" | "course" | "letter" | "mom" | "training" … */
  produces: string;
  /** sources the output is grounded in, as typed pointers (brain-as-index rule) */
  sources: string[];
  /** the ordered steps */
  steps: RecipeStep[];
  /** author provenance */
  authoredBy: "platform" | "user";
}

export interface RecipeInput {
  /** raw material the Tam has gathered (research, notes, policy ids) */
  context: Record<string, string>;
}

export interface RecipePlan {
  recipeId: string;
  produces: string;
  steps: RecipeStep[];
}

/**
 * Compose a recipe from parts. Composition is the point: a "course" recipe = document recipe +
 * deck recipe + the policies that must hold across both.
 */
export function compose(...recipes: Recipe[]): Recipe {
  const steps = recipes.flatMap((r) => r.steps);
  const policies = new Set(recipes.flatMap((r) => r.steps.flatMap((s) => s.policies)));
  const sources = [...new Set(recipes.flatMap((r) => r.sources))];
  return {
    id: recipes.map((r) => r.id).join("+"),
    name: recipes.map((r) => r.name).join(" + "),
    flavor: "policy-aligned",
    produces: recipes[0]?.produces ?? "artifact",
    authoredBy: "platform",
    sources,
    steps,
  };
}

/** Produce the executable plan for a Tam/editor from a recipe + input (deterministic). */
export function plan(recipe: Recipe, input: RecipeInput): RecipePlan {
  return {
    recipeId: recipe.id,
    produces: recipe.produces,
    steps: recipe.steps.map((s) => ({ ...s, policies: [...s.policies] })),
  };
}

/**
 * Verify a plan satisfies its mandatory policies: every step that a policy requires is present and
 * the policy appears in that step's policy list. Returns unmet requirements (empty = satisfied).
 */
export function missingPolicies(recipe: Recipe, requiredPolicies: string[]): string[] {
  return requiredPolicies.filter((p) => !recipe.steps.some((s) => s.policies.includes(p)));
}
