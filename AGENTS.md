<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Deploy workflow: merge, then let Vercel ship

Production (glasscitytimepieces.com) deploys ONLY from `main`, via Vercel's git
integration — merging a PR IS the deploy action.

- **Never deploy to production by hand** — no `vercel --prod`, no
  `vercel deploy --prod`, no `vercel promote` or `vercel alias` on the live
  domain. A manual deploy replaces the live site with whatever is in that
  folder, so anything `main` has that it lacks silently vanishes, and the next
  merge to `main` silently replaces it. Between June and November 2026 this site
  was deployed 21 times by hand from a side branch while `main` lagged behind.
- Ship = open a PR → merge to `main` → Vercel deploys it automatically.
- Never push follow-up commits to a branch whose PR already merged; they belong
  to no PR and get lost. Cut a new branch.
- To try a branch in a live environment, use the Vercel preview deployment every
  push already gets — not a production deploy.
- To rebuild without a code change (for example after changing an environment
  variable), redeploy the latest `main` deployment from the Vercel dashboard.
