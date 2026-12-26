# Maintain the public Orbit Web preview

This is an optional release of the synthetic **Orbit Web** demo, not an Orbit Fleet service. Existing PVE installations, release files and authenticated dashboards are unaffected. The published artifact consists of **one file**, `index.html`, built from the demo templates, fixture and license notices. It has no server-side component, remote data dependencies, cookies or browser storage. Loading the page still sends a normal HTTPS request to GitHub Pages; interactive choices stay in the tab until reload. No external API keys or services are needed.

## Check locally

From the repository root:

```sh
python3 -m unittest discover -s tests -p test_hosted_demo.py -v
PREVIEW="$(mktemp -d)"
python3 build_pages.py "$PREVIEW/Orbit"
python3 -m http.server 8765 --bind 127.0.0.1 --directory "$PREVIEW"
```

Open `http://127.0.0.1:8765/Orbit/#en` or `#ru` (Ctrl-C stops the local server). The output path must not already exist. Only stage that new directory: **never** serve the source checkout or all of `dist/`. The standalone offline download is built as before; unlike the hosted version, it can remember language and theme locally.

## Opt-in publication

1. Merge the reviewed workflow and sources into `main` and wait for CI, including the Chromium tests. A merge alone **does not deploy**.
2. A repository administrator must choose **Settings → Pages → Build and deployment → Source: GitHub Actions**. Keep the existing default project URL; if a custom domain is configured, adjust the README links before announcing. No secrets are needed.
3. In **Actions → Publish synthetic Orbit Web demo → Run workflow**, select `main`. Build jobs cannot deploy; the deploy job alone gets Pages and OIDC permissions and uses the `github-pages` environment. Don't grant a write token for repository contents.
4. Verify the reported deployment URL returns HTTP 200 and opens the synthetic guest list in both README languages. A green build by itself, the workflow file, or GitHub's HTML file viewer is **not** a public deployment. If the hosted link is unavailable, the pinned offline release link still works.
5. Updates are manual: repeat steps 1/3/4. The preview can be unpublished in Pages settings independently of any Proxmox installation or GitHub release.
