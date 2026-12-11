// Seed recipe library (platform-authored, PRD §8 "current configuration"). These are DATA, not
// architecture — the recipe engine is parameterized; this is the seed set for the canary.
import type { Recipe } from "./recipe.js";

export const roleOnboarding: Recipe = {
  id: "platform.role-onboarding",
  name: "Role onboarding",
  flavor: "consistent",
  produces: "checklist",
  authoredBy: "platform",
  sources: ["hrms://role-template", "ldap://permissions"],
  steps: [
    { id: "accounts", kind: "generate", target: "helpdesk ticket", instruction: "Create accounts + permissions from the role template.", policies: ["sec-provisioning"] },
    { id: "schedule", kind: "generate", target: "week-1 plan", instruction: "Draft the onboarding week plan.", policies: [] },
    { id: "approve", kind: "approve", target: "ticket", instruction: "File the helpdesk ticket after owner approval.", policies: ["sec-provisioning"] },
  ],
};

export const securityTraining: Recipe = {
  id: "platform.security-training",
  name: "Security training",
  flavor: "policy-aligned",
  produces: "course",
  authoredBy: "platform",
  sources: ["lms://training-catalog", "policy://security", "policy://hr"],
  steps: [
    { id: "research", kind: "generate", target: "outline", instruction: "Research what the role's regulated training must cover.", policies: ["hr-training", "sec-training"] },
    { id: "author", kind: "generate", target: "course", instruction: "Generate the course from the outline.", policies: ["hr-training", "sec-training"] },
    { id: "approve", kind: "approve", target: "course", instruction: "Send for HR + Security approval.", policies: ["hr-training", "sec-training"] },
    { id: "publish", kind: "publish", target: "lms", instruction: "Publish to the training portal.", policies: ["hr-training", "sec-training"] },
  ],
};

export const complianceDashboard: Recipe = {
  id: "platform.compliance-dashboard",
  name: "Compliance dashboard",
  flavor: "correct",
  produces: "dashboard",
  authoredBy: "platform",
  sources: ["lms://completion", "tracker://compliance"],
  steps: [
    { id: "metrics", kind: "generate", target: "charts", instruction: "Show completion + evaluation stats, with the outstanding-count highlighted.", policies: [] },
    { id: "recommend", kind: "generate", target: "insights", instruction: "Recommend what the boss needs to see.", policies: [] },
    { id: "share", kind: "publish", target: "link", instruction: "Publish and share the dashboard link.", policies: ["hr-training"] },
  ],
};

export const SEED_RECIPES: Recipe[] = [roleOnboarding, securityTraining, complianceDashboard];
