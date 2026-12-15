-- S8: automatic posts on Facebook and Instagram, one per story and network.
CREATE TYPE "SocialNetwork" AS ENUM ('FACEBOOK', 'INSTAGRAM');
CREATE TYPE "SocialPostStatus" AS ENUM ('PENDING', 'PUBLISHING', 'PUBLISHED', 'FAILED');

CREATE TABLE "social_posts" (
    "id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "network" "SocialNetwork" NOT NULL,
    "status" "SocialPostStatus" NOT NULL DEFAULT 'PENDING',
    "external_id" TEXT,
    "comment_id" TEXT,
    "permalink" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "requested_by" TEXT NOT NULL,
    "published_at" TIMESTAMP(3),
    "metrics" JSONB,
    "metrics_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "social_posts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "social_posts_article_id_network_key" ON "social_posts"("article_id", "network");
CREATE INDEX "social_posts_status_published_at_idx" ON "social_posts"("status", "published_at");

ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
