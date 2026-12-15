// Pure core: no I/O, used by services, the publisher's revalidation and tests.
export { actorToString, parseActor, type Actor, type ActorType } from "./actor.ts";
export { normalizeName, slugify, isValidSlug, sha256 } from "./normalize.ts";
export * from "./gates.ts";
export {
  ARTICLE_MACHINE,
  decideTransition,
  allowedTargets,
  type ArticleGateContext,
  type TransitionDecision,
} from "./transitions.ts";
export type * from "./types.ts";

// Prisma-backed services.
export { EditorialError, type Db } from "./services/db.ts";
export {
  getActiveConfig,
  publishConfigVersion,
  activateConfigVersion,
  type ActiveConfig,
} from "./services/config.ts";
export { loadArticleSnapshot, loadBlocked } from "./services/snapshots.ts";
export {
  transitionArticle,
  type TransitionRequest,
  type TransitionOutcome,
} from "./services/transitions.ts";
export {
  createCandidate,
  createCandidateInput,
  editTranslation,
  editTranslationInput,
  type CreateCandidateInput,
  type CreateCandidateOutcome,
  type EditTranslationInput,
} from "./services/articles.ts";
export { seedDemoContent, DEMO_ARTICLES } from "./demo.ts";
export { setHeroImage, setHeroImageInput, type SetHeroImageInput } from "./services/media.ts";
export {
  changeSection,
  changeSectionInput,
  listArticles,
  countByStatus,
  getArticleForEditor,
  latestBatches,
  type EditorArticleRow,
  type EditorArticleDetail,
  type ListArticlesOptions,
} from "./services/editor.ts";
