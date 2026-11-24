# attn website

Responsive iPhone beta landing page for [meetattn.com](https://meetattn.com).
The mobile app is maintained in a separate repository.

## Local development

Use Node 22. Run `npm ci`, `npm test`, then `npm run dev` and open http://127.0.0.1:4173.
The local development server writes test signups to the ignored `.data/` directory.

## Deployment

Import this repository into Vercel with the Other framework preset. Static files are in `public/`, and the beta form sends requests to `api/beta-signup.js`.
Connect a **private** Vercel Blob store to the project to provide `BLOB_READ_WRITE_TOKEN` on the server. A successful submission creates one private JSON record per normalized email under `beta-signups/`. The dashboard’s Storage tab lets the owner inspect the records. No Gmail integration or automatic invites are part of the landing page.

The input, gradient button, and spinner follow the [BoardUI](https://github.com/BoardUI/boardui) designs adapted in the attn Figma file. Figma and font assets are served locally. Inter and Inter Tight are included under their respective SIL Open Font Licenses.
